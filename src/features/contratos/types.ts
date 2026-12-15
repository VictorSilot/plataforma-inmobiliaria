/**
 * Tipos do módulo de contratos e documentos (Etapa 6).
 *
 * Espelham as colunas de `contract_templates`, `contracts` e
 * `contract_versions` (migração 006, modelo §6). O idioma do
 * documento (`language`) e a aprovação (`approved_by`/`approved_at`)
 * são ampliações documentadas na migração 006: o plano da
 * Etapa 6 as exige e o modelo não as contempla.
 *
 * REGRA DE OURO DESTE MÓDULO: a plataforma só preenche marcadores
 * {{campo}} com dados reais do sistema. Nunca inventa cláusulas
 * legais, valores nem regras financeiras.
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

/** Um campo editável de um modelo (elemento de `fields_schema`). */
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
  source: string | null;
  catalog_id: string | null;
  review_status: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Dados variáveis de um contrato (coluna `data`, jsonb). */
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
  guarantor_id: string | null;
  signature_provider: string | null;
  signed_uploaded_at: string | null;
  signed_uploaded_by: string | null;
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
 * Resumos mínimos de que o gerador de contratos precisa de outras
 * entidades. O módulo de contratos NÃO importa serviços de clientes,
 * imóveis nem corretores: lê só os campos que usa (ver
 * services/lookups.ts). Assim cada módulo continua autônomo.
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
  suites: number;
  garages: number;
  total_area_m2: number | null;
  built_area_m2: number | null;
  commercial_code: string | null;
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
  cnpj: string | null;
  creci_juridico: string | null;
  email: string | null;
  phone: string | null;
  address_street: string | null;
  address_number: string | null;
  address_complement: string | null;
  address_neighborhood: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip_code: string | null;
}

/** Rótulos em português para a interface. */
export const TEMPLATE_CATEGORY_LABELS: Record<TemplateCategory, string> = {
  sale: 'Venda',
  rent: 'Locação',
  administration: 'Administração',
  capture: 'Captação',
  service: 'Prestação de serviços',
  other: 'Outro',
};

export const TEMPLATE_LANGUAGE_LABELS: Record<TemplateLanguage, string> = {
  es: 'Espanhol',
  pt: 'Português',
};

export const TEMPLATE_STATUS_LABELS: Record<TemplateStatus, string> = {
  active: 'Ativo',
  archived: 'Arquivado',
};

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  draft: 'Rascunho',
  pending_signature: 'Pendente de assinatura',
  active: 'Vigente',
  expired: 'Vencido',
  terminated: 'Rescindido',
  cancelled: 'Cancelado',
};

export const SIGNATURE_STATUS_LABELS: Record<SignatureStatus, string> = {
  pending: 'Pendente',
  signed: 'Assinado',
  declined: 'Recusado',
};

export const TEMPLATE_FIELD_TYPE_LABELS: Record<TemplateFieldType, string> = {
  text: 'Texto',
  number: 'Número',
  date: 'Data',
  money: 'Valor (R$)',
};

/**
 * Variáveis que a plataforma sabe preencher com dados reais do
 * sistema. O modelo pode usar qualquer marcador {{chave}}; se a
 * chave não estiver nesta lista nem em `fields_schema`, o gerador a
 * marca como faltante e NÃO inventa um valor.
 *
 * `inquilino_nombre` é um alias de `cliente_nombre` (mesmo valor): os
 * modelos de locação costumam se referir ao cliente como locatário.
 */
export interface TemplateVariable {
  key: string;
  label: string;
  description: string;
  source: 'empresa' | 'cliente' | 'propietario' | 'inmueble' | 'corredor' | 'contrato';
}

