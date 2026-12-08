import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addInteraction,
  listInteractions,
  nextContactDate,
} from '../../../src/features/clientes/services/interactions';

const mockFrom = vi.fn();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: (table: string) => mockFrom(table),
    storage: { from: () => ({ upload: vi.fn(), createSignedUrl: vi.fn(), remove: vi.fn() }) },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

interface Chainable {
  insert: (...args: unknown[]) => Chainable;
  select: (...args: unknown[]) => Chainable;
  eq: (...args: unknown[]) => Chainable;
  not: (...args: unknown[]) => Chainable;
  order: (...args: unknown[]) => Chainable;
  single: (...args: unknown[]) => Promise<{ data: unknown; error: unknown }>;
  then: (
    resolve: (value: { data: unknown; error: unknown }) => void,
  ) => Promise<{ data: unknown; error: unknown }>;
}

const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
const results = new Map<string, { data: unknown; error: unknown }>();

function makeBuilder(table: string): Chainable {
  const record = (method: string, args: unknown[]) => {
    calls.push({ table, method, args });
  };
  const builder = {} as Chainable;
  for (const method of ['insert', 'select', 'eq', 'not', 'order'] as const) {
    builder[method] = (...args: unknown[]) => {
      record(method, args);
      return builder;
    };
  }
  builder.single = async (...args: unknown[]) => {
    record('single', args);
    return results.get(`${table}:single`) ?? { data: null, error: null };
  };
  builder.then = (resolve: (value: { data: unknown; error: unknown }) => void) => {
    const result = results.get(table) ?? { data: null, error: null };
    return Promise.resolve(result).then((value) => {
      resolve(value);
      return value;
    });
  };
  return builder;
}

describe('nextContactDate (seguimiento a 30/60/90 días)', () => {
  const from = new Date('2026-12-08T10:00:00.000Z');

  it('30 días después', () => {
    expect(nextContactDate(30, from).toISOString()).toBe('2027-01-07T10:00:00.000Z');
  });

  it('60 días después', () => {
    expect(nextContactDate(60, from).toISOString()).toBe('2027-02-06T10:00:00.000Z');
  });

  it('90 días después', () => {
    expect(nextContactDate(90, from).toISOString()).toBe('2027-03-08T10:00:00.000Z');
  });

  it('no muta la fecha de origen', () => {
    nextContactDate(30, from);
    expect(from.toISOString()).toBe('2026-12-08T10:00:00.000Z');
  });
});

describe('addInteraction (registro de interacción)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockReset();
    mockFrom.mockImplementation((table: string) => makeBuilder(table));
    results.set('contact_interactions:single', {
      data: { id: 'int-1', type: 'call', notes: 'Llamada de prueba' },
      error: null,
    });
    results.set('contact_interactions', { data: [], error: null });
  });

  it('registra la interacción con el usuario y calcula el próximo contacto a 30 días', async () => {
    await addInteraction('comp-1', 'contact-1', 'user-1', {
      type: 'call',
      channel: 'phone',
      subject: 'Primera llamada',
      notes: 'Hablamos de la tasación.',
      occurredAt: '2026-12-08T10:00:00.000Z',
      nextContactInDays: 30,
      nextContactReason: 'Agendar la visita',
    });

    const insert = calls.find(
      (c) => c.table === 'contact_interactions' && c.method === 'insert',
    );
    expect(insert?.args[0]).toMatchObject({
      company_id: 'comp-1',
      contact_id: 'contact-1',
      user_id: 'user-1',
      type: 'call',
      channel: 'phone',
      subject: 'Primera llamada',
      notes: 'Hablamos de la tasación.',
      occurred_at: '2026-12-08T10:00:00.000Z',
      next_contact_at: '2027-01-07T10:00:00.000Z',
      next_contact_reason: 'Agendar la visita',
    });
  });

  it('sin seguimiento, next_contact_at queda en null', async () => {
    await addInteraction('comp-1', 'contact-1', 'user-1', {
      type: 'note',
      notes: 'Nota sin seguimiento.',
      occurredAt: '2026-12-08T10:00:00.000Z',
      nextContactInDays: null,
    });

    const insert = calls.find(
      (c) => c.table === 'contact_interactions' && c.method === 'insert',
    );
    expect(insert?.args[0]).toMatchObject({ next_contact_at: null });
  });

  it('el historial se pide en orden cronológico inverso y solo de la empresa', async () => {
    results.set('contact_interactions', {
      data: [
        { id: 'int-2', occurred_at: '2026-12-08T10:00:00.000Z', notes: 'Segunda' },
        { id: 'int-1', occurred_at: '2026-12-06T10:00:00.000Z', notes: 'Primera' },
      ],
      error: null,
    });
    const history = await listInteractions('comp-1', 'contact-1');
    expect(history.map((item) => item.id)).toEqual(['int-2', 'int-1']);
    const orderCall = calls.find(
      (c) => c.table === 'contact_interactions' && c.method === 'order',
    );
    expect(orderCall?.args).toEqual(['occurred_at', { ascending: false }]);
  });
});
