import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  CaseStatus,
  FinancialStatus,
  JudicialCase,
  LaudoDraftSections,
} from '../types';
import { CASE_STATUS_TRANSITIONS, LAUDO_STATUS_TRANSITIONS } from '../types';

/**
 * Servicio de expedientes judiciales (Etapa 11, modelo §13.1).
 *
 * SEPARACIÓN JUDICIAL / COMERCIAL: este servicio consulta
 * ÚNICAMENTE la tabla `judicial_cases`. Las evaluaciones comerciales
 * (PTAM) viven en `valuations` (Etapa 10) y ningún listado de este
 * módulo las toca: un expediente judicial nunca aparece en un listado
 * de evaluaciones ni viceversa (ver tests/features/pericias/cases.test.ts).
 *
 * Estados (modelo §2): active → suspended → active; active/suspended →
 * closed → archived; active → archived | cancelled. Las transiciones
 * inválidas se rechazan antes de tocar la base (CASE_STATUS_TRANSITIONS).
 *
 * Honorarios: fees_value / fees_status son SOLO los valores que el
 * usuario introduce. No hay cálculo ni valor por defecto.
 */

export interface JudicialCaseFilters {
  status?: CaseStatus | '';
  search?: string;
}

export interface CreateJudicialCaseInput {
  case_number: string;
  court?: string | null;
  vara?: string | null;
  comarca?: string | null;
  plaintiff_id?: string | null;
  defendant_id?: string | null;
  plaintiff_lawyer_id?: string | null;
  defendant_lawyer_id?: string | null;
  expert_id?: string | null;
  appointment_date?: string | null;
  object: string;
  fees_value?: number | null;
  fees_status?: FinancialStatus | null;
}

export type UpdateJudicialCaseInput = Partial<
  Omit<CreateJudicialCaseInput, 'case_number'> & { case_number?: string }
>;

/** Expedientes de la empresa, con búsqueda por número de proceso y filtro por estado. */
export async function listJudicialCases(
  companyId: string,
  filters: JudicialCaseFilters = {},
): Promise<JudicialCase[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('judicial_cases')
    .select('*')
    .eq('company_id', companyId)
    .order('updated_at', { ascending: false });

  const search = filters.search?.trim();
  if (search) {
    const pattern = `%${search.replace(/[%_]/g, '')}%`;
    query = query.or(`case_number.ilike.${pattern}`);
  }
  if (filters.status) query = query.eq('status', filters.status);

  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as JudicialCase[];
}

/** Un expediente de la empresa, o null si no existe / no es de la empresa. */
export async function getJudicialCase(
  companyId: string,
  caseId: string,
): Promise<JudicialCase | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('judicial_cases')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', caseId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase | null;
}

