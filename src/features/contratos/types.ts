/**
 * Tipos del módulo de contratos y documentos (Etapa 6).
 *
 * Espejan las columnas de `contract_templates`, `contracts` y
 * `contract_versions` (migración 006, modelo §6). El idioma del
 * documento (`language`) y la aprobación (`approved_by`/`approved_at`)
 * son ampliaciones documentadas en la migración 006: el plan de la
 * Etapa 6 las exige y el modelo no las contempla.
 *
 * REGLA DE ORO DE ESTE MÓDULO: la plataforma solo rellena marcadores
 * {{campo}} con datos reales del sistema. Nunca inventa cláusulas
 * legales, valores ni reglas financieras.
 */

export type TemplateLanguage = 'es' | 'pt';
export type TemplateCategory = 'sale' | 'rent' | 'administration' | 'capture' | 'service' | 'other';
export type TemplateStatus = 'active' | 'archived';
export type ContractStatus =
  | 'draft'
  | 'pending_signature'
  | 'active'
  | 'expired'
  | 'terminated'
  | 'cancelled';
export type SignatureStatus = 'pending' | 'signed' | 'declined';
export type TemplateFieldType = 'text' | 'number' | 'date' | 'money';

/** Un campo editable de una plantilla (elemento de `fields_schema`). */
export interface TemplateField {
  key: string;
  label: string;
  type: TemplateFieldType;
  required: boolean;
}

