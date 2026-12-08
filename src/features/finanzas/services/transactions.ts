import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  FinanceOptions,
  FinancialStatus,
  FinancialTransaction,
  FinancialTransactionWithRelations,
  MoneyType,
  TransactionType,
} from '../types';
import type { FinancialTransactionFormValues } from '../validation';

/**
 * Servicio de movimientos financieros (Etapa 12, §14.3).
 *
 * Los movimientos son REGISTROS MANUALES de dinero ya movido. La
 * plataforma NUNCA simula ni ejecuta un pago o una transferencia:
 * registrar un movimiento es anotar que el dinero ya entró o salió.
 *
 * Un movimiento 'paid' necesita paid_at (lo exige la validación); un
 * movimiento 'pending' es una cuenta por cobrar/pagar y no mueve el
 * saldo de caja hasta que se marca como pagado.
 *
 * Borrado: no hay borrado físico de movimientos; un movimiento se
 * cancela cambiando su status a 'cancelled'. Los movimientos
 * cancelados no mueven caja ni entran en los reportes.
 */

interface AccountRow {
  id: string;
  name: string;
}

interface CategoryRow {
  id: string;
  name: string;
}

interface ContactRow {
  id: string;
  full_name: string;
}

async function enrichTransactions(
  transactions: FinancialTransaction[],
): Promise<FinancialTransactionWithRelations[]> {
  const supabase = requireSupabase();
  const accountIds = [...new Set(transactions.map((t) => t.account_id))];
  const categoryIds = [
    ...new Set(
      transactions.map((t) => t.category_id).filter((id): id is string => id !== null),
    ),
  ];
  const contactIds = [
    ...new Set(
      transactions.map((t) => t.contact_id).filter((id): id is string => id !== null),
    ),
  ];

  const { data: accounts, error: accountsError } = await supabase
    .from('accounts')
    .select('id, name')
    .in('id', accountIds);
  if (accountsError) throw new Error(errorMessage(accountsError));

  let categoryById = new Map<string, CategoryRow>();
  if (categoryIds.length > 0) {
    const { data: categories, error: categoriesError } = await supabase
      .from('financial_categories')
      .select('id, name')
      .in('id', categoryIds);
    if (categoriesError) throw new Error(errorMessage(categoriesError));
    categoryById = new Map(((categories ?? []) as CategoryRow[]).map((c) => [c.id, c]));
  }

  let contactById = new Map<string, ContactRow>();
  if (contactIds.length > 0) {
    const { data: contacts, error: contactsError } = await supabase
      .from('contacts')
      .select('id, full_name')
      .in('id', contactIds);
    if (contactsError) throw new Error(errorMessage(contactsError));
    contactById = new Map(((contacts ?? []) as ContactRow[]).map((c) => [c.id, c]));
  }

  const accountById = new Map(((accounts ?? []) as AccountRow[]).map((a) => [a.id, a]));

  return transactions.map((transaction) => ({
    ...transaction,
    account_name: accountById.get(transaction.account_id)?.name ?? '—',
    category_name: transaction.category_id
      ? (categoryById.get(transaction.category_id)?.name ?? null)
      : null,
    contact_name: transaction.contact_id
      ? (contactById.get(transaction.contact_id)?.full_name ?? null)
      : null,
  }));
}

export interface TransactionFilters {
  accountId?: string;
  categoryId?: string;
  transactionType?: TransactionType;
  moneyType?: MoneyType;
  status?: FinancialStatus;
  /** Fecha inicial/final (AAAA-MM-DD) sobre la fecha de vencimiento. */
  startDate?: string;
  endDate?: string;
}

/** Movimientos de la empresa, con cuenta, categoría y contraparte resueltos. */
export async function listTransactions(
  companyId: string,
  filters: TransactionFilters = {},
): Promise<FinancialTransactionWithRelations[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('financial_transactions')
    .select('*')
    .eq('company_id', companyId)
    .order('paid_at', { ascending: false })
    .order('due_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (filters.accountId) query = query.eq('account_id', filters.accountId);
  if (filters.categoryId) query = query.eq('category_id', filters.categoryId);
  if (filters.transactionType) query = query.eq('transaction_type', filters.transactionType);
  if (filters.moneyType) query = query.eq('money_type', filters.moneyType);
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.startDate) query = query.gte('due_date', filters.startDate);
  if (filters.endDate) query = query.lte('due_date', filters.endDate);

  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return enrichTransactions((data ?? []) as FinancialTransaction[]);
}

/** Un movimiento con sus relaciones, o null si no existe en esta empresa. */
export async function getTransaction(
  companyId: string,
  transactionId: string,
): Promise<FinancialTransactionWithRelations | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('financial_transactions')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', transactionId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  if (!data) return null;
  const [enriched] = await enrichTransactions([data as FinancialTransaction]);
  return enriched;
}

/**
 * Busca la transacción única de un origen (clave de deduplicación
 * §1.4). Devuelve null si el origen aún no tiene transacción.
 */
export async function findTransactionBySource(
  companyId: string,
  relatedEntityType: string,
  relatedEntityId: string,
): Promise<FinancialTransaction | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('financial_transactions')
    .select('*')
    .eq('company_id', companyId)
    .eq('related_entity_type', relatedEntityType)
    .eq('related_entity_id', relatedEntityId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return (data as FinancialTransaction | null) ?? null;
}

