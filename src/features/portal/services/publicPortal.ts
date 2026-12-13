import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import {
  PENDING_PHOTO_PREFIX,
  PROPERTY_PHOTOS_BUCKET,
} from '@/features/inmuebles/services/photos';
import type {
  CompanyPublicContact,
  Listing,
  PortalFilters,
  PublicListingCard,
  PublicListingDetail,
  PublicProperty,
  PublicPropertyPhoto,
} from '../types';
import { combineDateTime, type PortalInquiryFormValues, type PortalVisitFormValues } from './schemas';
import type { PropertyType } from '@/features/inmuebles/types';

/**
 * Serviço público do portal (Etapa 13).
 *
 * É consumido por um visitante SEM sessão, com a chave anônima (papel `anon`).
 * A segurança pública tem duas camadas (ver db/migrations/013_portal.sql):
 *
 *   1. LINHAS (RLS na migração): `anon` só lê anúncios com
 *      status = 'published' e os imóveis/fotos desses anúncios.
 *   2. COLUNAS (aqui): este serviço seleciona APENAS as colunas das
 *      listas brancas PUBLIC_*_COLUMNS. NUNCA se faz `select('*')`
 *      pelo portal, e nenhum serviço público lê `companies`,
 *      `contacts`, `captures` nem `visits` diretamente.
 *
 * LISTA BRANCA DE COLUNAS PÚBLICAS — o que um visitante pode ver:
 *   listings:  id, company_id, property_id, status, is_featured,
 *              priority, public_title, public_description, published_at,
 *              created_at, updated_at. NUNCA seo_data.
 *   properties: id, code, title, description, type, purpose, status,
 *              condition, address_neighborhood, address_city,
 *              address_state, total_area_m2, built_area_m2, bedrooms,
 *              suites, bathrooms, garages, features, sale_price,
 *              rent_price, condo_fee.
 *              NUNCA: owner_id, endereço exato (rua, número,
 *              complemento, CEP), coordenadas, matrícula/IPTU,
 *              negotiation_terms nem qualquer valor interno.
 *   property_media: id, property_id, media_type, storage_path,
 *              file_name, sort_order, is_cover, caption.
 *              NUNCA company_id (o visitante não precisa dele).
 *
 * Um anúncio publicado só aparece se seu imóvel continuar disponível:
 * a busca filtra listings.status = 'published' E
 * properties.status = 'available'. Despublicar (passar o anúncio para
 * rascunho) o retira do portal imediatamente, porque a consulta já
 * não o retorna; a política RLS `listings_public_read` reforça isso.
 */

// ---------------------------------------------------------------------------
// Listas brancas de colunas públicas (ver cabeçalho do arquivo)
// ---------------------------------------------------------------------------

export const PUBLIC_LISTING_COLUMNS =
  'id, company_id, property_id, status, is_featured, priority, public_title, public_description, published_at, created_at, updated_at';

export const PUBLIC_PROPERTY_COLUMNS =
  'id, code, title, description, type, purpose, status, condition, address_neighborhood, address_city, address_state, total_area_m2, built_area_m2, bedrooms, suites, bathrooms, garages, features, sale_price, rent_price, condo_fee';

export const PUBLIC_MEDIA_COLUMNS =
  'id, property_id, media_type, storage_path, file_name, sort_order, is_cover, caption';

/** Tipo mínimo do construtor de consultas do Supabase usado por este módulo. */
export interface PortalPropertyQueryBuilder {
  eq: (column: string, value: unknown) => PortalPropertyQueryBuilder;
  ilike: (column: string, value: string) => PortalPropertyQueryBuilder;
  in: (column: string, values: unknown[]) => PortalPropertyQueryBuilder;
  or: (filters: string) => PortalPropertyQueryBuilder;
  order: (column: string, options?: { ascending?: boolean }) => PortalPropertyQueryBuilder;
}

/**
 * Palavras em português que a busca livre reconhece como tipo de
 * imóvel (Etapa 17): a página inicial busca por «cidade, bairro ou
 * tipo», então «casa» também filtra pelo tipo casa.
 */
const TYPE_WORDS: Record<string, PropertyType> = {
  casa: 'house',
  apartamento: 'apartment',
  terreno: 'land',
  comercial: 'commercial',
  studio: 'studio',
  'estúdio': 'studio',
  estudio: 'studio',
  'casa adosada': 'townhouse',
  rural: 'rural',
};

/**
 * Aplica os filtros da busca pública a uma consulta de
 * `properties`. A faixa de valor se aplica a venda e aluguel ao mesmo
 * tempo: basta um dos dois estar na faixa. A finalidade
 * ('sale' | 'rent') aceita os imóveis de venda e aluguel
 * (purpose = 'sale_and_rent' serve para ambas). Função pura e
 * testável.
 */
