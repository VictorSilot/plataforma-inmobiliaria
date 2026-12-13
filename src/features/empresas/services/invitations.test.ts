import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createCompanyInvite,
  inviteErrorMessage,
  inviteStatus,
  listCompanyInvites,
  redeemCompanyInvite,
  revokeCompanyInvite,
} from './invitations';
import type { CompanyInvite } from '@/types/database';

const mockRpc = vi.fn();
const mockFrom = vi.fn();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: (table: string) => mockFrom(table),
    rpc: (...args: unknown[]) => mockRpc(...args),
    auth: { signInWithOtp: vi.fn() },
  }),
}));

interface Chainable {
  select: (...args: unknown[]) => Chainable;
  update: (...args: unknown[]) => Chainable;
  eq: (...args: unknown[]) => Chainable;
  is: (...args: unknown[]) => Chainable;
  order: (...args: unknown[]) => Chainable;
  then: (
    resolve: (value: { data: unknown; error: unknown }) => void,
  ) => Promise<{ data: unknown; error: unknown }>;
}

const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
let tableResult: { data: unknown; error: unknown } = { data: null, error: null };

function makeBuilder(table: string): Chainable {
  const record = (method: string, args: unknown[]) => {
    calls.push({ table, method, args });
  };
  const builder = {} as Chainable;
  for (const method of ['select', 'update', 'eq', 'is', 'order'] as const) {
    builder[method] = (...args: unknown[]) => {
      record(method, args);
      return builder;
    };
  }
  builder.then = (resolve) => Promise.resolve(tableResult).then((value) => {
    resolve(value);
    return value;
  });
  return builder;
}

const BASE_INVITE: CompanyInvite = {
  id: 'inv-1',
  company_id: 'comp-1',
  code_hash: 'hash',
  role_name: 'corredor',
  email: null,
  created_by: 'admin-1',
  expires_at: '2999-01-01T00:00:00.000Z',
  used_at: null,
  used_by: null,
  revoked_at: null,
  created_at: '2026-12-13T00:00:00.000Z',
};

describe('convites únicos (migração 017)', () => {
  beforeEach(() => {
    calls.length = 0;
    tableResult = { data: null, error: null };
    mockRpc.mockReset();
    mockFrom.mockReset();
    mockFrom.mockImplementation((table: string) => makeBuilder(table));
  });

  it('createCompanyInvite chama a função SQL e devolve o código', async () => {
    mockRpc.mockResolvedValue({ data: 'ABCD-EFGH-JKLM', error: null });
    const code = await createCompanyInvite({ roleName: 'corredor', email: ' ana@example.com ' });
    expect(code).toBe('ABCD-EFGH-JKLM');
    expect(mockRpc).toHaveBeenCalledWith('create_company_invite', {
      p_role_name: 'corredor',
      p_email: 'ana@example.com',
      p_expires_days: 7,
    });
  });

  it('createCompanyInvite sem e-mail envia null', async () => {
    mockRpc.mockResolvedValue({ data: 'ABCD-EFGH-JKLM', error: null });
    await createCompanyInvite({ roleName: 'perito', expiresDays: 3 });
    expect(mockRpc).toHaveBeenCalledWith('create_company_invite', {
      p_role_name: 'perito',
      p_email: null,
      p_expires_days: 3,
    });
  });

  it('createCompanyInvite traduz o erro de não administrador', async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: 'invite_not_admin: solo un administrador' },
    });
    await expect(createCompanyInvite({ roleName: 'corredor' })).rejects.toThrow(
      'Só um administrador da empresa pode gerar convites.',
    );
  });

  it('redeemCompanyInvite chama a função SQL com o código sem espaços', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await redeemCompanyInvite('  ABCD-EFGH-JKLM  ');
    expect(mockRpc).toHaveBeenCalledWith('redeem_company_invite', {
      p_code: 'ABCD-EFGH-JKLM',
    });
  });

  it.each([
    ['invite_invalid: código', 'Código de convite inválido'],
    ['invite_used: ya fue', 'já foi utilizado'],
    ['invite_revoked: fue', 'foi revogado'],
    ['invite_expired: venció', 'venceu'],
    ['invite_email_mismatch: otro', 'outro e-mail'],
    ['invite_already_member: ya', 'já pertence a uma empresa'],
  ])('redeemCompanyInvite traduz %s', async (sqlMessage, expected) => {
    mockRpc.mockResolvedValue({ data: null, error: { message: sqlMessage } });
    await expect(redeemCompanyInvite('XXXX-XXXX-XXXX')).rejects.toThrow(expected);
  });

  it('listCompanyInvites lê os convites da empresa, recentes primeiro', async () => {
    tableResult = { data: [BASE_INVITE], error: null };
    const invites = await listCompanyInvites('comp-1');
    expect(invites).toEqual([BASE_INVITE]);
    expect(calls).toContainEqual({ table: 'company_invites', method: 'eq', args: ['company_id', 'comp-1'] });
    expect(calls).toContainEqual({
      table: 'company_invites',
      method: 'order',
      args: ['created_at', { ascending: false }],
    });
  });

  it('revokeCompanyInvite marca revoked_at só em convite pendente', async () => {
    tableResult = { data: null, error: null };
    await revokeCompanyInvite('inv-1');
    const update = calls.find((c) => c.method === 'update');
    expect(update?.table).toBe('company_invites');
    expect((update?.args[0] as { revoked_at: string }).revoked_at).toBeTruthy();
    expect(calls).toContainEqual({ table: 'company_invites', method: 'eq', args: ['id', 'inv-1'] });
    expect(calls).toContainEqual({ table: 'company_invites', method: 'is', args: ['used_at', null] });
    expect(calls).toContainEqual({
      table: 'company_invites',
      method: 'is',
      args: ['revoked_at', null],
    });
  });

  it('inviteStatus distingue pendente, usado, revogado e vencido', () => {
    const now = new Date('2026-12-13T12:00:00.000Z');
    expect(inviteStatus(BASE_INVITE, now)).toBe('pending');
    expect(inviteStatus({ ...BASE_INVITE, used_at: '2026-12-13T00:00:00.000Z' }, now)).toBe('used');
    expect(
      inviteStatus({ ...BASE_INVITE, revoked_at: '2026-12-13T00:00:00.000Z' }, now),
    ).toBe('revoked');
    expect(
      inviteStatus({ ...BASE_INVITE, expires_at: '2026-12-12T00:00:00.000Z' }, now),
    ).toBe('expired');
  });

  it('inviteErrorMessage mantém mensagens desconhecidas', () => {
    expect(inviteErrorMessage(new Error('falha qualquer'))).toBe('falha qualquer');
  });
});
