import { formatBRL, formatDate } from '@/lib/utils';
import type {
  ContractBroker,
  ContractCompany,
  ContractData,
  ContractParty,
  ContractProperty,
  TemplateField,
} from '../types';
import { DATE_VARIABLES, MONEY_VARIABLES } from '../types';

/**
 * Variáveis de modelo e preenchimento com dados reais (Etapa 6).
 *
 * A plataforma SÓ substitui marcadores {{chave}} por valores que já
 * existem no sistema ou que o usuário escreveu no gerador. Se
 * um marcador não tiver valor, ele fica sem preencher e é informado como
 * faltante: nunca se inventa um dado, uma cláusula nem um valor.
 */

const VARIABLE_PATTERN = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

/** Variáveis usadas no corpo de um modelo, em ordem de aparição. */
export function extractVariables(body: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const match of body.matchAll(VARIABLE_PATTERN)) {
    const key = match[1];
    if (key && !seen.has(key)) {
      seen.add(key);
      found.push(key);
    }
  }
  return found;
}

export interface FillResult {
  /** Texto com os marcadores substituídos por seus valores. */
  text: string;
  /** Variáveis do corpo sem valor (ficam como {{chave}} no texto). */
  missing: string[];
}

function formatVariableValue(
  key: string,
  value: string | number | null,
  fieldTypes: Map<string, string>,
): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    if (MONEY_VARIABLES.has(key) || fieldTypes.get(key) === 'money') return formatBRL(value);
    return String(value);
  }
  const text = value.trim();
  if (text === '') return null;
  if (DATE_VARIABLES.has(key) || fieldTypes.get(key) === 'date') {
    // As datas são guardadas como YYYY-MM-DD; são exibidas como dd/MM/yyyy.
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? formatDate(`${text}T12:00:00`) : text;
  }
  return text;
}

/**
 * Substitui os marcadores do corpo pelos valores de `data`. Os
 * campos de `fields` (fields_schema do modelo) definem como cada
 * valor é formatado (valor, data). Retorna o texto e a lista de
 * variáveis sem valor.
 */
export function fillTemplate(
  body: string,
  data: ContractData,
  fields: TemplateField[] = [],
): FillResult {
  const fieldTypes = new Map(fields.map((field) => [field.key, field.type]));
  const missing: string[] = [];
  const text = body.replace(VARIABLE_PATTERN, (whole, key: string) => {
    const formatted = formatVariableValue(key, data[key] ?? null, fieldTypes);
    if (formatted === null) {
      if (!missing.includes(key)) missing.push(key);
      return whole;
    }
    return formatted;
  });
  return { text, missing };
}

/** Une as partes de um endereço em uma única linha legível. */
export function formatAddress(parts: {
  street: string | null;
  number: string | null;
  complement: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
}): string | null {
  const street = [parts.street, parts.number].filter(Boolean).join(', ');
  const segments = [
    street || null,
    parts.complement,
    parts.neighborhood,
    parts.city && parts.state ? `${parts.city} - ${parts.state}` : (parts.city ?? parts.state),
    parts.zipCode ? `CEP ${parts.zipCode}` : null,
  ].filter(Boolean);
  return segments.length > 0 ? segments.join(', ') : null;
}

export interface BuildContractDataInput {
  company?: ContractCompany | null;
  client?: ContractParty | null;
  owner?: ContractParty | null;
  property?: ContractProperty | null;
  broker?: ContractBroker | null;
  guarantor?: ContractParty | null;
  /** Data de assinatura (padrão: hoje; o usuário pode escolher outra). */
  signingDate?: string | null;
  /** Valores que o usuário escreve no gerador (datas, prazo, valores). */
  extra?: ContractData;
}

/**
 * Constrói o mapa de dados de um contrato a partir de entidades reais
 * do sistema. `extra` (o que o usuário escreve) tem prioridade sobre
 * o preenchido automaticamente: o usuário pode corrigir um valor preenchido.
 *
 * Nenhum valor financeiro é calculado: os preços vêm do imóvel
 * e o restante o usuário escreve. `fecha_fin` só é derivado de
 * `fecha_inicio` + `plazo_meses` quando o usuário informou ambos os dados (é
 * aritmética de calendário, não uma regra de negócio).
 */