export function applyPortalFilters(
  query: PortalPropertyQueryBuilder,
  filters: PortalFilters,
): PortalPropertyQueryBuilder {
  let q = query;
  if (filters.type) q = q.eq('type', filters.type);
  if (filters.purpose === 'sale') q = q.in('purpose', ['sale', 'sale_and_rent']);
  if (filters.purpose === 'rent') q = q.in('purpose', ['rent', 'sale_and_rent', 'administration']);
  if (filters.neighborhood) q = q.ilike('address_neighborhood', `%${filters.neighborhood}%`);
  if (filters.city) q = q.ilike('address_city', `%${filters.city}%`);
  if (filters.text) {
    // A busca livre corresponde a bairro, cidade ou título, e ao
    // tipo, se o texto for uma palavra de tipo conhecida. Os caracteres
    // que quebrariam a sintaxe do filtro OR do PostgREST são removidos.
    const text = filters.text.replace(/[,()%]/g, ' ').trim();
    if (text) {
      const orParts = [
        `title.ilike.%${text}%`,
        `address_neighborhood.ilike.%${text}%`,
        `address_city.ilike.%${text}%`,
      ];
      const type = TYPE_WORDS[text.toLowerCase()];
      if (type) orParts.push(`type.eq.${type}`);
      q = q.or(orParts.join(','));
    }
  }
  if (filters.minValue !== undefined) {
    q = q.or(`sale_price.gte.${filters.minValue},rent_price.gte.${filters.minValue}`);
  }
  if (filters.maxValue !== undefined) {
    q = q.or(`sale_price.lte.${filters.maxValue},rent_price.lte.${filters.maxValue}`);
  }
  return q;
}

// ---------------------------------------------------------------------------
// Leitura pública
// ---------------------------------------------------------------------------

/** Um anúncio publicado por id, ou null se não existir ou não estiver publicado. */
export async function getPublishedListing(listingId: string): Promise<Listing | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('listings')
    .select(PUBLIC_LISTING_COLUMNS)
    .eq('id', listingId)
    .eq('status', 'published')
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as Listing | null;
}

/**
 * Busca pública: apenas anúncios publicados de imóveis disponíveis.
 * Os filtros são aplicados no banco sobre `properties`; a junção com
 * `listings` é feita em JavaScript (como enrichVisits na Etapa 5)
 * para não depender do nome gerado da chave estrangeira. A ordem
 * é a do anúncio: destaques primeiro, depois por prioridade.
 */
export async function listPublicListings(
  filters: PortalFilters = {},
): Promise<PublicListingCard[]> {
  const supabase = requireSupabase();

  const { data: listingRows, error: listingsError } = await supabase
    .from('listings')
    .select(PUBLIC_LISTING_COLUMNS)
    .eq('status', 'published')
    .order('is_featured', { ascending: false })
    .order('priority', { ascending: false })
    .order('published_at', { ascending: false });
  if (listingsError) throw new Error(errorMessage(listingsError));
  const listings = (listingRows ?? []) as Listing[];
  if (listings.length === 0) return [];

  const propertyIds = [...new Set(listings.map((l) => l.property_id))];
  const propertyQuery = applyPortalFilters(
    supabase
      .from('properties')
      .select(PUBLIC_PROPERTY_COLUMNS)
      .eq('status', 'available')
      .in('id', propertyIds) as unknown as PortalPropertyQueryBuilder,
    filters,
  );
  const { data: propertyRows, error: propertiesError } = await (
    propertyQuery as unknown as Promise<{ data: PublicProperty[] | null; error: unknown }>
  );
  if (propertiesError) throw new Error(errorMessage(propertiesError));
  const properties = (propertyRows ?? []) as PublicProperty[];
  const propertyById = new Map(properties.map((p) => [p.id, p]));

  const { data: mediaRows, error: mediaError } = await supabase
    .from('property_media')
    .select(PUBLIC_MEDIA_COLUMNS)
    .in('property_id', propertyIds)
    .eq('is_cover', true);
  if (mediaError) throw new Error(errorMessage(mediaError));
  const coverByPropertyId = new Map(
    ((mediaRows ?? []) as PublicPropertyPhoto[]).map((m) => [m.property_id, m.storage_path]),
  );

  // Só sobrevivem os anúncios cujo imóvel continua disponível e passa
  // nos filtros: despublicar ou alugar/vender retira o anúncio aqui.
  return listings
    .filter((listing) => propertyById.has(listing.property_id))
    .map((listing) => ({
      listing,
      property: propertyById.get(listing.property_id) as PublicProperty,
      coverPhotoPath: coverByPropertyId.get(listing.property_id) ?? null,
    }));
}