/**
 * Registra un movimiento manual. Si el estado es 'paid' y no se
 * informó fecha de pago, se usa la fecha de hoy. Un movimiento
 * manual nunca lleva related_entity_type/id: esos campos solo los
 * pone la conciliación (services/reconciliation.ts).
 */
export async function createTransaction(
  companyId: string,
  input: FinancialTransactionFormValues,
  createdBy: string | null,
): Promise<FinancialTransaction> {
  const supabase = requireSupabase();
  const today = new Date().toISOString().slice(0, 10);
  const paidAt =
    input.status === 'paid'
      ? input.paid_at
        ? `${input.paid_at}T12:00:00Z`
        : `${today}T12:00:00Z`
      : input.paid_at
        ? `${input.paid_at}T12:00:00Z`
        : null;
  const { data, error } = await supabase
    .from('financial_transactions')
    .insert({
      company_id: companyId,
      account_id: input.account_id,
      category_id: input.category_id || null,
      transaction_type: input.transaction_type,
      money_type: input.money_type,
      description: input.description.trim(),
      value: input.value,
      due_date: input.due_date || null,
      paid_at: paidAt,
      status: input.status,
      related_entity_type: null,
      related_entity_id: null,
      contact_id: input.contact_id || null,
      currency: 'BRL',
      created_by: createdBy,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as FinancialTransaction;
}

/**
 * Marca un movimiento pendiente como pagado: cambia el status a
 * 'paid' y registra la fecha de pago. Solo se puede pagar un
 * movimiento pendiente, vencido o pagado parcialmente; un movimiento
 * ya pagado o cancelado no se vuelve a pagar.
 */
export async function markTransactionAsPaid(
  companyId: string,
  transactionId: string,
  paidDate: string,
): Promise<FinancialTransaction> {
  const supabase = requireSupabase();
  const { data: current, error: readError } = await supabase
    .from('financial_transactions')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', transactionId)
    .maybeSingle();
  if (readError) throw new Error(errorMessage(readError));
  if (!current) throw new Error('Movimiento no encontrado o no pertenece a tu empresa.');
  const transaction = current as FinancialTransaction;
  if (transaction.status === 'paid') {
    throw new Error('El movimiento ya está marcado como pagado.');
  }
  if (transaction.status === 'cancelled') {
    throw new Error('Un movimiento cancelado no se puede marcar como pagado.');
  }

  const { data, error } = await supabase
    .from('financial_transactions')
    .update({ status: 'paid', paid_at: `${paidDate}T12:00:00Z` })
    .eq('company_id', companyId)
    .eq('id', transactionId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as FinancialTransaction;
}

/**
 * Cancela un movimiento (sin borrado físico). Un movimiento
 * cancelado no mueve caja ni entra en los reportes. Solo se puede
 * cancelar un movimiento pendiente, vencido o pagado parcialmente:
 * uno ya pagado se corrige con un movimiento de ajuste, no
 * borrándolo (la trazabilidad financiera lo exige).
 */
export async function cancelTransaction(
  companyId: string,
  transactionId: string,
): Promise<FinancialTransaction> {
  const supabase = requireSupabase();
  const { data: current, error: readError } = await supabase
    .from('financial_transactions')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', transactionId)
    .maybeSingle();
  if (readError) throw new Error(errorMessage(readError));
  if (!current) throw new Error('Movimiento no encontrado o no pertenece a tu empresa.');
  const transaction = current as FinancialTransaction;
  if (transaction.status === 'paid') {
    throw new Error(
      'Un movimiento pagado no se cancela: registra un movimiento de ajuste con el valor contrario.',
    );
  }
  if (transaction.status === 'cancelled') {
    throw new Error('El movimiento ya está cancelado.');
  }

  const { data, error } = await supabase
    .from('financial_transactions')
    .update({ status: 'cancelled' })
    .eq('company_id', companyId)
    .eq('id', transactionId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as FinancialTransaction;
}

/** Datos para los desplegables de los formularios de finanzas. */
export async function listFinanceOptions(companyId: string): Promise<FinanceOptions> {
  const supabase = requireSupabase();
  const { data: accounts, error: accountsError } = await supabase
    .from('accounts')
    .select('id, name, type, is_active')
    .eq('company_id', companyId)
    .order('name');
  if (accountsError) throw new Error(errorMessage(accountsError));

  const { data: categories, error: categoriesError } = await supabase
    .from('financial_categories')
    .select('id, name, type')
    .eq('company_id', companyId)
    .order('type')
    .order('name');
  if (categoriesError) throw new Error(errorMessage(categoriesError));

  const { data: contacts, error: contactsError } = await supabase
    .from('contacts')
    .select('id, full_name')
    .eq('company_id', companyId)
    .order('full_name');
  if (contactsError) throw new Error(errorMessage(contactsError));

  return {
    accounts: (accounts ?? []) as FinanceOptions['accounts'],
    categories: (categories ?? []) as FinanceOptions['categories'],
    contacts: (contacts ?? []) as FinanceOptions['contacts'],
  };
}
