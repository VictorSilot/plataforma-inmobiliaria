/**
 * Tipos do módulo de IA (Etapa 14).
 *
 * O assistente tem DOIS modos claramente separados:
 *  - 'local': motor determinístico que responde SOMENTE a partir dos dados reais
 *    da empresa (ver services/localAssistant.ts). Funciona hoje, sem
 *    nenhum provedor. A interface o rotula sempre como
 *    "Assistente local (sem modelo de linguagem)".
 *  - 'llm': camada pronta, mas NÃO ATIVA até Victor escolher um provedor
 *    (decisão 6 do plano) e ela ser configurada por variáveis de ambiente
 *    (ver llm/provider.ts). Sem configuração, o modo LLM está
 *    desativado e indica isso com uma mensagem clara.
 *
 * O modelo de dados (§19, 55 tabelas) NÃO define uma tabela de registro
 * de uso de IA, então as interações são registradas em `audit_log`
 * (ver services/audit.ts).
 */

export type AssistantMode = 'local' | 'llm';

/** Resumo mínimo de uma cobrança de aluguel, já resolvida em texto. */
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

/** Resumo mínimo de um contrato de aluguel próximo do vencimento. */
export interface ExpiringContractSummary {
  id: string;
  tenantName: string;
  propertyLabel: string;
  endDate: string;
  monthlyValue: number;
}

/** Resumo mínimo de uma visita próxima. */
export interface UpcomingVisitSummary {
  id: string;
  scheduledAt: string;
  propertyLabel: string;
  clientName: string;
  status: string;
}

/** Resumo mínimo de um contato recente. */
export interface RecentContactSummary {
  id: string;
  fullName: string;
  status: string;
  createdAt: string;
}

/**
 * Instantâneo dos dados da empresa que o assistente local pode
 * consultar. Contém SOMENTE dados reais lidos do Supabase sob RLS;
 * se um dado não estiver aqui, o assistente diz que não o tem.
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

/** Intenção reconhecida pelo motor local (catálogo fechado). */
export type AssistantIntent =
  | 'summary'
  | 'rent_due'
  | 'contracts_expiring'
  | 'visits'
  | 'clients'
  | 'properties'
  | 'unknown';

/** Resposta do assistente local. */
export interface AssistantAnswer {
  /** Modo que respondeu. Sempre 'local' neste motor. */
  mode: 'local';
  intent: AssistantIntent;
  /** Texto da resposta, construído somente com dados reais. */
  text: string;
  /** Sugestão de ação para uma pessoa aprovar (nunca uma decisão). */
  suggestion: string | null;
  /** Origem de cada dado usado: tabelas e filtros, para mostrá-los na UI. */
  sources: string[];
  answeredAt: string;
}

/** Catálogo de perguntas que o assistente local sabe responder. */
export const LOCAL_ASSISTANT_CAPABILITIES: string[] = [
  'Resumo da carteira (clientes, aluguéis, imóveis disponíveis)',
  'Aluguéis a vencer e vencidos (com valores e datas reais)',
  'Contratos de aluguel que vencem em breve',
  'Próximas visitas agendadas',
  'Clientes recentes e quantidade total de clientes',
  'Imóveis disponíveis',
];

export const LOCAL_ASSISTANT_LABEL = 'Assistente local (sem modelo de linguagem)';

export const ASSISTANT_UNKNOWN_ANSWER =
  'Não tenho esse dado no sistema. Só posso responder sobre os dados da sua empresa que estão registrados: resumo da carteira, aluguéis a vencer ou vencidos, contratos que vencem em breve, próximas visitas, clientes recentes e imóveis disponíveis. Se o dado não estiver registrado na plataforma, não posso inventá-lo.';
