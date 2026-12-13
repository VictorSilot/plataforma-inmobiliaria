/**
 * Tipos de corretores (Etapa 5).
 *
 * Coincidem com a tabela public.brokers da migração 005 e com o
 * modelo de dados §11.1, mais a coluna documents (metadados de
 * documentos profissionais, ver a migração 005).
 */

export type BrokerStatus = 'active' | 'inactive' | 'suspended';

/** Especialidades de um corretor (text[] no banco; lista aberta no modelo). */
export type BrokerSpecialty = 'sale' | 'rent' | 'appraisal' | 'rural' | 'commercial';

export const BROKER_SPECIALTIES: Array<{ value: BrokerSpecialty; label: string }> = [
  { value: 'sale', label: 'Venda' },
  { value: 'rent', label: 'Aluguel' },
  { value: 'appraisal', label: 'Avaliação' },
  { value: 'rural', label: 'Rural' },
  { value: 'commercial', label: 'Comercial' },
];

export const BROKER_STATUS_LABELS: Record<BrokerStatus, string> = {
  active: 'Ativo',
  inactive: 'Inativo',
  suspended: 'Suspenso',
};

/** Metadado de um documento profissional (apenas metadados; o arquivo vive no Storage). */
export type BrokerDocumentType = 'creci_card' | 'diploma' | 'rg' | 'cpf' | 'other';

export const BROKER_DOCUMENT_TYPES: Array<{ value: BrokerDocumentType; label: string }> = [
  { value: 'creci_card', label: 'Carteira CRECI' },
  { value: 'diploma', label: 'Diploma / título' },
  { value: 'rg', label: 'RG' },
  { value: 'cpf', label: 'CPF' },
  { value: 'other', label: 'Outro' },
];

export interface BrokerDocument {
  document_type: BrokerDocumentType;
  file_name: string;
  /** Caminho do arquivo no Supabase Storage (ex.: <company_id>/brokers/<id>/creci.pdf). */
  storage_path: string;
  /** Data de verificação do documento, se foi verificado. */
  verified_at?: string | null;
}

export interface Broker {
  id: string;
  company_id: string;
  user_id: string;
  creci: string;
  creci_state: string;
  specialties: string[];
  status: BrokerStatus;
  hired_at: string | null;
  documents: BrokerDocument[];
  created_at: string;
  updated_at: string;
}

/** Corretor com os dados do seu perfil de usuário resolvidos. */
export interface BrokerWithProfile extends Broker {
  full_name: string;
  email: string;
  phone: string | null;
  job_title: string | null;
  profile_status: string;
}

/** Dados do painel de um corretor (agregados somente leitura). */
export interface BrokerDashboard {
  broker: BrokerWithProfile;
  /** Clientes com este corretor como responsável. */
  assignedClients: Array<{ id: string; full_name: string; status: string }>;
  /** Captações deste corretor (com o imóvel). */
  captures: Array<{
    id: string;
    property_id: string;
    property_title: string;
    property_code: string;
    status: string;
    capture_date: string;
    end_date: string | null;
  }>;
  /** Visitas do corretor (com imóvel e cliente). */
  visits: Array<{
    id: string;
    property_id: string;
    property_title: string;
    client_id: string;
    client_name: string;
    scheduled_at: string;
    status: string;
    outcome: string | null;
  }>;
  counts: {
    assignedClients: number;
    activeCaptures: number;
    totalVisits: number;
    upcomingVisits: number;
    doneVisits: number;
  };
}
