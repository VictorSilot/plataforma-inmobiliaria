/**
 * Tipos del módulo de IA (Etapa 14).
 *
 * El asistente tiene DOS modos claramente separados:
 *  - 'local': motor determinista que responde SOLO desde los datos reales
 *    de la empresa (ver services/localAssistant.ts). Funciona hoy, sin
 *    ningún proveedor. La interfaz lo etiqueta siempre como
 *    "Asistente local (sin modelo de lenguaje)".
 *  - 'llm': capa lista pero NO ACTIVA hasta que Victor elija un proveedor
 *    (decisión 6 del plan) y se configure por variables de entorno
 *    (ver llm/provider.ts). Sin configuración, el modo LLM está
 *    desactivado y lo indica con un mensaje claro.
 *
 * El modelo de datos (§19, 55 tablas) NO define una tabla de registro
 * de uso de IA, así que las interacciones se registran en `audit_log`
 * (ver services/audit.ts).
 */

export type AssistantMode = 'local' | 'llm';

/** Resumen mínimo de un cargo de alquiler, ya resuelto a texto. */
export interface RentChargeSummary {
  id: string;
  rentalContractId: string;
  tenantName: string;
  propertyLabel: string;
  referenceMonth: string;
  dueDate: string;
  expectedValue: number;
  paidValue: number;
  status: string;
}

/** Resumen mínimo de un contrato de alquiler próximo a vencer. */
export interface ExpiringContractSummary {
  id: string;
  tenantName: string;
  propertyLabel: string;
  endDate: string;
  monthlyValue: number;
}

/** Resumen mínimo de una visita próxima. */
export interface UpcomingVisitSummary {
  id: string;
  scheduledAt: string;
  propertyLabel: string;
  clientName: string;
  status: string;
}

/** Resumen mínimo de un contacto reciente. */
export interface RecentContactSummary {
  id: string;
  fullName: string;
  status: string;
  createdAt: string;
}

/**
 * Instantánea de los datos de la empresa que el asistente local puede
 * consultar. SOLO contiene datos reales leídos de Supabase bajo RLS;
 * si un dato no está aquí, el asistente dice que no lo tiene.
 */
export interface CompanyDataSnapshot {
  companyId: string;
  generatedAt: string;
  contactsTotal: number;
  recentContacts: RecentContactSummary[];
  activeRentalsCount: number;
  availablePropertiesCount: number;
  overdueCharges: RentChargeSummary[];
  upcomingCharges: RentChargeSummary[];
  expiringContracts: ExpiringContractSummary[];
  upcomingVisits: UpcomingVisitSummary[];
}

/** Intención reconocida por el motor local (catálogo cerrado). */
export type AssistantIntent =
  | 'summary'
  | 'rent_due'
  | 'contracts_expiring'
  | 'visits'
  | 'clients'
  | 'properties'
  | 'unknown';

/** Respuesta del asistente local. */
export interface AssistantAnswer {
  /** Modo que respondió. Siempre 'local' en este motor. */
  mode: 'local';
  intent: AssistantIntent;
  /** Texto de la respuesta, construido solo con datos reales. */
  text: string;
  /** Sugerencia de acción para que una persona la apruebe (nunca una decisión). */
  suggestion: string | null;
  /** Origen de cada dato usado: tablas y filtros, para mostrarlos en la UI. */
  sources: string[];
  answeredAt: string;
}

/** Catálogo de preguntas que el asistente local sabe responder. */
export const LOCAL_ASSISTANT_CAPABILITIES: string[] = [
  'Resumen de la cartera (clientes, alquileres, inmuebles disponibles)',
  'Alquileres por vencer y vencidos (con valores y fechas reales)',
  'Contratos de alquiler que vencen pronto',
  'Próximas visitas agendadas',
  'Clientes recientes y cantidad total de clientes',
  'Inmuebles disponibles',
];

export const LOCAL_ASSISTANT_LABEL = 'Asistente local (sin modelo de lenguaje)';

export const ASSISTANT_UNKNOWN_ANSWER =
  'No tengo ese dato en el sistema. Solo puedo responder sobre los datos de tu empresa que están registrados: resumen de cartera, alquileres por vencer o vencidos, contratos que vencen pronto, próximas visitas, clientes recientes e inmuebles disponibles. Si el dato no está registrado en la plataforma, no puedo inventarlo.';
