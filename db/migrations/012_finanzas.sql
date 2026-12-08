-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 012: finanzas y administración
-- Etapa 12: Finanzas y administración.
--
-- Crea, exactamente según docs/modelo-de-datos.md:
--   §14.1 public.accounts               (cuentas de caja/banco)
--   §14.2 public.financial_categories   (categorías de ingresos/egresos)
--   §14.3 public.financial_transactions (fuente de verdad de caja)
--   §14.4 public.monthly_results       (resumen mensual derivado)
--
-- Enums del modelo §2 usados aquí: account_type, transaction_type,
-- money_type, financial_category_type y financial_status. Este último
-- YA existe: lo creó la migración 011 (lo exige
-- judicial_cases.fees_status). Aquí se REUTILIZA con el mismo patrón
-- DO $$ ... EXCEPTION WHEN duplicate_object de la 011: solo se crea
-- si no existe; nunca se recrea.
--
-- Regla anti-doble-conteo (§1.4 del modelo): financial_transactions es
-- la ÚNICA fuente de verdad de caja. Un cobro de alquiler no es
-- ingreso propio: es dinero de terceros (money_type = 'third_party')
-- que se transfiere al propietario menos la comisión. La comisión de
-- administración es 'income' propio; el repasse al propietario es
-- 'payable' de terceros. Nunca se crea una segunda transacción para
-- el mismo pago de origen: la deduplicación se hace por
-- (related_entity_type, related_entity_id) — ver el índice único
-- parcial idx_financial_transactions_dedup y
-- src/features/finanzas/services/reconciliation.ts. Las claves de
-- deduplicación usadas por la aplicación son:
--   'rent_payment'                 -> un cobro de alquiler (rent_payments.id)
--   'repair_payment'               -> un pago de reparación (repair_payments.id)
--   'owner_settlement'             -> el repasse de una liquidación (owner_settlements.id)
--   'owner_settlement_commission'  -> la comisión propia de una liquidación
--   'commission'                   -> el pago de una comisión de corredor (commissions.id)
--   'rent_charge'                  -> un saldo pendiente de alquiler (rent_charges.id)
--     (solo para cuentas por cobrar pendientes, nunca para dinero cobrado)
--
-- Claves foráneas diferidas (mismo patrón con guarda anti-huérfanos
-- que la migración 005): las tablas de origen ya existen (007 y 009)
-- con sus columnas financial_transaction_id sin FK. Se añaden aquí:
--   owner_settlements.financial_transaction_id -> financial_transactions(id)
--   commissions.financial_transaction_id       -> financial_transactions(id)
--   repair_payments.financial_transaction_id   -> financial_transactions(id)
--   rent_payments.financial_transaction_id     -> financial_transactions(id)
-- La última necesita una columna que el modelo §8.3 y la migración
-- 007 no definieron. Extensión documentada (mismo precedente que las
-- Etapas 6, 8, 9 y 11): se añade la columna
-- rent_payments.financial_transaction_id (uuid, nullable) con
-- ADD COLUMN IF NOT EXISTS, porque la ficha de la Etapa 12 exige
-- conciliar los cobros de alquiler con finanzas sin duplicar dinero
-- y el enlace desde el cobro hacia su transacción única es el
-- mecanismo que lo garantiza (igual que repair_payments, que sí lo
-- tenía en §10.4). Sin esta columna, el cobro solo podría
-- referenciarse desde la transacción (related_entity_type/id), sin
-- FK inversa. La columna queda en NULL hasta que finanzas vincula
-- el cobro (ver services/reconciliation.ts).
--
-- Saldos de cuenta: accounts.initial_balance es el saldo inicial; el
-- saldo actual se CALCULA (no se guarda): inicial + movimientos con
-- status 'paid' (entradas suman, salidas restan). Los movimientos
-- 'pending' y 'partially_paid' NO mueven el saldo de caja porque el
-- modelo no guarda el importe parcialmente pagado (no hay columna
-- paid_value en financial_transactions): solo un movimiento 'paid'
-- con paid_at es dinero real en caja. Ver
-- src/features/finanzas/services/money.ts.
--
-- monthly_results es una tabla DERIVADA (resumen mensual por empresa),
-- recalculada desde financial_transactions, no la fuente de verdad
-- (§1.4 y §14.4). La aplicación la recalcula con
-- services/reports.ts (recalculateMonthlyResult).
--
-- Sin secretos: este archivo no contiene contraseñas, claves ni tokens.
-- Idempotente en lo razonable: tablas con IF NOT EXISTS, políticas con
-- DROP POLICY IF EXISTS, triggers con DROP TRIGGER IF EXISTS, FK con
-- guarda de duplicados.
-- Ejecutar después de 001, 002, 007, 009 y 011 (depende de companies,
-- profiles, contacts, rent_payments, repair_payments,
-- owner_settlements, commissions y del enum financial_status de 011).
-- Row Level Security (RLS): activado en las 4 tablas, con políticas de
-- aislamiento por tenant (company_id) siguiendo el patrón de 001/009.
-- El endurecimiento por rol se revisa en la Etapa 15.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums (modelo §2; solo los usados por las tablas de esta migración)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE account_type AS ENUM ('bank', 'cash', 'wallet', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE transaction_type AS ENUM ('receivable', 'payable', 'income', 'expense');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE money_type AS ENUM ('own', 'third_party');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE financial_category_type AS ENUM ('income', 'expense', 'transfer');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- REUTILIZADO de la migración 011 (judicial_cases.fees_status): solo
-- se crea si no existe; nunca se recrea.
DO $$ BEGIN
  CREATE TYPE financial_status AS ENUM ('pending', 'paid', 'partially_paid', 'overdue', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Cuentas de caja/banco: accounts (§14.1)
--    El saldo actual se calcula (ver encabezado): initial_balance +
--    movimientos 'paid'. No hay columna de saldo actual en la tabla.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  name text NOT NULL,
  type account_type NOT NULL,
  bank_name text,
  initial_balance numeric(14, 2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_accounts_updated_at ON public.accounts;
CREATE TRIGGER trg_accounts_updated_at
  BEFORE UPDATE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_accounts_company_id ON public.accounts (company_id);
CREATE INDEX IF NOT EXISTS idx_accounts_company_active ON public.accounts (company_id, is_active);

-- ----------------------------------------------------------------------------
-- 2. Categorías financieras: financial_categories (§14.2)
--    Sin categorías por defecto en la base: cada empresa define las
--    suyas (la decisión de qué categorías usa es de Victor; ver el
--    plan de ejecución, Etapa 12). El seed de prueba crea solo
--    categorías de ejemplo marcadas como DATOS DE PRUEBA.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.financial_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  name text NOT NULL,
  type financial_category_type NOT NULL,
  parent_id uuid REFERENCES public.financial_categories (id),
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_financial_categories_company_name_parent UNIQUE (company_id, name, parent_id)
);

DROP TRIGGER IF EXISTS trg_financial_categories_updated_at ON public.financial_categories;
CREATE TRIGGER trg_financial_categories_updated_at
  BEFORE UPDATE ON public.financial_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_financial_categories_company_id ON public.financial_categories (company_id);
CREATE INDEX IF NOT EXISTS idx_financial_categories_parent_id ON public.financial_categories (parent_id);
CREATE INDEX IF NOT EXISTS idx_financial_categories_company_type ON public.financial_categories (company_id, type);

-- ----------------------------------------------------------------------------
-- 3. Movimientos financieros: financial_transactions (§14.3)
--    Fuente de verdad de caja (§1.4). transaction_type distingue el
--    sentido contable (receivable/payable = por cobrar/por pagar,
--    income/expense = ingreso/egreso propio) y money_type distingue
--    dinero propio ('own') de dinero de terceros ('third_party').
--    related_entity_type + related_entity_id es la referencia
--    polimórfica al origen (cobro, liquidación, reparación,
--    comisión...); la integridad se garantiza en la aplicación y con
--    las FK inversas (ver sección 5). El índice único parcial impide
--    crear dos transacciones para el mismo origen.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.financial_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  account_id uuid NOT NULL REFERENCES public.accounts (id),
  category_id uuid REFERENCES public.financial_categories (id),
  transaction_type transaction_type NOT NULL,
  money_type money_type NOT NULL DEFAULT 'own',
  description text NOT NULL,
  value numeric(14, 2) NOT NULL CHECK (value > 0),
  due_date date,
  paid_at timestamptz,
  status financial_status NOT NULL DEFAULT 'pending',
  related_entity_type text,
  related_entity_id uuid,
  contact_id uuid REFERENCES public.contacts (id),
  currency varchar(3) NOT NULL DEFAULT 'BRL',
  created_by uuid REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_financial_transactions_updated_at ON public.financial_transactions;
CREATE TRIGGER trg_financial_transactions_updated_at
  BEFORE UPDATE ON public.financial_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_financial_transactions_company_id ON public.financial_transactions (company_id);
CREATE INDEX IF NOT EXISTS idx_financial_transactions_account_id ON public.financial_transactions (account_id);
CREATE INDEX IF NOT EXISTS idx_financial_transactions_category_id ON public.financial_transactions (category_id);
CREATE INDEX IF NOT EXISTS idx_financial_transactions_contact_id ON public.financial_transactions (contact_id);
CREATE INDEX IF NOT EXISTS idx_financial_transactions_created_by ON public.financial_transactions (created_by);
-- Índices §21: vencimiento, estado y categoría por empresa.
CREATE INDEX IF NOT EXISTS idx_financial_transactions_company_due_date ON public.financial_transactions (company_id, due_date);
CREATE INDEX IF NOT EXISTS idx_financial_transactions_company_status ON public.financial_transactions (company_id, status);
CREATE INDEX IF NOT EXISTS idx_financial_transactions_company_category ON public.financial_transactions (company_id, category_id);
CREATE INDEX IF NOT EXISTS idx_financial_transactions_company_paid_at ON public.financial_transactions (company_id, paid_at);
CREATE INDEX IF NOT EXISTS idx_financial_transactions_company_type ON public.financial_transactions (company_id, transaction_type);
CREATE INDEX IF NOT EXISTS idx_financial_transactions_company_money_type ON public.financial_transactions (company_id, money_type);
-- Deduplicación anti-doble-conteo (§1.4): un origen, una transacción.
CREATE UNIQUE INDEX IF NOT EXISTS idx_financial_transactions_dedup
  ON public.financial_transactions (company_id, related_entity_type, related_entity_id)
  WHERE related_entity_type IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. Resumen mensual derivado: monthly_results (§14.4)
--    No es fuente de verdad: se recalcula desde financial_transactions
--    (ver services/reports.ts). total_income/total_expense son solo
--    dinero propio pagado; total_third_party_in/out es dinero de
--    terceros en tránsito; net_result = total_income − total_expense.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.monthly_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  reference_month varchar(7) NOT NULL,
  total_income numeric(14, 2) NOT NULL DEFAULT 0,
  total_expense numeric(14, 2) NOT NULL DEFAULT 0,
  total_third_party_in numeric(14, 2) NOT NULL DEFAULT 0,
  total_third_party_out numeric(14, 2) NOT NULL DEFAULT 0,
  net_result numeric(14, 2) NOT NULL DEFAULT 0,
  calculated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_monthly_results_company_month UNIQUE (company_id, reference_month)
);

DROP TRIGGER IF EXISTS trg_monthly_results_updated_at ON public.monthly_results;
CREATE TRIGGER trg_monthly_results_updated_at
  BEFORE UPDATE ON public.monthly_results
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_monthly_results_company_id ON public.monthly_results (company_id);
CREATE INDEX IF NOT EXISTS idx_monthly_results_company_month ON public.monthly_results (company_id, reference_month);

-- ----------------------------------------------------------------------------
-- 5. Row Level Security (RLS) — aislamiento por tenant, patrón de 001/009
-- ----------------------------------------------------------------------------
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_results ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS accounts_tenant_isolation ON public.accounts;
CREATE POLICY accounts_tenant_isolation ON public.accounts
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS financial_categories_tenant_isolation ON public.financial_categories;
CREATE POLICY financial_categories_tenant_isolation ON public.financial_categories
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS financial_transactions_tenant_isolation ON public.financial_transactions;
CREATE POLICY financial_transactions_tenant_isolation ON public.financial_transactions
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS monthly_results_tenant_isolation ON public.monthly_results;
CREATE POLICY monthly_results_tenant_isolation ON public.monthly_results
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- ----------------------------------------------------------------------------
-- 6. Claves foráneas diferidas de las Etapas 7 y 9
--    Las migraciones 007 (owner_settlements, commissions) y 009
--    (repair_payments) dejaron sus columnas financial_transaction_id
--    sin FK porque financial_transactions aún no existía. Se añaden
--    ahora, pero SOLO si los datos existentes lo permiten: si hay
--    valores que no apuntan a una transacción, la FK se omite y se
--    emite un aviso (RAISE NOTICE) en lugar de romper la migración
--    (mismo patrón que la migración 005).
--
--    Extensión documentada (ver encabezado): rent_payments no tenía
--    la columna financial_transaction_id en §8.3 ni en la 007; se
--    añade aquí (nullable) y luego su FK, por el mismo motivo.
-- ----------------------------------------------------------------------------
ALTER TABLE public.rent_payments
  ADD COLUMN IF NOT EXISTS financial_transaction_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.owner_settlements s
    WHERE s.financial_transaction_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.financial_transactions t WHERE t.id = s.financial_transaction_id)
  ) THEN
    ALTER TABLE public.owner_settlements
      ADD CONSTRAINT fk_owner_settlements_financial_transaction
      FOREIGN KEY (financial_transaction_id) REFERENCES public.financial_transactions (id);
  ELSE
    RAISE NOTICE 'Migración 012: FK owner_settlements.financial_transaction_id -> financial_transactions(id) NO añadida: hay valores que no apuntan a una transacción. Ver TODO en la migración 012.';
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.commissions c
    WHERE c.financial_transaction_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.financial_transactions t WHERE t.id = c.financial_transaction_id)
  ) THEN
    ALTER TABLE public.commissions
      ADD CONSTRAINT fk_commissions_financial_transaction
      FOREIGN KEY (financial_transaction_id) REFERENCES public.financial_transactions (id);
  ELSE
    RAISE NOTICE 'Migración 012: FK commissions.financial_transaction_id -> financial_transactions(id) NO añadida: hay valores que no apuntan a una transacción. Ver TODO en la migración 012.';
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.repair_payments p
    WHERE p.financial_transaction_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.financial_transactions t WHERE t.id = p.financial_transaction_id)
  ) THEN
    ALTER TABLE public.repair_payments
      ADD CONSTRAINT fk_repair_payments_financial_transaction
      FOREIGN KEY (financial_transaction_id) REFERENCES public.financial_transactions (id);
  ELSE
    RAISE NOTICE 'Migración 012: FK repair_payments.financial_transaction_id -> financial_transactions(id) NO añadida: hay valores que no apuntan a una transacción. Ver TODO en la migración 012.';
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.rent_payments p
    WHERE p.financial_transaction_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.financial_transactions t WHERE t.id = p.financial_transaction_id)
  ) THEN
    ALTER TABLE public.rent_payments
      ADD CONSTRAINT fk_rent_payments_financial_transaction
      FOREIGN KEY (financial_transaction_id) REFERENCES public.financial_transactions (id);
  ELSE
    RAISE NOTICE 'Migración 012: FK rent_payments.financial_transaction_id -> financial_transactions(id) NO añadida: hay valores que no apuntan a una transacción. Ver TODO en la migración 012.';
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_rent_payments_financial_transaction_id ON public.rent_payments (financial_transaction_id);
CREATE INDEX IF NOT EXISTS idx_repair_payments_financial_transaction_id ON public.repair_payments (financial_transaction_id);
CREATE INDEX IF NOT EXISTS idx_owner_settlements_financial_transaction_id ON public.owner_settlements (financial_transaction_id);
CREATE INDEX IF NOT EXISTS idx_commissions_financial_transaction_id ON public.commissions (financial_transaction_id);

-- ============================================================================
-- Fin de la migración 012.
-- Próxima migración (Etapa 13): portal público (listings,
-- listing_stats, listing_inquiries).
-- Pendiente fuera de la base: nada de Storage en esta etapa (finanzas
-- no sube archivos). Las categorías reales de ingresos/egresos y las
-- cuentas reales (caja, bancos) las define Victor (decisiones
-- pendientes del plan de ejecución, Etapa 12); el seed de prueba solo
-- crea ejemplos genéricos marcados como DATOS DE PRUEBA.
-- ============================================================================
