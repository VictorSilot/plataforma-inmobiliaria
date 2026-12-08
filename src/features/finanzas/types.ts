/**
 * Tipos de finanzas y administración (Etapa 12).
 *
 * Coinciden con las tablas de la migración 012 y con el modelo de
 * datos §14 (accounts, financial_categories, financial_transactions,
 * monthly_results), más la extensión documentada en el encabezado de
 * la 012: rent_payments.financial_transaction_id.
 *
 * Regla central (§1.4 del modelo): financial_transactions es la ÚNICA
 * fuente de verdad de caja. Un cobro de alquiler NO es ingreso propio:
 * es dinero de terceros (money_type = 'third_party') que se transfiere
 * al propietario menos la comisión. La comisión de administración es
 * 'income' propio; el repasse al propietario es 'payable' de terceros.
 * Nunca se crea una segunda transacción para el mismo pago de origen:
 * la deduplicación es por (related_entity_type, related_entity_id)
 * (ver services/reconciliation.ts y el índice único parcial de la 012).
 */

/** Tipos de cuenta (§2, account_type). */
export type AccountType = 'bank' | 'cash' | 'wallet' | 'other';

/** Tipos de movimiento (§2, transaction_type). */
export type TransactionType = 'receivable' | 'payable' | 'income' | 'expense';

/** Dinero propio o de terceros (§2, money_type). */
export type MoneyType = 'own' | 'third_party';

/** Estados financieros (§2, financial_status; creado en la 011). */
export type FinancialStatus = 'pending' | 'paid' | 'partially_paid' | 'overdue' | 'cancelled';

/** Tipos de categoría (§2, financial_category_type). */
export type FinancialCategoryType = 'income' | 'expense' | 'transfer';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: 'Banco',
  cash: 'Caja',
  wallet: 'Billetera',
  other: 'Otra',
};

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  receivable: 'Por cobrar',
  payable: 'Por pagar',
  income: 'Ingreso',
  expense: 'Egreso',
};

export const MONEY_TYPE_LABELS: Record<MoneyType, string> = {
  own: 'Propio',
  third_party: 'De terceros',
};

export const FINANCIAL_STATUS_LABELS: Record<FinancialStatus, string> = {
  pending: 'Pendiente',
  paid: 'Pagado',
  partially_paid: 'Pagado parcialmente',
  overdue: 'Vencido',
  cancelled: 'Cancelado',
};

export const FINANCIAL_CATEGORY_TYPE_LABELS: Record<FinancialCategoryType, string> = {
  income: 'Ingreso',
  expense: 'Egreso',
  transfer: 'Transferencia',
};

/**
 * Claves de deduplicación anti-doble-conteo (§1.4). Cada valor es un
 * related_entity_type; el related_entity_id es el id del origen.
 * Documentadas también en el encabezado de la migración 012 y en el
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

/** Cuenta con su saldo actual calculado (inicial + movimientos 'paid'). */
export interface AccountWithBalance extends Account {
  /** Saldo actual: inicial + entradas pagadas − salidas pagadas. */
  current_balance: number;
  /** Parte del saldo que es dinero de terceros en tránsito. */
  third_party_balance: number;
  /** Parte del saldo que es dinero propio. */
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

/** Movimiento con el nombre de su cuenta y su categoría resueltos. */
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
 * Flujo de caja de un período, calculado solo desde movimientos con
 * status 'paid' y paid_at dentro del período (ver services/money.ts).
 * Los pendientes no mueven caja.
 */
export interface CashFlow {
  /** Inicio y fin del período (fechas ISO, inclusive). */
  startDate: string;
  endDate: string;
  /** Ingresos propios pagados. */
  ownIncome: number;
  /** Egresos propios pagados. */
  ownExpense: number;
  /** Entradas de terceros pagadas (p. ej. cobros de alquiler). */
  thirdPartyIn: number;
  /** Salidas a terceros pagadas (p. ej. repasses a propietarios). */
  thirdPartyOut: number;
  /** Resultado propio = ingresos propios − egresos propios. */
  netOwn: number;
  /** Neto de terceros = entradas − salidas de terceros. */
  netThirdParty: number;
  /** Neto total de caja del período. */
  netTotal: number;
  /** Cantidad de movimientos pagados incluidos. */
  movementCount: number;
}

/** Opciones de los desplegables de los formularios de finanzas. */
export interface FinanceOptions {
  accounts: Array<{ id: string; name: string; type: AccountType; is_active: boolean }>;
  categories: Array<{ id: string; name: string; type: FinancialCategoryType }>;
  contacts: Array<{ id: string; full_name: string }>;
}
