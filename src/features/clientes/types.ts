/**
 * Tipos del módulo CRM / clientes (Etapa 3).
 *
 * Espejan las columnas de `contacts` y `contact_profiles` (migración 001)
 * y de `contact_documents`, `contact_interactions` y `contact_tasks`
 * (migración 003), según docs/modelo-de-datos.md §4. Los tipos viven aquí
 * y no en src/types/database.ts, que cubre solo las tablas de la Etapa 2.
 */

export type ContactType = 'person' | 'company';
export type ContactStatus = 'active' | 'prospect' | 'inactive' | 'archived' | 'blocked';
export type ContactOrigin =
  | 'referral'
  | 'portal'
  | 'whatsapp'
  | 'instagram'
  | 'walk_in'
  | 'advertisement'
  | 'other';
export type MaritalStatus = 'single' | 'married' | 'divorced' | 'widowed' | 'stable_union' | 'other';
export type ContactRole =
  | 'owner'
  | 'buyer'
  | 'seller'
  | 'tenant'
  | 'future_tenant'
  | 'investor'
  | 'lawyer'
  | 'supplier'
  | 'worker'
  | 'other';
export type InteractionType = 'call' | 'whatsapp' | 'email' | 'meeting' | 'visit' | 'note' | 'other';
export type InteractionChannel = 'phone' | 'whatsapp' | 'email' | 'in_person' | 'portal';
export type TaskStatus = 'pending' | 'in_progress' | 'done' | 'cancelled' | 'overdue';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

/** Tipos de documento controlados en la aplicación (la columna es texto libre). */
export type DocumentType =
  | 'rg'
  | 'cpf'
  | 'cnpj'
  | 'proof_of_address'
  | 'proof_of_income'
  | 'other';

export interface Contact {
  id: string;
  company_id: string;
  type: ContactType;
  full_name: string;
  cpf: string | null;
  cnpj: string | null;
  rg: string | null;
  birth_date: string | null;
  marital_status: MaritalStatus | null;
  profession: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  address_street: string | null;
  address_number: string | null;
  address_complement: string | null;
  address_neighborhood: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip_code: string | null;
  origin: ContactOrigin | null;
  responsible_broker_id: string | null;
  status: ContactStatus;
  consent_lgpd_at: string | null;
  consent_lgpd_source: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  /** Papeles del contacto (contact_profiles), cuando se pidieron con el select. */
  contact_profiles?: ContactProfile[];
}

export interface ContactProfile {
  id: string;
  company_id: string;
  contact_id: string;
  role: ContactRole;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContactDocument {
  id: string;
  company_id: string;
  contact_id: string;
  document_type: string;
  file_name: string;
  storage_path: string;
  mime_type: string | null;
  file_size_bytes: number | null;
  verified_at: string | null;
  verified_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContactInteraction {
  id: string;
  company_id: string;
  contact_id: string;
  user_id: string | null;
  type: InteractionType;
  channel: InteractionChannel | null;
  subject: string | null;
  notes: string;
  occurred_at: string;
  next_contact_at: string | null;
  next_contact_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContactTask {
  id: string;
  company_id: string;
  contact_id: string | null;
  assigned_to: string | null;
  created_by: string | null;
  title: string;
  description: string | null;
  due_at: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Un contacto con sus papeles resueltos (lista y ficha). */
export type ContactWithRoles = Contact & { roles: ContactRole[] };

/** Etiquetas en español para la interfaz. */
export const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
  person: 'Persona',
  company: 'Empresa',
};

export const CONTACT_STATUS_LABELS: Record<ContactStatus, string> = {
  active: 'Activo',
  prospect: 'Prospecto',
  inactive: 'Inactivo',
  archived: 'Archivado',
  blocked: 'Bloqueado',
};

export const CONTACT_ORIGIN_LABELS: Record<ContactOrigin, string> = {
  referral: 'Referencia',
  portal: 'Portal',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  walk_in: 'Presencial',
  advertisement: 'Publicidad',
  other: 'Otro',
};

export const MARITAL_STATUS_LABELS: Record<MaritalStatus, string> = {
  single: 'Soltero/a',
  married: 'Casado/a',
  divorced: 'Divorciado/a',
  widowed: 'Viudo/a',
  stable_union: 'Unión estable',
  other: 'Otro',
};

export const CONTACT_ROLE_LABELS: Record<ContactRole, string> = {
  owner: 'Propietario',
  buyer: 'Comprador',
  seller: 'Vendedor',
  tenant: 'Inquilino',
  future_tenant: 'Futuro inquilino',
  investor: 'Inversionista',
  lawyer: 'Abogado',
  supplier: 'Proveedor',
  worker: 'Trabajador',
  other: 'Otro',
};

export const ALL_CONTACT_ROLES: ContactRole[] = [
  'owner',
  'buyer',
  'seller',
  'tenant',
  'future_tenant',
  'investor',
  'lawyer',
  'supplier',
  'worker',
  'other',
];

export const INTERACTION_TYPE_LABELS: Record<InteractionType, string> = {
  call: 'Llamada',
  whatsapp: 'WhatsApp',
  email: 'Correo',
  meeting: 'Reunión',
  visit: 'Visita',
  note: 'Nota',
  other: 'Otra',
};

export const INTERACTION_CHANNEL_LABELS: Record<InteractionChannel, string> = {
  phone: 'Teléfono',
  whatsapp: 'WhatsApp',
  email: 'Correo',
  in_person: 'Presencial',
  portal: 'Portal',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'Pendiente',
  in_progress: 'En curso',
  done: 'Completada',
  cancelled: 'Cancelada',
  overdue: 'Vencida',
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Baja',
  medium: 'Media',
  high: 'Alta',
  urgent: 'Urgente',
};

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  rg: 'RG',
  cpf: 'CPF',
  cnpj: 'CNPJ',
  proof_of_address: 'Comprobante de domicilio',
  proof_of_income: 'Comprobante de ingresos',
  other: 'Otro documento',
};

/** Extrae los papeles de un contacto (del select anidado o de una lista plana). */
export function contactRoles(contact: Contact): ContactRole[] {
  return (contact.contact_profiles ?? []).map((profile) => profile.role);
}
