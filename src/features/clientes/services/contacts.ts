import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  Contact,
  ContactOrigin,
  ContactRole,
  ContactStatus,
  ContactType,
  ContactWithRoles,
  MaritalStatus,
} from '../types';

/**
 * Servicio de contactos (Etapa 3).
 *
 * Todo pasa por RLS: las consultas solo ven contactos de la empresa del
 * usuario. `contacts.responsible_broker_id` sigue siendo un uuid sin FK
 * (la FK a brokers llega en la migración 005); aquí no se escribe.
 *
 * Consentimiento LGPD: no existe una tabla de historial de
 * consentimientos en el modelo, así que registrar o revocar el
 * consentimiento deja constancia en dos sitios: los campos
 * `consent_lgpd_at` / `consent_lgpd_source` del contacto y una nota en
 * `contact_interactions` (tipo `note`) con fecha, usuario y motivo. La
 * revocación no borra la nota: el historial queda.
 *
 * Anonimización LGPD: enmascara los datos personales del contacto
 * (nombre, documentos, correo, teléfonos, dirección, nacimiento) y lo
 * archiva, SIN borrar los registros vinculados (perfiles, interacciones,
 * tareas, documentos), que se conservan para la trazabilidad del negocio.
 * Los archivos subidos a Storage no se borran aquí: su eliminación es
 * tarea del administrador en Supabase (ver informe de la Etapa 3).
 */

export interface ContactFilters {
  search?: string;
  status?: ContactStatus | '';
  role?: ContactRole | '';
  origin?: ContactOrigin | '';
  type?: ContactType | '';
}

export interface CreateContactInput {
  type: ContactType;
  fullName: string;
  cpf?: string;
  cnpj?: string;
  rg?: string;
  birthDate?: string;
  maritalStatus?: MaritalStatus;
  profession?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  addressStreet?: string;
  addressNumber?: string;
  addressComplement?: string;
  addressNeighborhood?: string;
  addressCity?: string;
  addressState?: string;
  addressZipCode?: string;
  origin?: ContactOrigin;
  status?: ContactStatus;
  notes?: string;
  /** Papeles del contacto (contact_profiles). */
  roles: ContactRole[];
}

export type UpdateContactInput = Partial<Omit<CreateContactInput, 'roles'>> & {
  roles?: ContactRole[];
};

const CONTACT_SELECT = '*, contact_profiles(*)';

function toContactWithRoles(row: Contact): ContactWithRoles {
  return {
    ...row,
    roles: (row.contact_profiles ?? []).map((profile) => profile.role),
  };
}

function toDbRow(input: CreateContactInput | UpdateContactInput) {
  const row: Record<string, unknown> = {};
  if (input.type !== undefined) row.type = input.type;
  if (input.fullName !== undefined) row.full_name = input.fullName;
  if (input.cpf !== undefined) row.cpf = input.cpf || null;
  if (input.cnpj !== undefined) row.cnpj = input.cnpj || null;
  if (input.rg !== undefined) row.rg = input.rg || null;
  if (input.birthDate !== undefined) row.birth_date = input.birthDate || null;
  if (input.maritalStatus !== undefined) row.marital_status = input.maritalStatus || null;
  if (input.profession !== undefined) row.profession = input.profession || null;
  if (input.phone !== undefined) row.phone = input.phone || null;
  if (input.whatsapp !== undefined) row.whatsapp = input.whatsapp || null;
  if (input.email !== undefined) row.email = input.email || null;
  if (input.addressStreet !== undefined) row.address_street = input.addressStreet || null;
  if (input.addressNumber !== undefined) row.address_number = input.addressNumber || null;
  if (input.addressComplement !== undefined)
    row.address_complement = input.addressComplement || null;
  if (input.addressNeighborhood !== undefined)
    row.address_neighborhood = input.addressNeighborhood || null;
  if (input.addressCity !== undefined) row.address_city = input.addressCity || null;
  if (input.addressState !== undefined) row.address_state = input.addressState || null;
  if (input.addressZipCode !== undefined) row.address_zip_code = input.addressZipCode || null;
  if (input.origin !== undefined) row.origin = input.origin || null;
  if (input.status !== undefined) row.status = input.status;
  if (input.notes !== undefined) row.notes = input.notes || null;
  return row;
}

