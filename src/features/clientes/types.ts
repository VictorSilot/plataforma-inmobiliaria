/**
 * Tipos do módulo CRM / clientes (Etapa 3).
 *
 * Espelham as colunas de `contacts` e `contact_profiles` (migração 001)
 * e de `contact_documents`, `contact_interactions` e `contact_tasks`
 * (migração 003), conforme docs/modelo-de-datos.md §4. Os tipos vivem aqui
 * e não em src/types/database.ts, que cobre apenas as tabelas da Etapa 2.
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

/** Tipos de documento controlados na aplicação (a coluna é texto livre). */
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
  client_kinds?: string[];
  budget_min?: number | null;
  budget_max?: number | null;
  payment_method?: string | null;
  needs_financing?: boolean;
  last_contact_at?: string | null;
  next_activity_at?: string | null;
  funnel_operation?: string | null;
  funnel_stage?: string | null;
  created_at: string;
  updated_at: string;
  /** Perfis do contato (contact_profiles), quando pedidos com o select. */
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

/** Um contato com seus perfis resolvidos (lista e ficha). */
export type ContactWithRoles = Contact & { roles: ContactRole[] };

/** Rótulos em português para a interface. */
export const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
  person: 'Pessoa',
  company: 'Empresa',
};

export const CONTACT_STATUS_LABELS: Record<ContactStatus, string> = {
  active: 'Ativo',
  prospect: 'Lead',
  inactive: 'Inativo',
  archived: 'Arquivado',
  blocked: 'Bloqueado',
};

export const CONTACT_ORIGIN_LABELS: Record<ContactOrigin, string> = {
  referral: 'Indicação',
  portal: 'Portal',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  walk_in: 'Presencial',
  advertisement: 'Publicidade',
  other: 'Outro',
};

export const MARITAL_STATUS_LABELS: Record<MaritalStatus, string> = {
  single: 'Solteiro(a)',
  married: 'Casado(a)',
  divorced: 'Divorciado(a)',
  widowed: 'Viúvo(a)',
  stable_union: 'União estável',
  other: 'Outro',
};

export const CONTACT_ROLE_LABELS: Record<ContactRole, string> = {
  owner: 'Proprietário',
  buyer: 'Comprador',
  seller: 'Vendedor',
  tenant: 'Inquilino',
  future_tenant: 'Futuro inquilino',
  investor: 'Investidor',
  lawyer: 'Advogado',
  supplier: 'Fornecedor',
  worker: 'Trabalhador',
  other: 'Outro',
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
  call: 'Ligação',
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  meeting: 'Reunião',
  visit: 'Visita',
  note: 'Nota',
  other: 'Outro',
};

export const INTERACTION_CHANNEL_LABELS: Record<InteractionChannel, string> = {
  phone: 'Telefone',
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  in_person: 'Presencial',
  portal: 'Portal',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'Pendente',
  in_progress: 'Em andamento',
  done: 'Concluída',
  cancelled: 'Cancelada',
  overdue: 'Vencida',
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
  urgent: 'Urgente',
};

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  rg: 'RG',
  cpf: 'CPF',
  cnpj: 'CNPJ',
  proof_of_address: 'Comprovante de residência',
  proof_of_income: 'Comprovante de renda',
  other: 'Outro documento',
};

/** Extrai os perfis de um contato (do select aninhado ou de uma lista simples). */
export function contactRoles(contact: Contact): ContactRole[] {
  return (contact.contact_profiles ?? []).map((profile) => profile.role);
}

/** Classificação comercial ampliada (Evolução §4). */
export const CLIENT_KINDS = [
  ['comprador','Comprador'],['vendedor','Vendedor'],['proprietario','Proprietário'],
  ['inquilino','Inquilino'],['fiador','Fiador'],['investidor','Investidor'],
  ['regularizacao','Cliente de regularização'],['avaliacao','Cliente de avaliação'],
  ['financiamento','Cliente de financiamento'],
] as const;
