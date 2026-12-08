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
 * Variables de plantilla y relleno con datos reales (Etapa 6).
 *
 * La plataforma SOLO sustituye marcadores {{clave}} por valores que ya
 * existen en el sistema o que el usuario escribió en el generador. Si
 * un marcador no tiene valor, se deja sin rellenar y se informa como
 * faltante: nunca se inventa un dato, una cláusula ni un valor.
 */

const VARIABLE_PATTERN = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

/** Variables usadas en el cuerpo de una plantilla, en orden de aparición. */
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
  /** Texto con los marcadores sustituidos por sus valores. */
  text: string;
  /** Variables del cuerpo sin valor (quedan como {{clave}} en el texto). */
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
    // Las fechas se guardan como YYYY-MM-DD; se muestran como dd/MM/yyyy.
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? formatDate(`${text}T12:00:00`) : text;
  }
  return text;
}

/**
 * Sustituye los marcadores del cuerpo por los valores de `data`. Los
 * campos de `fields` (fields_schema de la plantilla) definen cómo se
 * formatea cada valor (dinero, fecha). Devuelve el texto y la lista de
 * variables sin valor.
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

/** Une las partes de una dirección en una sola línea legible. */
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
  /** Valores que el usuario escribe en el generador (fechas, plazo, valores). */
  extra?: ContractData;
}

/**
 * Construye el mapa de datos de un contrato a partir de entidades reales
 * del sistema. `extra` (lo que el usuario escribe) tiene prioridad sobre
 * lo autocompletado: el usuario puede corregir un valor rellenado.
 *
 * No se calcula ningún valor financiero: los precios vienen del inmueble
 * y el resto lo escribe el usuario. `fecha_fin` solo se deriva de
 * `fecha_inicio` + `plazo_meses` cuando el usuario dio ambos datos (es
 * aritmética de calendario, no una regla de negocio).
 */
export function buildContractData(input: BuildContractDataInput): ContractData {
  const { company, client, owner, property, broker, extra } = input;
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

  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      data[key] = value;
    }
  }

  // fecha_fin derivada solo si el usuario dio inicio y plazo.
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
