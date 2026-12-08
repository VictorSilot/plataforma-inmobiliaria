/**
 * Tipos de corredores (Etapa 5).
 *
 * Coinciden con la tabla public.brokers de la migración 005 y con el
 * modelo de datos §11.1, más la columna documents (metadatos de
 * documentos profesionales, ver la migración 005).
 */

export type BrokerStatus = 'active' | 'inactive' | 'suspended';

/** Especialidades de un corredor (text[] en la base; lista abierta en el modelo). */
export type BrokerSpecialty = 'sale' | 'rent' | 'appraisal' | 'rural' | 'commercial';

export const BROKER_SPECIALTIES: Array<{ value: BrokerSpecialty; label: string }> = [
  { value: 'sale', label: 'Venta' },
  { value: 'rent', label: 'Alquiler' },
  { value: 'appraisal', label: 'Tasación' },
  { value: 'rural', label: 'Rural' },
  { value: 'commercial', label: 'Comercial' },
];

export const BROKER_STATUS_LABELS: Record<BrokerStatus, string> = {
  active: 'Activo',
  inactive: 'Inactivo',
  suspended: 'Suspendido',
};

/** Metadato de un documento profesional (solo metadatos; el archivo vive en Storage). */
export type BrokerDocumentType = 'creci_card' | 'diploma' | 'rg' | 'cpf' | 'other';

export const BROKER_DOCUMENT_TYPES: Array<{ value: BrokerDocumentType; label: string }> = [
  { value: 'creci_card', label: 'Tarjeta CRECI' },
  { value: 'diploma', label: 'Diploma / título' },
  { value: 'rg', label: 'RG' },
  { value: 'cpf', label: 'CPF' },
  { value: 'other', label: 'Otro' },
];

export interface BrokerDocument {
  document_type: BrokerDocumentType;
  file_name: string;
  /** Ruta del archivo en Supabase Storage (p. ej. <company_id>/brokers/<id>/creci.pdf). */
  storage_path: string;
  /** Fecha de verificación del documento, si se verificó. */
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

/** Corredor con los datos de su perfil de usuario resueltos. */
export interface BrokerWithProfile extends Broker {
  full_name: string;
  email: string;
  phone: string | null;
  job_title: string | null;
  profile_status: string;
}

/** Datos del panel de un corredor (agregados de solo lectura). */
export interface BrokerDashboard {
  broker: BrokerWithProfile;
  /** Clientes con este corredor como responsable. */
  assignedClients: Array<{ id: string; full_name: string; status: string }>;
  /** Captaciones de este corredor (con el inmueble). */
  captures: Array<{
    id: string;
    property_id: string;
    property_title: string;
    property_code: string;
    status: string;
    capture_date: string;
    end_date: string | null;
  }>;
  /** Visitas del corredor (con inmueble y cliente). */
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
