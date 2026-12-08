import { vi } from 'vitest';

/**
 * Cliente de Supabase EN MEMORIA para las pruebas de punta a punta
 * (Etapa 15, tests/e2e/).
 *
 * No es un mock por tabla con resultados fijos: es una mini-base de
 * datos en memoria (un array por tabla) con el constructor de
 * consultas encadenables de PostgREST (insert/select/update/delete/
 * eq/neq/in/gte/lte/order/ilike/or/single/maybeSingle). Los servicios
 * reales de las etapas 3–12 leen y escriben aquí, así que cada paso
 * de un flujo ve los datos que creó el paso anterior — eso es justo
 * lo que comprueban las pruebas e2e.
 *
 * NO sustituye a la base real: no hay RLS, ni triggers, ni FK, ni
 * tipos de Postgres. La base real se verifica con
 * scripts/verify-migrations.mjs y scripts/rls-review.mjs.
 */

export type Row = Record<string, unknown>;
export type Store = Map<string, Row[]>;

/**
 * Valores por defecto de columna que en Postgres pone la base de
 * datos y que los servicios dan por sentados (los INSERT no los
 * envían). Sin ellos, la aritmética de los servicios daría NaN en la
 * base en memoria. Solo se listan las columnas que algún servicio
 * lee sin haberlas escrito antes; el resto de columnas ausentes
 * quedan como `undefined`, igual que una fila sin ese dato.
 */
const TABLE_DEFAULTS: Record<string, Row> = {
  rent_charges: {
    paid_value: 0,
    fine_value: 0,
    interest_value: 0,
    days_late: 0,
  },
};

export interface QueryResult {
  data: unknown;
  error: { message: string } | null;
}

type Filter = (row: Row) => boolean;