async function syncContactRoles(
  supabase: ReturnType<typeof requireSupabase>,
  companyId: string,
  contactId: string,
  roles: ContactRole[],
): Promise<void> {
  const { error: deleteError } = await supabase
    .from('contact_profiles')
    .delete()
    .eq('company_id', companyId)
    .eq('contact_id', contactId);
  if (deleteError) throw new Error(errorMessage(deleteError));

  if (roles.length === 0) return;
  const { error: insertError } = await supabase.from('contact_profiles').insert(
    roles.map((role) => ({ company_id: companyId, contact_id: contactId, role })),
  );
  if (insertError) throw new Error(errorMessage(insertError));
}

/** Lista de contactos de la empresa, con búsqueda y filtros. */
export async function listContacts(
  companyId: string,
  filters: ContactFilters = {},
): Promise<ContactWithRoles[]> {
  const supabase = requireSupabase();

  // Filtro por papel: primero los contact_id con ese papel.
  let roleContactIds: string[] | null = null;
  if (filters.role) {
    const { data, error } = await supabase
      .from('contact_profiles')
      .select('contact_id')
      .eq('company_id', companyId)
      .eq('role', filters.role);
    if (error) throw new Error(errorMessage(error));
    roleContactIds = ((data ?? []) as Array<{ contact_id: string }>).map(
      (row) => row.contact_id,
    );
    if (roleContactIds.length === 0) return [];
  }

  let query = supabase
    .from('contacts')
    .select(CONTACT_SELECT)
    .eq('company_id', companyId)
    .order('full_name');

  const search = filters.search?.trim();
  if (search) {
    const pattern = `%${search.replace(/[%_]/g, '')}%`;
    query = query.or(
      `full_name.ilike.${pattern},email.ilike.${pattern},cpf.ilike.${pattern},cnpj.ilike.${pattern},phone.ilike.${pattern}`,
    );
  }
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.origin) query = query.eq('origin', filters.origin);
  if (filters.type) query = query.eq('type', filters.type);
  if (roleContactIds) query = query.in('id', roleContactIds);

  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as Contact[]).map(toContactWithRoles);
}

/** Un contacto con sus papeles, o null si no existe / no es de la empresa. */
export async function getContact(
  companyId: string,
  contactId: string,
): Promise<ContactWithRoles | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contacts')
    .select(CONTACT_SELECT)
    .eq('company_id', companyId)
    .eq('id', contactId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  if (!data) return null;
  return toContactWithRoles(data as Contact);
}

/** Crea un contacto y sus papeles. */
export async function createContact(
  companyId: string,
  input: CreateContactInput,
): Promise<ContactWithRoles> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contacts')
    .insert({
      company_id: companyId,
      status: 'prospect',
      ...toDbRow(input),
    })
    .select(CONTACT_SELECT)
    .single();
  if (error) throw new Error(errorMessage(error));

  const contact = data as Contact;
  await syncContactRoles(supabase, companyId, contact.id, input.roles);
  return { ...contact, roles: input.roles, contact_profiles: [] };
}

/** Actualiza un contacto; si se pasan `roles`, se sincronizan sus papeles. */
export async function updateContact(
  companyId: string,
  contactId: string,
  input: UpdateContactInput,
): Promise<ContactWithRoles> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contacts')
    .update(toDbRow(input))
    .eq('company_id', companyId)
    .eq('id', contactId)
    .select(CONTACT_SELECT)
    .single();
  if (error) throw new Error(errorMessage(error));

  const contact = data as Contact;
  if (input.roles !== undefined) {
    await syncContactRoles(supabase, companyId, contactId, input.roles);
    return { ...contact, roles: input.roles, contact_profiles: [] };
  }
  return toContactWithRoles(contact);
}

