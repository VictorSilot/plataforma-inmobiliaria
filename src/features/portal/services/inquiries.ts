import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { InquiryStatus, ListingInquiry } from '../types';

/**
 * Serviço de leads do portal (Etapa 13): consultas recebidas pelo
 * portal público. Só a equipe com sessão o usa (políticas
 * `*_tenant_isolation` da migração 013).
 *
 * O lead já existe no CRM: cada consulta tem seu contato
 * (origin = 'portal') e sua interação no histórico (ver
 * services/publicPortal.ts). Aqui, apenas o status da
 * consulta é gerenciado (nova → contatado → qualificado/convertido/descartado).
 * Alterar o status não cria nem exclui nada no CRM.
 */

export interface ListingInquiryWithListing extends ListingInquiry {
  listing_title: string | null;
  listing_status: string | null;
}

export interface InquiryFilters {
  status?: InquiryStatus | '';
}

/** Consultas do portal da empresa, mais recentes primeiro. */
export async function listInquiries(
  companyId: string,
  filters: InquiryFilters = {},
): Promise<ListingInquiryWithListing[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('listing_inquiries')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (filters.status) query = query.eq('status', filters.status);
  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  const inquiries = (data ?? []) as ListingInquiry[];

  const listingIds = [...new Set(inquiries.map((i) => i.listing_id))];
  const listingTitles = new Map<string, { title: string | null; status: string | null }>();
  if (listingIds.length > 0) {
    const { data: listingRows, error: listingsError } = await supabase
      .from('listings')
      .select('id, public_title, status')
      .eq('company_id', companyId)
      .in('id', listingIds);
    if (listingsError) throw new Error(errorMessage(listingsError));
    for (const row of (listingRows ?? []) as Array<{
      id: string;
      public_title: string | null;
      status: string;
    }>) {
      listingTitles.set(row.id, { title: row.public_title, status: row.status });
    }
  }

  return inquiries.map((inquiry) => {
    const listing = listingTitles.get(inquiry.listing_id);
    return {
      ...inquiry,
      listing_title: listing?.title ?? null,
      listing_status: listing?.status ?? null,
    };
  });
}

/** Altera o status de uma consulta (nova, contatado, qualificado, descartado, convertido). */
export async function setInquiryStatus(
  companyId: string,
  inquiryId: string,
  status: InquiryStatus,
): Promise<ListingInquiry> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('listing_inquiries')
    .update({ status })
    .eq('company_id', companyId)
    .eq('id', inquiryId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as ListingInquiry;
}
