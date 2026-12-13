/**
 * Tipos de finanças e administração (Etapa 12).
 *
 * Coincidem com as tabelas da migração 012 e com o modelo de
 * dados §14 (accounts, financial_categories, financial_transactions,
 * monthly_results), mais a extensão documentada no cabeçalho de
 * a 012: rent_payments.financial_transaction_id.
 *
 * Regra central (§1.4 do modelo): financial_transactions é a ÚNICA
 * fonte de verdade de caixa. Um recebimento de aluguel NÃO é receita própria:
 * é dinheiro de terceiros (money_type = 'third_party') que se transfere
 * ao proprietário menos a comissão. A comissão de administração é
 * 'income' próprio; o repasse ao proprietário é 'payable' de terceiros.
 * Nunca se cria uma segunda transação para o mesmo pago de origem:
 * a deduplicação é por (related_entity_type, related_entity_id)
 * (ver services/reconciliation.ts e o índice único parcial da 012).
 */

/** Tipos de conta (§2, account_type). */
export type AccountType = 'bank' | 'cash' | 'wallet' | 'other';

/** Tipos de movimentação (§2, transaction_type). */
export type TransactionType = 'receivable' | 'payable' | 'income' | 'expense';

/** Dinheiro próprio ou de terceiros (§2, money_type). */
export type MoneyType = 'own' | 'third_party';

/** Status financeiros (§2, financial_status; criado na 011). */
export type FinancialStatus = 'pending' | 'paid' | 'partially_paid' | 'overdue' | 'cancelled';

/** Tipos de categoria (§2, financial_category_type). */
export type FinancialCategoryType = 'income' | 'expense' | 'transfer';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: 'Banco',
  cash: 'Caixa',
  wallet: 'Carteira',
  other: 'Outra',
};

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  receivable: 'A receber',
  payable: 'A pagar',
  income: 'Receita',
  expense: 'Despesa',
};

export const MONEY_TYPE_LABELS: Record<MoneyType, string> = {
  own: 'Próprio',
  third_party: 'De terceiros',
};

export const FINANCIAL_STATUS_LABELS: Record<FinancialStatus, string> = {
  pending: 'Pendente',
  paid: 'Pago',
  partially_paid: 'Parcialmente pago',
  overdue: 'Vencido',
  cancelled: 'Cancelado',
};

export const FINANCIAL_CATEGORY_TYPE_LABELS: Record<FinancialCategoryType, string> = {
  income: 'Receita',
  expense: 'Despesa',
  transfer: 'Transferência',
};

/**
 * Chaves de deduplicação anti-doble-conteo (§1.4). Cada valor é um
 * related_entity_type; o related_entity_id é o id da origem.
 * Documentadas também no cabeçalho da migração 012 e no
 * índice único parcial idx_financial_transactions_dedup.
 */
export const DEDUP_ENTITY_TYPES = {
  rentPayment: 'rent_payment',
  repairPayment: 'repair_payment',
  ownerSettlement: 'owner_settlement',
  ownerSettlementCommission: 'owner_settlement_commission',
  commission: 'commission',
  rentCharge: 'rent_charge',
} as const;

export type DedupEntityType = (typeof DEDUP_ENTITY_TYPES)[keyof typeof DEDUP_ENTITY_TYPES];

export interface Account {
  id: string;
  company_id: string;
  name: string;
  type: AccountType;
  bank_name: string | null;
  initial_balance: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** Conta com seu saldo atual calculado (inicial + movimentações 'paid'). */
export interface AccountWithBalance extends Account {
  /** Saldo atual: inicial + entradas pagas − saídas pagas. */
  current_balance: number;
  /** Parte do saldo que é dinheiro de terceiros em trânsito. */
  third_party_balance: number;
  /** Parte do saldo que é dinheiro próprio. */
  own_balance: number;
}

export interface FinancialCategory {
  id: string;
  company_id: string;
  name: string;
  type: FinancialCategoryType;
  parent_id: string | null;
  is_system: boolean;
  created_at: string;
  updated_at: string;
}

export interface FinancialTransaction {
  id: string;
  company_id: string;
  account_id: string;
  category_id: string | null;
  transaction_type: TransactionType;
  money_type: MoneyType;
  description: string;
  value: number;
  due_date: string | null;
  paid_at: string | null;
  status: FinancialStatus;
  related_entity_type: string | null;
  related_entity_id: string | null;
  contact_id: string | null;
  currency: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Movimentação com o nome de sua conta e sua categoria resolvidas. */
export interface FinancialTransactionWithRelations extends FinancialTransaction {
  account_name: string;
  category_name: string | null;
  contact_name: string | null;
}

export interface MonthlyResult {
  id: string;
  company_id: string;
  reference_month: string;
  total_income: number;
  total_expense: number;
  total_third_party_in: number;
  total_third_party_out: number;
  net_result: number;
  calculated_at: string;
  created_at: string;
  updated_at: string;
}

/**
 * Fluxo de caixa de um período, calculado apenas a partir de movimentações com
 * status 'paid' e paid_at dentro do período (ver services/money.ts).
 * As pendentes não movimentam o caixa.
 */
export interface CashFlow {
  /** Início e fim do período (datas ISO, inclusive). */
  startDate: string;
  endDate: string;
  /** Receitas próprias pagos. */
  ownIncome: number;
  /** Despesas próprias pagos. */
  ownExpense: number;
  /** Entradas de terceiros pagas (p. ex. recebimentos de aluguel). */
  thirdPartyIn: number;
  /** Saídas para terceiros pagas (p. ex. repasses a proprietários). */
  thirdPartyOut: number;
  /** Resultado próprio = receitas próprias − despesas próprios. */
  netOwn: number;
  /** Líquido de terceiros = entradas − saídas de terceiros. */
  netThirdParty: number;
  /** Líquido total de caixa do período. */
  netTotal: number;
  /** Quantidade de movimentações pagas incluídos. */
  movementCount: number;
}

/** Opções dos menus suspensos dos formulários de finanças. */
export interface FinanceOptions {
  accounts: Array<{ id: string; name: string; type: AccountType; is_active: boolean }>;
  categories: Array<{ id: string; name: string; type: FinancialCategoryType }>;
  contacts: Array<{ id: string; full_name: string }>;
}