/** Crea un expediente en estado activo, con el laudo en borrador. */
export async function createJudicialCase(
  companyId: string,
  input: CreateJudicialCaseInput,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('judicial_cases')
    .insert({
      company_id: companyId,
      case_number: input.case_number.trim(),
      court: input.court ?? null,
      vara: input.vara ?? null,
      comarca: input.comarca ?? null,
      plaintiff_id: input.plaintiff_id ?? null,
      defendant_id: input.defendant_id ?? null,
      plaintiff_lawyer_id: input.plaintiff_lawyer_id ?? null,
      defendant_lawyer_id: input.defendant_lawyer_id ?? null,
      expert_id: input.expert_id ?? null,
      appointment_date: input.appointment_date ?? null,
      object: input.object.trim(),
      fees_value: input.fees_value ?? null,
      fees_status: input.fees_status ?? null,
      status: 'active',
      laudo_status: 'draft',
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/** Edita los datos de un expediente activo o suspendido. */
export async function updateJudicialCase(
  companyId: string,
  caseId: string,
  input: UpdateJudicialCaseInput,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const current = await getJudicialCase(companyId, caseId);
  if (!current) throw new Error('Expediente no encontrado.');
  if (current.status !== 'active' && current.status !== 'suspended') {
    throw new Error(
      `Solo se pueden editar los datos de un expediente activo o suspendido (estado actual: "${current.status}").`,
    );
  }
  const patch: Record<string, unknown> = {};
  if (input.case_number !== undefined) patch.case_number = input.case_number.trim();
  if (input.court !== undefined) patch.court = input.court;
  if (input.vara !== undefined) patch.vara = input.vara;
  if (input.comarca !== undefined) patch.comarca = input.comarca;
  if (input.plaintiff_id !== undefined) patch.plaintiff_id = input.plaintiff_id;
  if (input.defendant_id !== undefined) patch.defendant_id = input.defendant_id;
  if (input.plaintiff_lawyer_id !== undefined) patch.plaintiff_lawyer_id = input.plaintiff_lawyer_id;
  if (input.defendant_lawyer_id !== undefined) patch.defendant_lawyer_id = input.defendant_lawyer_id;
  if (input.expert_id !== undefined) patch.expert_id = input.expert_id;
  if (input.appointment_date !== undefined) patch.appointment_date = input.appointment_date;
  if (input.object !== undefined) patch.object = input.object.trim();
  if (input.fees_value !== undefined) patch.fees_value = input.fees_value;
  if (input.fees_status !== undefined) patch.fees_status = input.fees_status;
  const { data, error } = await supabase
    .from('judicial_cases')
    .update(patch)
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/** Actualiza solo los honorarios (valor y estado, tal como los introduce el usuario). */
export async function updateCaseFees(
  companyId: string,
  caseId: string,
  fees: { fees_value?: number | null; fees_status?: FinancialStatus | null },
): Promise<JudicialCase> {
  return updateJudicialCase(companyId, caseId, fees);
}

/** Cambia el estado del expediente según las transiciones permitidas. */
export async function changeCaseStatus(
  companyId: string,
  caseId: string,
  to: CaseStatus,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const current = await getJudicialCase(companyId, caseId);
  if (!current) throw new Error('Expediente no encontrado.');
  if (!CASE_STATUS_TRANSITIONS[current.status].includes(to)) {
    throw new Error(
      `No se puede pasar un expediente de "${current.status}" a "${to}".`,
    );
  }
  const { data, error } = await supabase
    .from('judicial_cases')
    .update({ status: to })
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/** Guarda las secciones del laudo redactadas por el perito (borrador). */
export async function updateLaudoDraft(
  companyId: string,
  caseId: string,
  sections: LaudoDraftSections,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const current = await getJudicialCase(companyId, caseId);
  if (!current) throw new Error('Expediente no encontrado.');
  if (current.laudo_status === 'approved' || current.laudo_status === 'delivered') {
    throw new Error(
      'El laudo ya fue aprobado: para cambiarlo hay que volver a ponerlo en revisión.',
    );
  }
  const { data, error } = await supabase
    .from('judicial_cases')
    .update({ laudo_draft: sections })
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/**
 * Aprueba el laudo (borrador o en revisión → aprobado).
 *
 * EXIGE confirmación explícita: `options.confirmed` debe ser `true`.
 * Sin ella lanza un error y NO toca el expediente. Registra quién
 * aprobó y cuándo. Solo un humano aprueba un laudo; la plataforma
 * nunca lo aprueba por sí misma.
 */
export async function approveLaudo(
  companyId: string,
  caseId: string,
  userId: string | null,
  options: { confirmed: boolean },
): Promise<JudicialCase> {
  if (!options.confirmed) {
    throw new Error(
      'La aprobación del laudo requiere confirmación explícita: un borrador no se aprueba sin revisarlo.',
    );
  }
  const supabase = requireSupabase();
  const current = await getJudicialCase(companyId, caseId);
  if (!current) throw new Error('Expediente no encontrado.');
  if (!LAUDO_STATUS_TRANSITIONS[current.laudo_status].includes('approved')) {
    throw new Error(
      `No se puede aprobar un laudo en estado "${current.laudo_status}".`,
    );
  }
  const { data, error } = await supabase
    .from('judicial_cases')
    .update({
      laudo_status: 'approved',
      laudo_approved_by: userId,
      laudo_approved_at: new Date().toISOString(),
    })
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/** Marca el laudo como en revisión (borrador → en revisión, o aprobado → en revisión). */
export async function markLaudoUnderReview(
  companyId: string,
  caseId: string,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const current = await getJudicialCase(companyId, caseId);
  if (!current) throw new Error('Expediente no encontrado.');
  if (!LAUDO_STATUS_TRANSITIONS[current.laudo_status].includes('under_review')) {
    throw new Error(
      `No se puede poner en revisión un laudo en estado "${current.laudo_status}".`,
    );
  }
  const { data, error } = await supabase
    .from('judicial_cases')
    .update({ laudo_status: 'under_review' })
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/** Marca un laudo aprobado como entregado. */
export async function markLaudoDelivered(
  companyId: string,
  caseId: string,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const current = await getJudicialCase(companyId, caseId);
  if (!current) throw new Error('Expediente no encontrado.');
  if (!LAUDO_STATUS_TRANSITIONS[current.laudo_status].includes('delivered')) {
    throw new Error(
      `Solo se puede entregar un laudo aprobado (estado actual: "${current.laudo_status}").`,
    );
  }
  const { data, error } = await supabase
    .from('judicial_cases')
    .update({ laudo_status: 'delivered' })
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/** Registra la ruta del PDF del laudo en Storage (o "pendiente/…" si no se subió). */
export async function setCaseReportPath(
  companyId: string,
  caseId: string,
  storagePath: string | null,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('judicial_cases')
    .update({ report_storage_path: storagePath })
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}
