import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Capture, CaptureStatus, CaptureWithDetails } from '../types';
import { getProperty } from './properties';

/**
 * Serviço de captações (Etapa 4).
 *
 * Regras do modelo (§5.4) e do plano de execução (Etapa 4):
 * - Uma captação vincula um imóvel, um proprietário (contacts) e um
 *   corretor captador. Como a tabela `brokers` não existe até a Etapa 5,
 *   `broker_id` guarda o `profiles.id` do usuário com perfil `corredor`
 *   (ver services/properties.ts: listBrokerUsers e a nota em types.ts).
 * - Um imóvel sem proprietário NÃO pode ser registrado como captação
 *   ativa: createCapture o rejeita.
 * - A comissão % não tem valor padrão no modelo: é definida pela
 *   empresa por captação; se não for combinada, fica null. Não se inventa
 *   nenhuma porcentagem.
 */

export interface CreateCaptureInput {
  property_id: string;
  broker_id: string;
  owner_id: string;
  capture_date: string;
  start_date?: string | null;
  end_date?: string | null;
  exclusivity?: Capture['exclusivity'];
  commission_percent?: number | null;
  terms?: string | null;
}

export async function listCaptures(companyId: string): Promise<CaptureWithDetails[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('captures')
    .select('*')
    .eq('company_id', companyId)
    .order('capture_date', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  const captures = (data ?? []) as Capture[];
  if (captures.length === 0) return [];

  // Os nomes são resolvidos com consultas separadas: `captures.broker_id`
  // NÃO tem FK (chega na migração 005), então o PostgREST não pode
  // fazer o join embutido. Também não se usa o join embutido de
  // properties/contacts para não depender dos nomes das FKs.
  const propertyIds = [...new Set(captures.map((c) => c.property_id))];
  const ownerIds = [...new Set(captures.map((c) => c.owner_id))];
  const brokerIds = [...new Set(captures.map((c) => c.broker_id))];

  const [propertiesRes, ownersRes, brokersRes] = await Promise.all([
    supabase.from('properties').select('id, title, code').in('id', propertyIds),
    supabase.from('contacts').select('id, full_name').in('id', ownerIds),
    supabase.from('profiles').select('id, full_name').in('id', brokerIds),
  ]);
  if (propertiesRes.error) throw new Error(errorMessage(propertiesRes.error));
  if (ownersRes.error) throw new Error(errorMessage(ownersRes.error));
  if (brokersRes.error) throw new Error(errorMessage(brokersRes.error));

  const propertyById = new Map(
    ((propertiesRes.data ?? []) as Array<{ id: string; title: string; code: string }>).map((p) => [
      p.id,
      p,
    ]),
  );
  const ownerById = new Map(
    ((ownersRes.data ?? []) as Array<{ id: string; full_name: string }>).map((o) => [o.id, o]),
  );
  const brokerById = new Map(
    ((brokersRes.data ?? []) as Array<{ id: string; full_name: string }>).map((b) => [b.id, b]),
  );

  return captures.map((capture) => ({
    ...capture,
    property_title: propertyById.get(capture.property_id)?.title ?? null,
    property_code: propertyById.get(capture.property_id)?.code ?? null,
    owner_name: ownerById.get(capture.owner_id)?.full_name ?? null,
    broker_name: brokerById.get(capture.broker_id)?.full_name ?? null,
  }));
}

export async function listCapturesForProperty(
  companyId: string,
  propertyId: string,
): Promise<Capture[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('captures')
    .select('*')
    .eq('company_id', companyId)
    .eq('property_id', propertyId)
    .order('capture_date', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as Capture[];
}

export async function createCapture(
  companyId: string,
  input: CreateCaptureInput,
): Promise<Capture> {
  const supabase = requireSupabase();

  if (!input.broker_id) throw new Error('Selecione o corretor captador.');
  if (!input.owner_id) throw new Error('Selecione o proprietário que autoriza a captação.');
  if (input.start_date && input.end_date && input.start_date > input.end_date) {
    throw new Error('A data de fim da vigência não pode ser anterior à de início.');
  }
  if (
    input.commission_percent !== undefined &&
    input.commission_percent !== null &&
    (input.commission_percent < 0 || input.commission_percent > 100)
  ) {
    throw new Error('A comissão deve estar entre 0 e 100 %.');
  }

  // O imóvel deve ter proprietário cadastrado (plano, Etapa 4).
  const property = await getProperty(companyId, input.property_id);
  if (!property) throw new Error('Imóvel não encontrado.');
  if (!property.owner_id) {
    throw new Error(
      'O imóvel não tem proprietário cadastrado. Atribua um proprietário antes de criar a captação.',
    );
  }

  const { data, error } = await supabase
    .from('captures')
    .insert({
      company_id: companyId,
      property_id: input.property_id,
      broker_id: input.broker_id,
      owner_id: input.owner_id,
      capture_date: input.capture_date,
      start_date: input.start_date || null,
      end_date: input.end_date || null,
      exclusivity: input.exclusivity ?? 'non_exclusive',
      commission_percent: input.commission_percent ?? null,
      terms: input.terms?.trim() || null,
      status: 'active',
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Capture;
}

export async function updateCaptureStatus(
  companyId: string,
  captureId: string,
  status: CaptureStatus,
): Promise<Capture> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('captures')
    .update({ status })
    .eq('company_id', companyId)
    .eq('id', captureId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Capture;
}
