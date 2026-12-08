import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { computeAccountBalance } from './money';
import type { Account, AccountWithBalance, FinancialTransaction } from '../types';
import type { AccountFormValues } from '../validation';

/**
 * Servicio de cuentas de caja/banco (Etapa 12, §14.1).
 *
 * El saldo actual NO se guarda: se calcula como saldo inicial +
 * movimientos 'paid' (ver services/money.ts). Los movimientos
 * pendientes no mueven el saldo. El saldo inicial se considera
 * dinero propio; el dinero de terceros solo entra por movimientos
 * registrados.
 *
 * Borrado: no hay borrado físico; una cuenta se desactiva cambiando
 * is_active. Los movimientos de una cuenta desactivada se conservan.
 */

/** Cuentas de la empresa, ordenadas por nombre. */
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

/** Cuentas activas de la empresa (para los desplegables). */
export async function listActiveAccounts(companyId: string): Promise<Account[]> {
  const accounts = await listAccounts(companyId);
  return accounts.filter((account) => account.is_active);
}

/** Cuentas con su saldo actual calculado (inicial + movimientos 'paid'). */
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

/** Una cuenta de la empresa, o null si no existe en esta empresa. */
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

/** Crea una cuenta (caja, banco, billetera u otra). Activa por defecto. */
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

/** Activa o desactiva una cuenta (sin borrado físico). */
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