export const TEMPLATE_VARIABLES: TemplateVariable[] = [
  { key: 'empresa_nombre', label: 'Nome da empresa', description: 'Nome fantasia (ou razão social) da empresa.', source: 'empresa' },
  { key: 'empresa_email', label: 'E-mail da empresa', description: 'E-mail de contato da empresa.', source: 'empresa' },
  { key: 'empresa_telefono', label: 'Telefone da empresa', description: 'Telefone de contato da empresa.', source: 'empresa' },
  { key: 'cliente_nombre', label: 'Nome do cliente', description: 'Nome completo do cliente (comprador ou locatário).', source: 'cliente' },
  { key: 'inquilino_nombre', label: 'Nome do locatário', description: 'Alias de cliente_nombre para modelos de locação.', source: 'cliente' },
  { key: 'cliente_cpf', label: 'CPF do cliente', description: 'CPF do cliente, se estiver cadastrado.', source: 'cliente' },
  { key: 'cliente_cnpj', label: 'CNPJ do cliente', description: 'CNPJ do cliente (pessoa jurídica), se estiver cadastrado.', source: 'cliente' },
  { key: 'cliente_rg', label: 'RG do cliente', description: 'RG do cliente, se estiver cadastrado.', source: 'cliente' },
  { key: 'cliente_email', label: 'E-mail do cliente', description: 'E-mail do cliente, se estiver cadastrado.', source: 'cliente' },
  { key: 'cliente_telefono', label: 'Telefone do cliente', description: 'Telefone ou WhatsApp do cliente.', source: 'cliente' },
  { key: 'cliente_direccion', label: 'Endereço do cliente', description: 'Endereço completo do cliente.', source: 'cliente' },
  { key: 'propietario_nombre', label: 'Nome do proprietário', description: 'Nome completo do proprietário.', source: 'propietario' },
  { key: 'propietario_cpf', label: 'CPF do proprietário', description: 'CPF do proprietário, se estiver cadastrado.', source: 'propietario' },
  { key: 'propietario_cnpj', label: 'CNPJ do proprietário', description: 'CNPJ do proprietário (pessoa jurídica), se estiver cadastrado.', source: 'propietario' },
  { key: 'propietario_email', label: 'E-mail do proprietário', description: 'E-mail do proprietário, se estiver cadastrado.', source: 'propietario' },
  { key: 'propietario_telefono', label: 'Telefone do proprietário', description: 'Telefone ou WhatsApp do proprietário.', source: 'propietario' },
  { key: 'propietario_direccion', label: 'Endereço do proprietário', description: 'Endereço completo do proprietário.', source: 'propietario' },
  { key: 'inmueble_codigo', label: 'Código do imóvel', description: 'Código interno do imóvel.', source: 'inmueble' },
  { key: 'inmueble_direccion', label: 'Endereço do imóvel', description: 'Endereço completo do imóvel.', source: 'inmueble' },
  { key: 'inmueble_ciudad', label: 'Cidade do imóvel', description: 'Cidade onde fica o imóvel.', source: 'inmueble' },
  { key: 'inmueble_barrio', label: 'Bairro do imóvel', description: 'Bairro onde fica o imóvel.', source: 'inmueble' },
  { key: 'inmueble_tipo', label: 'Tipo de imóvel', description: 'Tipo (casa, apartamento, terreno etc.).', source: 'inmueble' },
  { key: 'inmueble_dormitorios', label: 'Quartos', description: 'Número de quartos do imóvel.', source: 'inmueble' },
  { key: 'inmueble_banos', label: 'Banheiros', description: 'Número de banheiros do imóvel.', source: 'inmueble' },
  { key: 'inmueble_area_total', label: 'Área total (m²)', description: 'Área total do imóvel em metros quadrados.', source: 'inmueble' },
  { key: 'valor_alquiler', label: 'Valor do aluguel', description: 'Preço de locação do imóvel (R$).', source: 'inmueble' },
  { key: 'valor_venta', label: 'Valor de venda', description: 'Preço de venda do imóvel (R$).', source: 'inmueble' },
  { key: 'valor_condominio', label: 'Taxa de condomínio', description: 'Taxa mensal de condomínio (R$), se houver.', source: 'inmueble' },
  { key: 'corredor_nombre', label: 'Nome do corretor', description: 'Nome do corretor responsável, se um for indicado.', source: 'corredor' },
  { key: 'corredor_creci', label: 'CRECI do corretor', description: 'Número de CRECI do corretor, com seu estado.', source: 'corredor' },
  { key: 'fecha_hoy', label: 'Data de hoje', description: 'Data de geração do documento.', source: 'contrato' },
  { key: 'fecha_inicio', label: 'Data de início', description: 'Data de início do contrato (o usuário a informa).', source: 'contrato' },
  { key: 'fecha_fin', label: 'Data de término', description: 'Data de término do contrato (o usuário a informa ou é calculada a partir do início + prazo).', source: 'contrato' },
  { key: 'plazo_meses', label: 'Prazo (meses)', description: 'Duração do contrato em meses (o usuário a informa).', source: 'contrato' },
  { key: 'dia_vencimiento', label: 'Dia de vencimento', description: 'Dia do mês em que vence o pagamento (o usuário o informa).', source: 'contrato' },
];

/** Variáveis de valor e de data (para formatá-las ao preencher). */
export const MONEY_VARIABLES = new Set(['valor_alquiler', 'valor_venta', 'valor_condominio', 'valor_aluguel', 'valor_venda', 'comissao', 'remuneracao']);
export const DATE_VARIABLES = new Set(['fecha_hoy', 'fecha_inicio', 'fecha_fin', 'data_assinatura', 'data_inicio']);
