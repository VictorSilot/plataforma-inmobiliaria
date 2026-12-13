import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { computeAccountBalance } from './money';
import type { Account, AccountWithBalance, FinancialTransaction } from '../types';
import type { AccountFormValues } from '../validation';

/**
 * Serviço de contas de caixa/banco (Etapa 12, §14.1).
 *
 * O saldo atual NÃO se guarda: se calcula como saldo inicial +
 * movimentações 'paid' (ver services/money.ts). As movimentações
 * pendentes não movimentam o saldo. O saldo inicial se considera
 * dinheiro próprio; o dinheiro de terceiros apenas entra por movimentações
 * registrados.
 *
 * Exclusão: não há exclusão física; uma conta se desativa mudando
 * is_active. As movimentações de uma conta desativada se mantêm.
 */

/** Contas da empresa, ordenadas por nome. */
export async function listAccounts(companyId: string): Promise<Account[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('accounts')
    .select('*')
    .eq('company_id', companyId)
    .order('name');
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as Account[];
}

/** Contas ativas da empresa (para os menus suspensos). */
export async function listActiveAccounts(companyId: string): Promise<Account[]> {
  const accounts = await listAccounts(companyId);
  return accounts.filter((account) => account.is_active);
}

/** Contas com seu saldo atual calculado (inicial + movimentações 'paid'). */
export async function listAccountsWithBalances(
  companyId: string,
): Promise<AccountWithBalance[]> {
  const supabase = requireSupabase();
  const accounts = await listAccounts(companyId);
  const { data, error } = await supabase
    .from('financial_transactions')
    .select('account_id, transaction_type, money_type, value, status')
    .eq('company_id', companyId)
    .eq('status', 'paid');
  if (error) throw new Error(errorMessage(error));
  const movements = (data ?? []) as Array<
    Pick<FinancialTransaction, 'account_id' | 'transaction_type' | 'money_type' | 'value' | 'status'>
  >;
  const byAccount = new Map<string, typeof movements>();
  for (const movement of movements) {
    const list = byAccount.get(movement.account_id) ?? [];
    list.push(movement);
    byAccount.set(movement.account_id, list);
  }
  return accounts.map((account) => {
    const balance = computeAccountBalance(account.initial_balance, byAccount.get(account.id) ?? []);
    return {
      ...account,
      current_balance: balance.currentBalance,
      own_balance: balance.ownBalance,
      third_party_balance: balance.thirdPartyBalance,
    };
  });
}

/** Uma conta da empresa, ou null se não existe nesta empresa. */
export async function getAccount(
  companyId: string,
  accountId: string,
): Promise<Account | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('accounts')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', accountId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return (data as Account | null) ?? null;
}

/** Cria uma conta (caixa, banco, carteira ou outra). Ativa por padrão. */
export async function createAccount(
  companyId: string,
  input: AccountFormValues,
): Promise<Account> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('accounts')
    .insert({
      company_id: companyId,
      name: input.name.trim(),
      type: input.type,
      bank_name: input.bank_name?.trim() || null,
      initial_balance: input.initial_balance,
      is_active: true,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Account;
}

/** Ativa ou desativa uma conta (sem exclusão física). */
export async function setAccountActive(
  companyId: string,
  accountId: string,
  isActive: boolean,
): Promise<Account> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('accounts')
    .update({ is_active: isActive })
    .eq('company_id', companyId)
    .eq('id', accountId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Account;
}