export function buildContractData(input: BuildContractDataInput): ContractData {
  const { company, client, owner, property, broker, guarantor, signingDate, extra } = input;
  const data: ContractData = {
    empresa_nombre: company ? (company.trade_name ?? company.legal_name) : null,
    empresa_email: company?.email ?? null,
    empresa_telefono: company?.phone ?? null,
    cliente_nombre: client?.full_name ?? null,
    inquilino_nombre: client?.full_name ?? null,
    cliente_cpf: client?.cpf ?? null,
    cliente_cnpj: client?.cnpj ?? null,
    cliente_rg: client?.rg ?? null,
    cliente_email: client?.email ?? null,
    cliente_telefono: client?.phone ?? client?.whatsapp ?? null,
    cliente_direccion: client
      ? formatAddress({
          street: client.address_street,
          number: client.address_number,
          complement: client.address_complement,
          neighborhood: client.address_neighborhood,
          city: client.address_city,
          state: client.address_state,
          zipCode: client.address_zip_code,
        })
      : null,
    propietario_nombre: owner?.full_name ?? null,
    propietario_cpf: owner?.cpf ?? null,
    propietario_cnpj: owner?.cnpj ?? null,
    propietario_email: owner?.email ?? null,
    propietario_telefono: owner?.phone ?? owner?.whatsapp ?? null,
    propietario_direccion: owner
      ? formatAddress({
          street: owner.address_street,
          number: owner.address_number,
          complement: owner.address_complement,
          neighborhood: owner.address_neighborhood,
          city: owner.address_city,
          state: owner.address_state,
          zipCode: owner.address_zip_code,
        })
      : null,
    inmueble_codigo: property?.code ?? null,
    inmueble_direccion: property
      ? formatAddress({
          street: property.address_street,
          number: property.address_number,
          complement: property.address_complement,
          neighborhood: property.address_neighborhood,
          city: property.address_city,
          state: property.address_state,
          zipCode: property.address_zip_code,
        })
      : null,
    inmueble_ciudad: property?.address_city ?? null,
    inmueble_barrio: property?.address_neighborhood ?? null,
    inmueble_tipo: property?.type ?? null,
    inmueble_dormitorios: property?.bedrooms ?? null,
    inmueble_banos: property?.bathrooms ?? null,
    inmueble_area_total: property?.total_area_m2 ?? null,
    valor_alquiler: property?.rent_price ?? null,
    valor_venta: property?.sale_price ?? null,
    valor_condominio: property?.condo_fee ?? null,
    corredor_nombre: broker?.full_name ?? null,
    corredor_creci: broker ? `${broker.creci} ${broker.creci_state}` : null,
    fecha_hoy: new Date().toISOString().slice(0, 10),
    fecha_inicio: null,
    fecha_fin: null,
    plazo_meses: null,
    dia_vencimiento: null,
  };

  // Aliases pt-BR (modelos CRECI-MS, Etapa 21): mesmos dados reais.
  const empresaNome = company ? (company.trade_name ?? company.legal_name) : null;
  const empresaEndereco = company
    ? formatAddress({
        street: company.address_street, number: company.address_number,
        complement: company.address_complement, neighborhood: company.address_neighborhood,
        city: company.address_city, state: company.address_state, zipCode: company.address_zip_code,
      })
    : null;
  Object.assign(data, {
    empresa_nome: empresaNome,
    administradora_nome: empresaNome,
    empresa_cnpj: company?.cnpj ?? null,
    empresa_creci: company?.creci_juridico ?? null,
    empresa_endereco: empresaEndereco,
    empresa_email: company?.email ?? null,
    empresa_telefone: company?.phone ?? null,
    cliente_nome: client?.full_name ?? null,
    comprador_nome: client?.full_name ?? null,
    locatario_nome: client?.full_name ?? null,
    contratante_nome: client?.full_name ?? null,
    proponente_nome: client?.full_name ?? null,
    visitante_nome: client?.full_name ?? null,
    cliente_documento: client?.cpf ?? client?.cnpj ?? null,
    locatario_documento: client?.cpf ?? client?.cnpj ?? null,
    proprietario_nome: owner?.full_name ?? null,
    vendedor_nome: owner?.full_name ?? null,
    locador_nome: owner?.full_name ?? null,
    proprietario_documento: owner?.cpf ?? owner?.cnpj ?? null,
    fiador_nome: guarantor?.full_name ?? null,
    fiador_documento: guarantor?.cpf ?? guarantor?.cnpj ?? null,
    parceiro_1_nome: empresaNome,
    parceiro_2_nome: client?.full_name ?? null,
    construtora_nome: owner?.full_name ?? null,
    corretor_nome: broker?.full_name ?? null,
    corretor_creci: broker ? `${broker.creci} ${broker.creci_state}` : null,
    imovel_endereco: data.inmueble_direccion,
    imovel_codigo: property?.commercial_code ?? property?.code ?? null,
    imovel_cidade: property?.address_city ?? null,
    imovel_bairro: property?.address_neighborhood ?? null,
    imovel_tipo: property?.type ?? null,
    imovel_quartos: property?.bedrooms ?? null,
    imovel_banheiros: property?.bathrooms ?? null,
    imovel_suites: property?.suites ?? null,
    imovel_vagas: property?.garages ?? null,
    imovel_area_total: property?.total_area_m2 ?? null,
    imovel_area_construida: property?.built_area_m2 ?? null,
    valor_aluguel: property?.rent_price ?? null,
    valor_venda: property?.sale_price ?? null,
    valor_anunciado: property?.sale_price ?? null,
    valor_aluguel_pretendido: property?.rent_price ?? null,
    cidade: property?.address_city ?? company?.address_city ?? null,
    data_assinatura: signingDate ?? new Date().toISOString().slice(0, 10),
    data_inicio: null,
    prazo_meses: null,
    dia_vencimento: null,
  });

  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      data[key] = value;
    }
  }

  if (!data.data_inicio && data.fecha_inicio) data.data_inicio = data.fecha_inicio;
  if (!data.prazo_meses && data.plazo_meses) data.prazo_meses = data.plazo_meses;
  if (!data.dia_vencimento && data.dia_vencimiento) data.dia_vencimento = data.dia_vencimiento;

  // fecha_fin derivado só se o usuário informou início e prazo.
  if (!data.fecha_fin && typeof data.fecha_inicio === 'string' && typeof data.plazo_meses === 'number') {
    const start = new Date(`${data.fecha_inicio}T12:00:00`);
    if (!Number.isNaN(start.getTime())) {
      const end = new Date(start);
      end.setMonth(end.getMonth() + data.plazo_meses);
      end.setDate(end.getDate() - 1);
      data.fecha_fin = end.toISOString().slice(0, 10);
    }
  }

  return data;
}
