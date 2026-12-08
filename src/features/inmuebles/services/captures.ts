import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Capture, CaptureStatus, CaptureWithDetails } from '../types';
import { getProperty } from './properties';

/**
 * Servicio de captaciones (Etapa 4).
 *
 * Reglas del modelo (§5.4) y del plan de ejecución (Etapa 4):
 * - Una captación vincula un inmueble, un propietario (contacts) y un
 *   corredor captador. Como la tabla `brokers` no existe hasta la Etapa 5,
 *   `broker_id` guarda el `profiles.id` del usuario con rol `corredor`
 *   (ver services/properties.ts: listBrokerUsers y la nota en types.ts).
 * - Un inmueble sin propietario NO se puede registrar como captación
 *   activa: createCapture lo rechaza.
 * - La comisión % no tiene valor por defecto en el modelo: la define la
 *   empresa por captación; si no se pacta, queda en null. No se inventa
 *   ningún porcentaje.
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

  // Los nombres se resuelven con consultas separadas: `captures.broker_id`
  // NO tiene FK (llega en la migración 005), así que PostgREST no puede
  // hacer el join embebido. Tampoco se usa el join embebido de
  // properties/contacts para no depender de los nombres de las FK.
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

  if (!input.broker_id) throw new Error('Selecciona el corredor captador.');
  if (!input.owner_id) throw new Error('Selecciona el propietario que autoriza la captación.');
  if (input.start_date && input.end_date && input.start_date > input.end_date) {
    throw new Error('La fecha de fin de vigencia no puede ser anterior a la de inicio.');
  }
  if (
    input.commission_percent !== undefined &&
    input.commission_percent !== null &&
    (input.commission_percent < 0 || input.commission_percent > 100)
  ) {
    throw new Error('La comisión debe estar entre 0 y 100 %.');
  }

  // El inmueble debe tener propietario registrado (plan, Etapa 4).
  const property = await getProperty(companyId, input.property_id);
  if (!property) throw new Error('Inmueble no encontrado.');
  if (!property.owner_id) {
    throw new Error(
      'El inmueble no tiene propietario registrado. Asigna un propietario antes de crear la captación.',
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