/** Cambia el estado de un contacto (activo, inactivo, archivado, bloqueado). */
export async function setContactStatus(
  companyId: string,
  contactId: string,
  status: ContactStatus,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('contacts')
    .update({ status })
    .eq('company_id', companyId)
    .eq('id', contactId);
  if (error) throw new Error(errorMessage(error));
}

/**
 * Registra el consentimiento LGPD: fecha + origen en el contacto y una
 * nota en el historial con el usuario que lo registró. `source` lo
 * escribe el usuario (p. ej. "formulario presencial", "WhatsApp"); no
 * hay un texto legal inventado: el texto de consentimiento lo aporta
 * Victor o su asesor (ver plan-de-ejecucion, Etapa 3).
 */
export async function grantConsent(
  companyId: string,
  contactId: string,
  userId: string | null,
  source: string,
): Promise<void> {
  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('contacts')
    .update({ consent_lgpd_at: now, consent_lgpd_source: source })
    .eq('company_id', companyId)
    .eq('id', contactId);
  if (error) throw new Error(errorMessage(error));

  const { error: noteError } = await supabase.from('contact_interactions').insert({
    company_id: companyId,
    contact_id: contactId,
    user_id: userId,
    type: 'note',
    subject: 'Consentimiento LGPD registrado',
    notes: `Consentimiento para contacto/comunicación registrado (${source}) el ${now}.`,
    occurred_at: now,
  });
  if (noteError) throw new Error(errorMessage(noteError));
}

/**
 * Revoca el consentimiento LGPD: limpia fecha y origen en el contacto y
 * deja constancia en el historial con fecha y usuario. La revocación no
 * borra el registro previo: el historial conserva ambas notas.
 */
export async function revokeConsent(
  companyId: string,
  contactId: string,
  userId: string | null,
): Promise<void> {
  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('contacts')
    .update({ consent_lgpd_at: null, consent_lgpd_source: null })
    .eq('company_id', companyId)
    .eq('id', contactId);
  if (error) throw new Error(errorMessage(error));

  const { error: noteError } = await supabase.from('contact_interactions').insert({
    company_id: companyId,
    contact_id: contactId,
    user_id: userId,
    type: 'note',
    subject: 'Consentimiento LGPD revocado',
    notes: `Consentimiento para contacto/comunicación revocado el ${now}.`,
    occurred_at: now,
  });
  if (noteError) throw new Error(errorMessage(noteError));
}

/**
 * Anonimiza un contacto (LGPD): enmascara los datos personales y lo
 * archiva. Los registros vinculados (papeles, interacciones, tareas,
 * documentos) se conservan intactos para no romper la trazabilidad.
 */
export async function anonymizeContact(
  companyId: string,
  contactId: string,
  userId: string | null,
): Promise<void> {
  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('contacts')
    .update({
      full_name: 'Cliente anonimizado',
      cpf: null,
      cnpj: null,
      rg: null,
      birth_date: null,
      marital_status: null,
      profession: null,
      phone: null,
      whatsapp: null,
      email: null,
      address_street: null,
      address_number: null,
      address_complement: null,
      address_neighborhood: null,
      address_city: null,
      address_state: null,
      address_zip_code: null,
      consent_lgpd_at: null,
      consent_lgpd_source: null,
      notes: null,
      status: 'archived',
    })
    .eq('company_id', companyId)
    .eq('id', contactId);
  if (error) throw new Error(errorMessage(error));

  const { error: noteError } = await supabase.from('contact_interactions').insert({
    company_id: companyId,
    contact_id: contactId,
    user_id: userId,
    type: 'note',
    subject: 'Cliente anonimizado (LGPD)',
    notes: `Datos personales anonimizados el ${now}. Los registros vinculados se conservan.`,
    occurred_at: now,
  });
  if (noteError) throw new Error(errorMessage(noteError));
}
