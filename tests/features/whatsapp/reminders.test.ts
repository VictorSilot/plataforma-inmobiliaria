import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  buildReminderCandidates,
  createReminder,
  generateDueReminders,
  listReminders,
  setReminderStatus,
} from '../../../src/features/whatsapp/services/reminders';

/**
 * Testes do motor de lembretes (Etapa 14): os candidatos são
 * construídos somente a partir de dados reais e só são criados lembretes
 * para contatos com consentimento de WhatsApp.
 */

const mock = makeMockSupabase();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: mock.from,
    storage: { from: mock.storageFrom },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

const NOW = new Date('2026-03-05T10:00:00.000Z');

const CONTACTS = [
  {
    id: 'c-tenant',
    full_name: 'João Inquilino de Teste',
    whatsapp: '+55 67 99999-6666',
    consent_lgpd_at: '2026-12-01T10:00:00Z',
    consent_lgpd_source: 'formulário (teste)',
  },
  {
    id: 'c-noconsent',
    full_name: 'Cliente Sem Consentimento',
    whatsapp: '+55 67 99999-4445',
    consent_lgpd_at: null,
    consent_lgpd_source: null,
  },
];

const PROPERTIES = [{ id: 'p1', code: 'APT-9001', title: 'Apartamento de teste no centro' }];

const CONTRACTS = [
  { id: 'rc1', property_id: 'p1', tenant_id: 'c-tenant', end_date: '2026-03-20', monthly_value: 2000, status: 'active' },
  { id: 'rc2', property_id: 'p1', tenant_id: 'c-noconsent', end_date: '2026-03-25', monthly_value: 1500, status: 'active' },
];

const CHARGES = [
  {
    id: 'ch-overdue',
    rental_contract_id: 'rc1',
    reference_month: '2026-03',
    due_date: '2026-03-10',
    expected_value: 2000,
    paid_value: 0,
    status: 'overdue',
  },
  {
    id: 'ch-soon',
    rental_contract_id: 'rc2',
    reference_month: '2026-03',
    due_date: '2026-03-07',
    expected_value: 1500,
    paid_value: 0,
    status: 'pending',
  },
];

const VISITS = [
  {
    id: 'v1',
    property_id: 'p1',
    client_id: 'c-tenant',
    scheduled_at: '2026-03-06T10:00:00.000Z',
    status: 'confirmed',
  },
];

describe('buildReminderCandidates (puro)', () => {
  it('cria candidatos de aluguel vencido, visita e contrato a vencer', () => {
    const candidates = buildReminderCandidates(
      { charges: CHARGES, contracts: CONTRACTS, visits: VISITS, contacts: CONTACTS, properties: PROPERTIES },
      NOW,
    );
    const kinds = candidates.map((c) => c.kind);
    expect(kinds).toContain('rent_due');
    expect(kinds).toContain('visit');
    expect(kinds).toContain('contract_expiring');
    const rent = candidates.find((c) => c.relatedEntityId === 'ch-overdue');
    expect(rent?.title).toContain('João Inquilino de Teste');
    expect(rent?.message).toContain('2026-03');
    const visit = candidates.find((c) => c.relatedEntityId === 'v1');
    // A visita é em 06/03 às 10:00; o lembrete vai 24 h antes.
    expect(visit?.remindAt).toBe('2026-03-05T10:00:00.000Z');
  });

  it('não cria candidatos sem dados (nunca inventa lembretes)', () => {
    const candidates = buildReminderCandidates(
      { charges: [], contracts: [], visits: [], contacts: [], properties: [] },
      NOW,
    );
    expect(candidates).toEqual([]);
  });
});

describe('generateDueReminders (Supabase simulado)', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    mock.results.set('rent_charges', { default: { data: CHARGES, error: null } });
    mock.results.set('rental_contracts', { default: { data: CONTRACTS, error: null } });
    mock.results.set('visits', { default: { data: VISITS, error: null } });
    mock.results.set('contacts', { default: { data: CONTACTS, error: null } });
    mock.results.set('properties', { default: { data: PROPERTIES, error: null } });
    mock.results.set('reminders', { default: { data: [], error: null } });
  });

  it('cria lembretes somente para contatos com consentimento', async () => {
    const result = await generateDueReminders('comp-1', NOW);
    // Candidatos com consentimento: cobrança vencida rc1, visita v1,
    // contrato rc1. Sem consentimento: cobrança ch-soon e contrato rc2.
    expect(result.created).toBe(3);
    expect(result.skippedNoConsent).toBe(2);
    expect(result.skippedDuplicate).toBe(0);
    const inserts = mock.calls.filter((call) => call.table === 'reminders' && call.method === 'insert');
    expect(inserts).toHaveLength(3);
    for (const insert of inserts) {
      const row = (insert.args as unknown[])[0] as Record<string, unknown>;
      expect(row.company_id).toBe('comp-1');
      expect(row.status).toBe('pending');
    }
  });

  it('não duplica um lembrete pendente que já existe para a mesma entidade', async () => {
    mock.results.set('reminders', {
      default: {
        data: [{ related_entity_type: 'rent_charge', related_entity_id: 'ch-overdue' }],
        error: null,
      },
    });
    const result = await generateDueReminders('comp-1', NOW);
    expect(result.created).toBe(2);
    expect(result.skippedDuplicate).toBe(1);
  });
});

describe('listReminders / createReminder / setReminderStatus', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('listReminders ordena por data do lembrete', async () => {
    mock.results.set('reminders', { default: { data: [], error: null } });
    expect(await listReminders('comp-1')).toEqual([]);
    const order = mock.calls.find((call) => call.table === 'reminders' && call.method === 'order');
    expect(order?.args).toEqual(['remind_at', { ascending: true }]);
  });

  it('createReminder exige título e data', async () => {
    await expect(createReminder('comp-1', { title: '  ', remindAt: '2026-03-06T10:00:00Z' })).rejects.toThrow(
      'obrigatório',
    );
    await expect(createReminder('comp-1', { title: 'X', remindAt: '' })).rejects.toThrow('obrigatórias');
  });

  it('setReminderStatus atualiza o estado', async () => {
    mock.results.set('reminders', { default: { data: null, error: null } });
    await setReminderStatus('comp-1', 'r1', 'done');
    const update = mock.calls.find((call) => call.table === 'reminders' && call.method === 'update');
    expect((update?.args as unknown[])[0]).toEqual({ status: 'done' });
  });
});
