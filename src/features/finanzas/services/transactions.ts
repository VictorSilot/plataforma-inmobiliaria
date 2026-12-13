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
 * Serviço de movimentações financeiras (Etapa 12, §14.3).
 *
 * As movimentações são REGISTROS MANUAIS de dinheiro já movimentado. A
 * plataforma NUNCA simula nem executa um pagamento ou uma transferência:
 * registrar uma movimentação é anotar que o dinheiro já entrou ou saiu.
 *
 * Uma movimentação 'paid' precisa paid_at (o exige a validação); um
 * movimentação 'pending' é uma conta a receber/pagar e não move o
 * saldo de caixa até que é marcada como paga.
 *
 * Exclusão: não há exclusão física de movimentações; uma movimentação se
 * cancela mudando seu status a 'cancelled'. As movimentações
 * cancelados não movimentam caixa nem entram nos relatórios.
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
  /** Data inicial/final (AAAA-MM-DD) sobre a data de vencimento. */
  startDate?: string;
  endDate?: string;
}

/** Movimentações da empresa, com conta, categoria e contraparte resolvidas. */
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

/** Uma movimentação com seus relações, ou null se não existe nesta empresa. */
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
 * Busca a transação única de uma origem (chave de deduplicação
 * §1.4). Retorna null se a origem ainda não tem transação.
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
 * Registra uma movimentação manual. Se o status é 'paid' e não se
 * informou data de pagamento, usa-se a data de hoje. Uma movimentação
 * manual nunca leva related_entity_type/id: esses campos apenas os
 * coloca a conciliação (services/reconciliation.ts).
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
 * Marca uma movimentação pendente como pago: muda o status a
 * 'paid' e registra a data de pagamento. Apenas se pode pagar um
 * movimentação pendente, vencido ou pago parcialmente; uma movimentação
 * já pago ou cancelado não é paga novamente.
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
  if (!current) throw new Error('Movimentação não encontrada ou não pertence à sua empresa.');
  const transaction = current as FinancialTransaction;
  if (transaction.status === 'paid') {
    throw new Error('A movimentação já está marcada como paga.');
  }
  if (transaction.status === 'cancelled') {
    throw new Error('Uma movimentação cancelada não pode ser marcada como paga.');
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
 * Cancela uma movimentação (sem exclusão física). Uma movimentação
 * cancelado não move caixa nem entra nos relatórios. Apenas se pode
 * cancelar uma movimentação pendente, vencido ou pago parcialmente:
 * um já pago se corrige com uma movimentação de ajuste, não
 * apagando-a (a rastreabilidade financeira o exige).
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
  if (!current) throw new Error('Movimentação não encontrada ou não pertence à sua empresa.');
  const transaction = current as FinancialTransaction;
  if (transaction.status === 'paid') {
    throw new Error(
      'Uma movimentação paga não é cancelada: registre uma movimentação de ajuste com o valor contrário.',
    );
  }
  if (transaction.status === 'cancelled') {
    throw new Error('A movimentação já está cancelada.');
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

/** Dados para os menus suspensos dos formulários de finanças. */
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