/** Ficha pública completa de um anúncio, ou null se não estiver publicado. */
export async function getPublicListing(listingId: string): Promise<PublicListingDetail | null> {
  const supabase = requireSupabase();
  const listing = await getPublishedListing(listingId);
  if (!listing) return null;

  const { data: propertyRow, error: propertyError } = await supabase
    .from('properties')
    .select(PUBLIC_PROPERTY_COLUMNS)
    .eq('id', listing.property_id)
    .eq('status', 'available')
    .maybeSingle();
  if (propertyError) throw new Error(errorMessage(propertyError));
  if (!propertyRow) return null;

  const { data: mediaRows, error: mediaError } = await supabase
    .from('property_media')
    .select(PUBLIC_MEDIA_COLUMNS)
    .eq('property_id', listing.property_id)
    .order('sort_order', { ascending: true });
  if (mediaError) throw new Error(errorMessage(mediaError));

  return {
    listing,
    property: propertyRow as PublicProperty,
    photos: (mediaRows ?? []) as PublicPropertyPhoto[],
  };
}

/** Dados públicos de contato da empresa (nome e telefone). */
export async function getCompanyPublicContact(
  companyId: string,
): Promise<CompanyPublicContact | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('company_public_contact', {
    p_company_id: companyId,
  });
  if (error) throw new Error(errorMessage(error));
  const rows = (data ?? []) as CompanyPublicContact[];
  return rows[0] ?? null;
}

// ---------------------------------------------------------------------------
// Estatísticas (eventos do portal)
// ---------------------------------------------------------------------------

export type ListingEvent = 'view' | 'click' | 'inquiry';

/** Registra um evento do portal em listing_stats (via record_listing_event). */
export async function recordListingEvent(listingId: string, event: ListingEvent): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('record_listing_event', {
    p_listing_id: listingId,
    p_event: event,
  });
  if (error) throw new Error(errorMessage(error));
}

/**
 * Registra uma visualização sem quebrar a página se falhar: as estatísticas
 * são "best effort" e nunca devem impedir o visitante de ver o
 * imóvel.
 */
export async function recordListingViewBestEffort(listingId: string): Promise<void> {
  try {
    await recordListingEvent(listingId, 'view');
  } catch {
    // Intencional: a visualização não pôde ser registrada; a ficha já foi exibida.
  }
}

// ---------------------------------------------------------------------------
// Fotos públicas
// ---------------------------------------------------------------------------

/**
 * URL assinada de curta duração para ver uma foto do portal (null se
 * ainda não houver arquivo: caminhos `pendiente/...`). O bucket
 * `property-photos` deve permitir a criação de URLs assinadas com a
 * chave anônima para as fotos de anúncios publicados; se não, a
 * galeria mostra o marcador de "foto pendente" (ver STAGE_LOG).
 */
export async function getPublicPhotoUrl(storagePath: string | null): Promise<string | null> {
  if (!storagePath || storagePath.startsWith(PENDING_PHOTO_PREFIX)) return null;
  const supabase = requireSupabase();
  const { data, error } = await supabase.storage
    .from(PROPERTY_PHOTOS_BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (error) throw new Error(errorMessage(error));
  return data.signedUrl;
}

// ---------------------------------------------------------------------------
// WhatsApp (apenas link wa.me — o envio é da Etapa 14)
// ---------------------------------------------------------------------------

/**
 * Link wa.me com o telefone público da empresa e uma mensagem
 * preenchida. Apenas constrói o link: não envia nada (o envio por
 * WhatsApp Business API é da Etapa 14). Retorna null sem telefone.
 */
export function whatsappLink(phone: string | null | undefined, message: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 0) return null;
  // Telefones brasileiros sem código do país: assume-se Brasil (+55).
  const international = digits.startsWith('55') ? digits : `55${digits}`;
  return `https://wa.me/${international}?text=${encodeURIComponent(message)}`;
}

// ---------------------------------------------------------------------------
// Formulário de contato / solicitação de visita (criam o lead no CRM)
// ---------------------------------------------------------------------------

export interface PortalLeadResult {
  contactId: string;
  inquiryId: string;
}

/**
 * Cria o lead no CRM a partir de uma consulta do portal: um
 * contato com origin = 'portal' (sem perfis ainda: a equipe os atribui
 * ao atendê-lo) + uma interação em seu histórico (canal
 * 'portal') + a consulta em listing_inquiries vinculada ao contato.
 * Reutiliza as tabelas do CRM da Etapa 3: não há tabela paralela
 * de leads. As políticas `*_portal_insert` da migração 013 são
 * as que permitem essas escritas como `anon`.
 */
