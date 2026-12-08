import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock } from './mockClient';
import { listAccountsWithBalances } from '@/features/finanzas/services/accounts';
import type { Account } from '@/features/finanzas/types';

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';

function account(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acc-banco',
    company_id: COMPANY_ID,
    name: 'Banco — Cuenta corriente',
    type: 'bank',
    bank_name: 'Banco de Prueba',
    initial_balance: 10000,
    is_active: true,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

describe('listAccountsWithBalances', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('un ingreso y un egreso actualizan el saldo de la cuenta (números del seed)', async () => {
    mock.results.set('accounts', {
      default: {
        data: [
          account(),
          account({
            id: 'acc-caja',
            name: 'Caja',
            type: 'cash',
            bank_name: null,
            initial_balance: 500,
          }),
        ],
        error: null,
      },
    });
    mock.results.set('financial_transactions', {
      default: {
        data: [
          { account_id: 'acc-banco', transaction_type: 'receivable', money_type: 'third_party', value: 2046.67, status: 'paid' },
          { account_id: 'acc-banco', transaction_type: 'receivable', money_type: 'third_party', value: 2000, status: 'paid' },
          { account_id: 'acc-banco', transaction_type: 'payable', money_type: 'third_party', value: 1750, status: 'paid' },
          { account_id: 'acc-banco', transaction_type: 'income', money_type: 'own', value: 200, status: 'paid' },
          { account_id: 'acc-banco', transaction_type: 'expense', money_type: 'own', value: 1200, status: 'paid' },
          { account_id: 'acc-caja', transaction_type: 'expense', money_type: 'own', value: 120, status: 'paid' },
          // Pendientes: no mueven el saldo.
          { account_id: 'acc-banco', transaction_type: 'receivable', money_type: 'third_party', value: 1000, status: 'pending' },
          { account_id: 'acc-banco', transaction_type: 'expense', money_type: 'own', value: 350, status: 'pending' },
        ],
        error: null,
      },
    });

    const accounts = await listAccountsWithBalances(COMPANY_ID);
    expect(accounts).toHaveLength(2);

    const banco = accounts.find((a) => a.id === 'acc-banco');
    expect(banco?.current_balance).toBe(11296.67);
    expect(banco?.own_balance).toBe(9000);
    expect(banco?.third_party_balance).toBe(2296.67);

    const caja = accounts.find((a) => a.id === 'acc-caja');
    expect(caja?.current_balance).toBe(380);
    expect(caja?.own_balance).toBe(380);
    expect(caja?.third_party_balance).toBe(0);
  });

  it('una cuenta sin movimientos tiene saldo igual al inicial', async () => {
    mock.results.set('accounts', {
      default: { data: [account({ initial_balance: 2500 })], error: null },
    });
    mock.results.set('financial_transactions', { default: { data: [], error: null } });

    const [only] = await listAccountsWithBalances(COMPANY_ID);
    expect(only.current_balance).toBe(2500);
    expect(only.own_balance).toBe(2500);
    expect(only.third_party_balance).toBe(0);
  });
});