function ilikeMatch(value: unknown, pattern: string): boolean {
  if (typeof value !== 'string') return false;
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^${escaped.replace(/%/g, '.*').replace(/_/g, '.')}$`, 'i');
  return regex.test(value);
}

function parseOrCondition(condition: string): Filter {
  const parts = condition.split(',');
  const filters = parts.map((part) => {
    const match = part.match(/^([^.]+)\.(ilike|eq|neq)\.(.*)$/);
    if (!match) return () => false;
    const [, column, op, rawValue] = match;
    if (op === 'ilike') return (row: Row) => ilikeMatch(row[column], rawValue);
    if (op === 'eq') return (row: Row) => String(row[column] ?? '') === rawValue;
    return (row: Row) => String(row[column] ?? '') !== rawValue;
  });
  return (row: Row) => filters.some((filter) => filter(row));
}

export class FakeQueryBuilder {
  private operation: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private insertRows: Row[] = [];
  private updatePatch: Row = {};
  private selectColumns = '*';
  private filters: Filter[] = [];
  private orderBy: Array<{ column: string; ascending: boolean }> = [];
  private limitCount: number | null = null;
  private rangeFrom: number | null = null;
  private rangeTo: number | null = null;

  constructor(
    private readonly store: Store,
    private readonly table: string,
  ) {}

  private rows(): Row[] {
    if (!this.store.has(this.table)) this.store.set(this.table, []);
    return this.store.get(this.table) as Row[];
  }

  private applyFilters(rows: Row[]): Row[] {
    let result = rows.filter((row) => this.filters.every((filter) => filter(row)));
    for (const { column, ascending } of this.orderBy) {
      result = [...result].sort((a, b) => {
        const av = a[column];
        const bv = b[column];
        if (av === bv) return 0;
        if (av === undefined || av === null) return 1;
        if (bv === undefined || bv === null) return -1;
        const cmp = String(av) < String(bv) ? -1 : 1;
        return ascending ? cmp : -cmp;
      });
    }
    if (this.rangeFrom !== null && this.rangeTo !== null) {
      result = result.slice(this.rangeFrom, this.rangeTo + 1);
    } else if (this.limitCount !== null) {
      result = result.slice(0, this.limitCount);
    }
    return result;
  }

  /** Resuelve relaciones incrustadas del select (hoy: contact_profiles de un contacto). */
  private attachEmbeds(rows: Row[]): Row[] {
    if (!this.selectColumns.includes('contact_profiles')) return rows;
    const profiles = this.store.get('contact_profiles') ?? [];
    return rows.map((row) => ({
      ...row,
      contact_profiles: profiles.filter((profile) => profile.contact_id === row.id),
    }));
  }

  private execute(): QueryResult {
    if (this.operation === 'insert') {
      const now = new Date().toISOString();
      const defaults = TABLE_DEFAULTS[this.table] ?? {};
      const inserted = this.insertRows.map((input) => {
        const row: Row = {
          ...defaults,
          ...input,
          id: (input.id as string | undefined) ?? crypto.randomUUID(),
          created_at: (input.created_at as string | undefined) ?? now,
          updated_at: (input.updated_at as string | undefined) ?? now,
        };
        this.rows().push(row);
        return row;
      });
      return { data: this.attachEmbeds(inserted), error: null };
    }
    if (this.operation === 'update') {
      const targets = this.rows().filter((row) => this.filters.every((filter) => filter(row)));
      for (const row of targets) {
        Object.assign(row, this.updatePatch, { updated_at: new Date().toISOString() });
      }
      return { data: this.attachEmbeds(targets), error: null };
    }
    if (this.operation === 'delete') {
      const kept = this.rows().filter((row) => !this.filters.every((filter) => filter(row)));
      const deleted = this.rows().filter((row) => this.filters.every((filter) => filter(row)));
      this.store.set(this.table, kept);
      return { data: deleted, error: null };
    }
    const result = this.applyFilters(this.rows());
    return { data: this.attachEmbeds(result), error: null };
  }

  insert(rows: Row | Row[]): this {
    this.operation = 'insert';
    this.insertRows = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  update(patch: Row): this {
    this.operation = 'update';
    this.updatePatch = patch;
    return this;
  }

  delete(): this {
    this.operation = 'delete';
    return this;
  }

  select(columns = '*'): this {
    this.selectColumns = columns;
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  neq(column: string, value: unknown): this {
    this.filters.push((row) => row[column] !== value);
    return this;
  }

  in(column: string, values: unknown[]): this {
    this.filters.push((row) => values.includes(row[column]));
    return this;
  }

  gte(column: string, value: unknown): this {
    this.filters.push((row) => {
      const current = row[column];
      return current !== null && current !== undefined && String(current) >= String(value);
    });
    return this;
  }

  lte(column: string, value: unknown): this {
    this.filters.push((row) => {
      const current = row[column];
      return current !== null && current !== undefined && String(current) <= String(value);
    });
    return this;
  }

  gt(column: string, value: unknown): this {
    this.filters.push((row) => {
      const current = row[column];
      return current !== null && current !== undefined && String(current) > String(value);
    });
    return this;
  }

  lt(column: string, value: unknown): this {
    this.filters.push((row) => {
      const current = row[column];
      return current !== null && current !== undefined && String(current) < String(value);
    });
    return this;
  }

  ilike(column: string, pattern: string): this {
    this.filters.push((row) => ilikeMatch(row[column], pattern));
    return this;
  }

  or(condition: string): this {
    this.filters.push(parseOrCondition(condition));
    return this;
  }

  not(column: string, op: string, value: unknown): this {
    if (op === 'is') {
      this.filters.push((row) => row[column] !== value);
    } else {
      this.filters.push((row) => row[column] !== value);
    }
    return this;
  }

  order(column: string, options?: { ascending?: boolean }): this {
    this.orderBy.push({ column, ascending: options?.ascending ?? true });
    return this;
  }

  limit(count: number): this {
    this.limitCount = count;
    return this;
  }

  range(from: number, to: number): this {
    this.rangeFrom = from;
    this.rangeTo = to;
    return this;
  }

  async single(): Promise<QueryResult> {
    const { data, error } = this.execute();
    if (error) return { data: null, error };
    const rows = data as Row[];
    if (rows.length === 0) {
      return { data: null, error: { message: 'No se encontró ninguna fila (PGRST116).' } };
    }
    if (rows.length > 1) {
      return { data: null, error: { message: 'Se encontró más de una fila (PGRST112).' } };
    }
    return { data: rows[0], error: null };
  }

  async maybeSingle(): Promise<QueryResult> {
    const { data, error } = this.execute();
    if (error) return { data: null, error };
    const rows = data as Row[];
    if (rows.length === 0) return { data: null, error: null };
    if (rows.length > 1) {
      return { data: null, error: { message: 'Se encontró más de una fila (PGRST112).' } };
    }
    return { data: rows[0], error: null };
  }

  // Como el cliente real de Supabase, el constructor es "thenable":
  // `await builder` resuelve con { data, error }.
  then(resolve: (value: QueryResult) => void): Promise<QueryResult> {
    const result = this.execute();
    return Promise.resolve(result).then((value) => {
      resolve(value);
      return value;
    });
  }
}

export interface FakeSupabaseClient {
  from: (table: string) => FakeQueryBuilder;
  storage: {
    from: () => {
      upload: ReturnType<typeof vi.fn>;
      createSignedUrl: ReturnType<typeof vi.fn>;
      remove: ReturnType<typeof vi.fn>;
    };
  };
}

/** Crea un cliente falso con su propia base en memoria (aislado por prueba). */
export function createFakeSupabase(): { client: FakeSupabaseClient; store: Store } {
  const store: Store = new Map();
  const client: FakeSupabaseClient = {
    from: (table: string) => new FakeQueryBuilder(store, table),
    storage: {
      from: () => ({
        upload: vi.fn(async () => ({ data: { path: 'pendiente/archivo' }, error: null })),
        createSignedUrl: vi.fn(async () => ({
          data: { signedUrl: 'https://ejemplo.invalid/foto' },
          error: null,
        })),
        remove: vi.fn(async () => ({ data: null, error: null })),
      }),
    },
  };
  return { client, store };
}

/**
 * Devuelve la función `from` que los tests pasan al mock de
 * `@/lib/supabase`. Cada llamada crea un constructor nuevo sobre la
 * misma base en memoria, como hace el cliente real.
 *
 * Uso en cada archivo de prueba e2e (el vi.mock va en la parte
 * superior del archivo, como en tests/features/...):
 *
 *   const store: Store = new Map();
 *   const mockFrom = vi.fn((table: string) => new FakeQueryBuilder(store, table));
 *   vi.mock('@/lib/supabase', () => ({
 *     requireSupabase: () => ({ from: (t: string) => mockFrom(t), storage: {...} }),
 *     isSupabaseConfigured: true,
 *     supabase: null,
 *   }));
 */
export function makeMockFrom(store: Store): (table: string) => FakeQueryBuilder {
  return (table: string) => new FakeQueryBuilder(store, table);
}