async function createPortalLead(
  listing: Listing,
  input: PortalInquiryFormValues,
  subject: string,
  notes: string,
): Promise<PortalLeadResult> {
  const supabase = requireSupabase();

  // Os ids são gerados no cliente: `anon` não tem (nem deve ter)
  // permissão SELECT sobre contacts/listing_inquiries, então um
  // `.select('id')` após o insert falharia com "permission denied"
  // mesmo que o insert em si seja permitido pelas políticas
  // `*_portal_insert` da migração 013.
  const contactId = crypto.randomUUID();
  const inquiryId = crypto.randomUUID();

  const { error: contactError } = await supabase.from('contacts').insert({
    id: contactId,
    company_id: listing.company_id,
    type: 'person',
    full_name: input.visitorName.trim(),
    email: input.visitorEmail?.trim() || null,
    phone: input.visitorPhone?.trim() || null,
    origin: 'portal',
    status: 'prospect',
  });
  if (contactError) throw new Error(errorMessage(contactError));

  const { error: interactionError } = await supabase.from('contact_interactions').insert({
    company_id: listing.company_id,
    contact_id: contactId,
    user_id: null,
    type: 'note',
    channel: 'portal',
    subject,
    notes,
    occurred_at: new Date().toISOString(),
  });
  if (interactionError) throw new Error(errorMessage(interactionError));

  const { error: inquiryError } = await supabase.from('listing_inquiries').insert({
    id: inquiryId,
    company_id: listing.company_id,
    listing_id: listing.id,
    contact_id: contactId,
    visitor_name: input.visitorName.trim(),
    visitor_email: input.visitorEmail?.trim() || null,
    visitor_phone: input.visitorPhone?.trim() || null,
    message: input.message?.trim() || null,
    status: 'new',
  });
  if (inquiryError) throw new Error(errorMessage(inquiryError));

  return { contactId, inquiryId };
}

/**
 * Envia o formulário de contato do portal. Falha se o anúncio não
 * estiver publicado (a política RLS também o impediria). Registra o
 * evento 'inquiry' nas estatísticas (best effort).
 */
export async function submitPortalInquiry(
  listingId: string,
  input: PortalInquiryFormValues,
): Promise<PortalLeadResult> {
  const listing = await getPublishedListing(listingId);
  if (!listing) throw new Error('Este anúncio não está mais publicado.');

  const title = listing.public_title ?? 'este imóvel';
  const result = await createPortalLead(
    listing,
    input,
    'Consulta pelo portal',
    `Consulta do portal sobre "${title}"${input.message ? `: ${input.message.trim()}` : ' (sem mensagem)'}.`,
  );
  try {
    await recordListingEvent(listingId, 'inquiry');
  } catch {
    // Intencional: a consulta já foi salva; a estatística é secundária.
  }
  return result;
}

export interface PortalVisitResult extends PortalLeadResult {
  /** Id da visita criada, ou null se não havia corretor atribuível: a
   * solicitação fica registrada como consulta e a equipe agenda a
   * visita pelo painel. */
  visitId: string | null;
}

/**
 * Solicita uma visita pela ficha pública. Cria o lead e a
 * consulta (como submitPortalInquiry) e também uma visita com o
 * status inicial do modelo: 'scheduled' (o modelo não tem
 * 'requested'; ver migração 005). O corretor é resolvido por
 * portal_visit_broker(): o captador ativo do imóvel, ou, se não houver,
 * qualquer corretor ativo da empresa.
 */
export async function requestPortalVisit(
  listingId: string,
  input: PortalVisitFormValues,
): Promise<PortalVisitResult> {
  const supabase = requireSupabase();
  const listing = await getPublishedListing(listingId);
  if (!listing) throw new Error('Este anúncio não está mais publicado.');

  const scheduledAt = combineDateTime(input.date, input.time);
  const title = listing.public_title ?? 'este imóvel';
  const result = await createPortalLead(
    listing,
    input,
    'Solicitação de visita pelo portal',
    `Solicita visita a "${title}" em ${input.date} às ${input.time}` +
      `${input.message ? `: ${input.message.trim()}` : '.'}`,
  );
  try {
    await recordListingEvent(listingId, 'inquiry');
  } catch {
    // Intencional: a solicitação já foi salva; a estatística é secundária.
  }

  const { data: brokerId, error: brokerError } = await supabase.rpc('portal_visit_broker', {
    p_listing_id: listingId,
  });
  if (brokerError) throw new Error(errorMessage(brokerError));

  if (!brokerId) return { ...result, visitId: null };

  // Id gerado no cliente (mesmo motivo de createPortalLead:
  // `anon` não tem SELECT sobre visits e um `.select('id')` falharia).
  const visitId = crypto.randomUUID();
  const { error: visitError } = await supabase.from('visits').insert({
    id: visitId,
    company_id: listing.company_id,
    property_id: listing.property_id,
    client_id: result.contactId,
    broker_id: brokerId as string,
    scheduled_at: scheduledAt,
    duration_minutes: 60,
    status: 'scheduled',
    next_action: 'Confirmar visita solicitada pelo portal',
    created_by: null,
  });
  if (visitError) throw new Error(errorMessage(visitError));

  return { ...result, visitId };
}