export interface ContractTemplate {
  id: string;
  company_id: string;
  name: string;
  category: TemplateCategory;
  body: string;
  fields_schema: TemplateField[];
  version: number;
  status: TemplateStatus;
  language: TemplateLanguage;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Datos variables de un contrato (columna `data`, jsonb). */
export type ContractData = Record<string, string | number | null>;

export interface Contract {
  id: string;
  company_id: string;
  template_id: string | null;
  template_version: number | null;
  property_id: string | null;
  owner_id: string | null;
  client_id: string | null;
  broker_id: string | null;
  rental_contract_id: string | null;
  title: string;
  data: ContractData;
  status: ContractStatus;
  signed_at: string | null;
  pdf_storage_path: string | null;
  signed_pdf_storage_path: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContractVersion {
  id: string;
  company_id: string;
  contract_id: string;
  version_number: number;
  data: ContractData;
  pdf_storage_path: string | null;
  signature_status: SignatureStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Resúmenes mínimos que el generador de contratos necesita de otras
 * entidades. El módulo de contratos NO importa servicios de clientes,
 * inmuebles ni corredores: lee solo los campos que usa (ver
 * services/lookups.ts). Así cada módulo sigue siendo autónomo.
 */
export interface ContractParty {
  id: string;
  full_name: string;
  cpf: string | null;
  cnpj: string | null;
  rg: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  address_street: string | null;
  address_number: string | null;
  address_complement: string | null;
  address_neighborhood: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip_code: string | null;
}

export interface ContractProperty {
  id: string;
  code: string;
  title: string;
  type: string;
  purpose: string;
  status: string;
  owner_id: string | null;
  address_street: string | null;
  address_number: string | null;
  address_complement: string | null;
  address_neighborhood: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip_code: string | null;
  bedrooms: number;
  bathrooms: number;
  total_area_m2: number | null;
  sale_price: number | null;
  rent_price: number | null;
  condo_fee: number | null;
}

export interface ContractBroker {
  id: string;
  creci: string;
  creci_state: string;
  full_name: string;
}

export interface ContractCompany {
  id: string;
  legal_name: string;
  trade_name: string | null;
  email: string | null;
  phone: string | null;
}

/** Etiquetas en español para la interfaz. */
export const TEMPLATE_CATEGORY_LABELS: Record<TemplateCategory, string> = {
  sale: 'Venta',
  rent: 'Alquiler',
  administration: 'Administración',
  capture: 'Captación',
  service: 'Prestación de servicios',
  other: 'Otro',
};

export const TEMPLATE_LANGUAGE_LABELS: Record<TemplateLanguage, string> = {
  es: 'Español',
  pt: 'Portugués',
};

export const TEMPLATE_STATUS_LABELS: Record<TemplateStatus, string> = {
  active: 'Activa',
  archived: 'Archivada',
};

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  draft: 'Borrador',
  pending_signature: 'Pendiente de firma',
  active: 'Vigente',
  expired: 'Vencido',
  terminated: 'Rescindido',
  cancelled: 'Cancelado',
};

export const SIGNATURE_STATUS_LABELS: Record<SignatureStatus, string> = {
  pending: 'Pendiente',
  signed: 'Firmado',
  declined: 'Rechazado',
};

export const TEMPLATE_FIELD_TYPE_LABELS: Record<TemplateFieldType, string> = {
  text: 'Texto',
  number: 'Número',
  date: 'Fecha',
  money: 'Dinero (R$)',
};

/**
 * Variables que la plataforma sabe rellenar con datos reales del
 * sistema. La plantilla puede usar cualquier marcador {{clave}}; si la
 * clave no está en esta lista ni en `fields_schema`, el generador la
 * marca como faltante y NO inventa un valor.
 *
 * `inquilino_nombre` es un alias de `cliente_nombre` (mismo valor): las
 * plantillas de alquiler suelen referirse al cliente como inquilino.
 */
export interface TemplateVariable {
  key: string;
  label: string;
  description: string;
  source: 'empresa' | 'cliente' | 'propietario' | 'inmueble' | 'corredor' | 'contrato';
}

export const TEMPLATE_VARIABLES: TemplateVariable[] = [
  { key: 'empresa_nombre', label: 'Nombre de la empresa', description: 'Nombre comercial (o razón social) de la empresa.', source: 'empresa' },
  { key: 'empresa_email', label: 'Correo de la empresa', description: 'Correo de contacto de la empresa.', source: 'empresa' },
  { key: 'empresa_telefono', label: 'Teléfono de la empresa', description: 'Teléfono de contacto de la empresa.', source: 'empresa' },
  { key: 'cliente_nombre', label: 'Nombre del cliente', description: 'Nombre completo del cliente (comprador o inquilino).', source: 'cliente' },
  { key: 'inquilino_nombre', label: 'Nombre del inquilino', description: 'Alias de cliente_nombre para plantillas de alquiler.', source: 'cliente' },
  { key: 'cliente_cpf', label: 'CPF del cliente', description: 'CPF del cliente, si está registrado.', source: 'cliente' },
  { key: 'cliente_cnpj', label: 'CNPJ del cliente', description: 'CNPJ del cliente (persona jurídica), si está registrado.', source: 'cliente' },
  { key: 'cliente_rg', label: 'RG del cliente', description: 'RG del cliente, si está registrado.', source: 'cliente' },
  { key: 'cliente_email', label: 'Correo del cliente', description: 'Correo del cliente, si está registrado.', source: 'cliente' },
  { key: 'cliente_telefono', label: 'Teléfono del cliente', description: 'Teléfono o WhatsApp del cliente.', source: 'cliente' },
  { key: 'cliente_direccion', label: 'Dirección del cliente', description: 'Dirección completa del cliente.', source: 'cliente' },
  { key: 'propietario_nombre', label: 'Nombre del propietario', description: 'Nombre completo del propietario.', source: 'propietario' },
  { key: 'propietario_cpf', label: 'CPF del propietario', description: 'CPF del propietario, si está registrado.', source: 'propietario' },
  { key: 'propietario_cnpj', label: 'CNPJ del propietario', description: 'CNPJ del propietario (persona jurídica), si está registrado.', source: 'propietario' },
  { key: 'propietario_email', label: 'Correo del propietario', description: 'Correo del propietario, si está registrado.', source: 'propietario' },
  { key: 'propietario_telefono', label: 'Teléfono del propietario', description: 'Teléfono o WhatsApp del propietario.', source: 'propietario' },
  { key: 'propietario_direccion', label: 'Dirección del propietario', description: 'Dirección completa del propietario.', source: 'propietario' },
  { key: 'inmueble_codigo', label: 'Código del inmueble', description: 'Código interno del inmueble.', source: 'inmueble' },
  { key: 'inmueble_direccion', label: 'Dirección del inmueble', description: 'Dirección completa del inmueble.', source: 'inmueble' },
  { key: 'inmueble_ciudad', label: 'Ciudad del inmueble', description: 'Ciudad donde está el inmueble.', source: 'inmueble' },
  { key: 'inmueble_barrio', label: 'Barrio del inmueble', description: 'Barrio donde está el inmueble.', source: 'inmueble' },
  { key: 'inmueble_tipo', label: 'Tipo de inmueble', description: 'Tipo (casa, apartamento, terreno, etc.).', source: 'inmueble' },
  { key: 'inmueble_dormitorios', label: 'Dormitorios', description: 'Número de dormitorios del inmueble.', source: 'inmueble' },
  { key: 'inmueble_banos', label: 'Baños', description: 'Número de baños del inmueble.', source: 'inmueble' },
  { key: 'inmueble_area_total', label: 'Área total (m²)', description: 'Área total del inmueble en metros cuadrados.', source: 'inmueble' },
  { key: 'valor_alquiler', label: 'Valor del alquiler', description: 'Precio de alquiler del inmueble (R$).', source: 'inmueble' },
  { key: 'valor_venta', label: 'Valor de venta', description: 'Precio de venta del inmueble (R$).', source: 'inmueble' },
  { key: 'valor_condominio', label: 'Cuota de condominio', description: 'Cuota mensual de condominio (R$), si la hay.', source: 'inmueble' },
  { key: 'corredor_nombre', label: 'Nombre del corredor', description: 'Nombre del corredor responsable, si se indica uno.', source: 'corredor' },
  { key: 'corredor_creci', label: 'CRECI del corredor', description: 'Número de CRECI del corredor, con su estado.', source: 'corredor' },
  { key: 'fecha_hoy', label: 'Fecha de hoy', description: 'Fecha de generación del documento.', source: 'contrato' },
  { key: 'fecha_inicio', label: 'Fecha de inicio', description: 'Fecha de inicio del contrato (la escribe el usuario).', source: 'contrato' },
  { key: 'fecha_fin', label: 'Fecha de fin', description: 'Fecha de fin del contrato (la escribe el usuario o se calcula desde inicio + plazo).', source: 'contrato' },
  { key: 'plazo_meses', label: 'Plazo (meses)', description: 'Duración del contrato en meses (la escribe el usuario).', source: 'contrato' },
  { key: 'dia_vencimiento', label: 'Día de vencimiento', description: 'Día del mes en que vence el pago (lo escribe el usuario).', source: 'contrato' },
];

/** Variables de dinero y de fecha (para formatearlas al rellenar). */
export const MONEY_VARIABLES = new Set(['valor_alquiler', 'valor_venta', 'valor_condominio']);
export const DATE_VARIABLES = new Set(['fecha_hoy', 'fecha_inicio', 'fecha_fin']);
