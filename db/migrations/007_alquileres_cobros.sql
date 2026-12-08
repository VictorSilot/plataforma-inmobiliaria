-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 007: alquileres, cobros,
-- recibos, liquidaciones y comisiones
-- Etapa 7: Alquileres, cobros, recibos y liquidaciones.
--
-- Crea, exactamente según docs/modelo-de-datos.md:
--   §8.1  public.rental_contracts   (contratos de alquiler)
--   §8.2  public.rent_charges       (cargos mensuales de alquiler)
--   §8.3  public.rent_payments      (pagos de alquiler)
--   §8.4  public.rent_receipts      (recibos)
--   §8.5  public.owner_settlements  (liquidaciones al propietario)
--   §11.2 public.commissions        (comisiones de corredores)
--   §11.3 public.commission_rules   (reglas de comisión configurables)
--
-- Notas:
-- * Las comisiones y sus reglas pertenecen a la Etapa 7 según el plan de
--   ejecución (§ETAPA 7 y §ETAPA 5 "Explícitamente NO incluido"); la
--   migración 005 creó solo brokers y visits, no estas tablas.
-- * Enums: se crean con bloques DO con EXCEPTION WHEN duplicate_object,
--   como en la 005. payment_method también lo usará la Etapa 9
--   (repair_payments, §10.4): se crea aquí porque la 007 lo necesita.
-- * Claves foráneas hacia tablas que aún NO existen (la Etapa 6 crea
--   contracts en paralelo y la Etapa 12 creará financial_transactions):
--     rental_contracts.contract_id             -> contracts(id)
--     owner_settlements.financial_transaction_id -> financial_transactions(id)
--     commissions.financial_transaction_id       -> financial_transactions(id)
--   Las columnas se crean SIEMPRE (forman parte del modelo §8/§11); la
--   FK solo se añade si la tabla destino ya existe (bloques DO con
--   guarda, mismo patrón que la 005 para las FK diferidas). La Etapa 6
--   (contracts.rental_contract_id) y la Etapa 12 deberán añadir las FK
--   restantes cuando creen sus tablas; queda registrado como TODO al
--   final de este archivo.
-- * Reglas financieras: NINGÚN porcentaje ni valor por defecto se fija
--   en esta migración. admin_commission_percent, fine_percent e
--   interest_percent_monthly son NULL salvo que la empresa los defina
--   por contrato; commission_rules.percent lo define la empresa por
--   regla (la UI lo exige; el seed solo trae UNA regla de EJEMPLO).
--   Si un contrato no tiene parámetros de mora, la aplicación NO
--   calcula multa ni interés (ver src/features/alquileres/services/
--   money.ts).
-- * owner_settlements lleva el CHECK del modelo §8.5:
--   net_value = tenant_paid_value - commission_value - expenses_value.
-- * Idempotente en lo razonable: tablas con IF NOT EXISTS, políticas
--   con DROP POLICY IF EXISTS, triggers con DROP TRIGGER IF EXISTS.
-- * Sin secretos: este archivo no contiene contraseñas, claves ni tokens.
-- * Ejecutar después de 001, 002 y 005 (depende de companies, profiles,
--   contacts, properties y brokers). No depende de 003, 004 ni 006.
-- * Row Level Security (RLS): activado en las 7 tablas, con políticas
--   de aislamiento por tenant (company_id) siguiendo el patrón de 001.
--   El endurecimiento por rol se revisa en la Etapa 15.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums (modelo §2; solo los usados por las tablas de esta migración)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE rental_contract_status AS ENUM ('draft', 'active', 'expired', 'terminated', 'cancelled', 'under_renewal');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE guarantee_type AS ENUM ('deposit', 'guarantor', 'insurance', 'bank_guarantee', 'none');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE rent_charge_status AS ENUM ('pending', 'paid', 'partially_paid', 'overdue', 'cancelled', 'in_collection');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE payment_method AS ENUM ('pix', 'bank_transfer', 'boleto', 'cash', 'card', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE rent_receipt_status AS ENUM ('issued', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE settlement_status AS ENUM ('pending', 'paid', 'partially_paid', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE commission_status AS ENUM ('pending', 'approved', 'paid', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE commission_rule_type AS ENUM ('sale', 'rent', 'capture', 'administration', 'referral');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Contratos de alquiler: rental_contracts (§8.1)
--    La vigencia, el valor mensual, el día de vencimiento, la garantía,
--    la comisión de administración y las reglas de reajuste y de mora
--    viven aquí. fine_percent / interest_percent_monthly son NULL si la
--    empresa no definió regla de mora para este contrato: sin regla no
--    hay multa ni interés (nunca se inventa un porcentaje).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rental_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  property_id uuid NOT NULL REFERENCES public.properties (id),
  owner_id uuid NOT NULL REFERENCES public.contacts (id),
  tenant_id uuid NOT NULL REFERENCES public.contacts (id),
  broker_id uuid REFERENCES public.brokers (id),
  -- FK a contracts(id): la tabla contracts la crea la Etapa 6 en
  -- paralelo. La columna existe desde ahora; la FK se añade abajo solo
  -- si la tabla ya existe (ver sección 8).
  contract_id uuid,
  start_date date NOT NULL,
  end_date date NOT NULL,
  monthly_value numeric(14, 2) NOT NULL CHECK (monthly_value > 0),
  due_day smallint NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  guarantee_type guarantee_type NOT NULL DEFAULT 'none',
  guarantee_details text,
  admin_commission_percent numeric(5, 2) CHECK (admin_commission_percent IS NULL OR (admin_commission_percent >= 0 AND admin_commission_percent <= 100)),
  adjustment_index text,
  adjustment_period_months smallint,
  fine_percent numeric(5, 2),
  interest_percent_monthly numeric(5, 2),
  status rental_contract_status NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_rental_contracts_dates CHECK (start_date < end_date)
);

DROP TRIGGER IF EXISTS trg_rental_contracts_updated_at ON public.rental_contracts;
CREATE TRIGGER trg_rental_contracts_updated_at
  BEFORE UPDATE ON public.rental_contracts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_rental_contracts_company_id ON public.rental_contracts (company_id);
CREATE INDEX IF NOT EXISTS idx_rental_contracts_property_id ON public.rental_contracts (property_id);
CREATE INDEX IF NOT EXISTS idx_rental_contracts_owner_id ON public.rental_contracts (owner_id);
CREATE INDEX IF NOT EXISTS idx_rental_contracts_tenant_id ON public.rental_contracts (tenant_id);
CREATE INDEX IF NOT EXISTS idx_rental_contracts_broker_id ON public.rental_contracts (broker_id);
CREATE INDEX IF NOT EXISTS idx_rental_contracts_company_status ON public.rental_contracts (company_id, status);

-- ----------------------------------------------------------------------------
-- 2. Cargos mensuales: rent_charges (§8.2)
--    Un cargo por mes de alquiler. Es la obligación; el pago es otra
--    tabla. days_late se calcula en la aplicación (o en un job futuro);
--    la columna guarda el último valor calculado.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rent_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  rental_contract_id uuid NOT NULL REFERENCES public.rental_contracts (id),
  reference_month varchar(7) NOT NULL,
  due_date date NOT NULL,
  expected_value numeric(14, 2) NOT NULL,
  paid_value numeric(14, 2) NOT NULL DEFAULT 0,
  fine_value numeric(14, 2) NOT NULL DEFAULT 0,
  interest_value numeric(14, 2) NOT NULL DEFAULT 0,
  correction_value numeric(14, 2) NOT NULL DEFAULT 0,
  discount_value numeric(14, 2) NOT NULL DEFAULT 0,
  status rent_charge_status NOT NULL DEFAULT 'pending',
  days_late integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_rent_charges_contract_month UNIQUE (rental_contract_id, reference_month)
);

DROP TRIGGER IF EXISTS trg_rent_charges_updated_at ON public.rent_charges;
CREATE TRIGGER trg_rent_charges_updated_at
  BEFORE UPDATE ON public.rent_charges
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Índices (§21 del modelo): (company_id, due_date) y
-- (rental_contract_id, reference_month), más company_id y cada FK.
CREATE INDEX IF NOT EXISTS idx_rent_charges_company_id ON public.rent_charges (company_id);
CREATE INDEX IF NOT EXISTS idx_rent_charges_company_due_date ON public.rent_charges (company_id, due_date);
CREATE INDEX IF NOT EXISTS idx_rent_charges_rental_contract_id ON public.rent_charges (rental_contract_id);
CREATE INDEX IF NOT EXISTS idx_rent_charges_contract_month ON public.rent_charges (rental_contract_id, reference_month);

-- ----------------------------------------------------------------------------
-- 3. Pagos: rent_payments (§8.3)
--    Sin borrado físico: un pago erróneo se corrige con trazabilidad
--    (se actualiza el registro y se deja constancia en audit_log; nunca
--    se borra en silencio). Ver el servicio de pagos de la Etapa 7.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rent_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  rent_charge_id uuid NOT NULL REFERENCES public.rent_charges (id),
  rental_contract_id uuid NOT NULL REFERENCES public.rental_contracts (id),
  paid_at timestamptz NOT NULL,
  value numeric(14, 2) NOT NULL CHECK (value > 0),
  payment_method payment_method,
  reference text,
  received_by uuid REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_rent_payments_updated_at ON public.rent_payments;
CREATE TRIGGER trg_rent_payments_updated_at
  BEFORE UPDATE ON public.rent_payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_rent_payments_company_id ON public.rent_payments (company_id);
CREATE INDEX IF NOT EXISTS idx_rent_payments_rent_charge_id ON public.rent_payments (rent_charge_id);
CREATE INDEX IF NOT EXISTS idx_rent_payments_rental_contract_id ON public.rent_payments (rental_contract_id);
CREATE INDEX IF NOT EXISTS idx_rent_payments_paid_at ON public.rent_payments (company_id, paid_at);

-- ----------------------------------------------------------------------------
-- 4. Recibos: rent_receipts (§8.4)
--    Un recibo por pago. El PDF se genera en la aplicación con pdf-lib
--    y su ruta en Storage sigue el patrón
--    <company_id>/alquileres/<rent_payment_id>/recibo-<receipt_number>.pdf
--    (§1.1 del modelo).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rent_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  rent_payment_id uuid NOT NULL REFERENCES public.rent_payments (id),
  receipt_number varchar(30) NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  pdf_storage_path text,
  status rent_receipt_status NOT NULL DEFAULT 'issued',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_rent_receipts_company_number UNIQUE (company_id, receipt_number)
);

DROP TRIGGER IF EXISTS trg_rent_receipts_updated_at ON public.rent_receipts;
CREATE TRIGGER trg_rent_receipts_updated_at
  BEFORE UPDATE ON public.rent_receipts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_rent_receipts_company_id ON public.rent_receipts (company_id);
CREATE INDEX IF NOT EXISTS idx_rent_receipts_rent_payment_id ON public.rent_receipts (rent_payment_id);

-- ----------------------------------------------------------------------------
-- 5. Liquidaciones al propietario: owner_settlements (§8.5)
--    Neto a transferir = pagado por el inquilino - comisión retenida -
--    gastos descontados. El CHECK lo impone en la base; la aplicación
--    calcula los tres componentes antes de insertar. El alquiler
--    cobrado es dinero de terceros (§1.4): la liquidación referencia el
--    cobro y la transacción financiera (Etapa 12) referencia la
--    liquidación, para no contar el mismo dinero dos veces.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.owner_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  rental_contract_id uuid NOT NULL REFERENCES public.rental_contracts (id),
  owner_id uuid NOT NULL REFERENCES public.contacts (id),
  reference_month varchar(7) NOT NULL,
  tenant_paid_value numeric(14, 2) NOT NULL,
  commission_value numeric(14, 2) NOT NULL DEFAULT 0,
  expenses_value numeric(14, 2) NOT NULL DEFAULT 0,
  net_value numeric(14, 2) NOT NULL,
  transfer_date date,
  status settlement_status NOT NULL DEFAULT 'pending',
  -- FK a financial_transactions(id): la tabla la crea la Etapa 12. La
  -- columna existe desde ahora; la FK se añade abajo solo si la tabla
  -- ya existe (ver sección 8).
  financial_transaction_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_owner_settlements_contract_month UNIQUE (rental_contract_id, reference_month),
  CONSTRAINT chk_owner_settlements_net CHECK (net_value = tenant_paid_value - commission_value - expenses_value)
);

DROP TRIGGER IF EXISTS trg_owner_settlements_updated_at ON public.owner_settlements;
CREATE TRIGGER trg_owner_settlements_updated_at
  BEFORE UPDATE ON public.owner_settlements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_owner_settlements_company_id ON public.owner_settlements (company_id);
CREATE INDEX IF NOT EXISTS idx_owner_settlements_rental_contract_id ON public.owner_settlements (rental_contract_id);
CREATE INDEX IF NOT EXISTS idx_owner_settlements_owner_id ON public.owner_settlements (owner_id);
CREATE INDEX IF NOT EXISTS idx_owner_settlements_company_month ON public.owner_settlements (company_id, reference_month);

-- ----------------------------------------------------------------------------
-- 6. Reglas de comisión: commission_rules (§11.3)
--    Configurables por empresa: porcentaje o valor fijo, por alquiler o
--    por venta. SIN valores por defecto: el porcentaje lo define la
--    empresa al crear la regla (la UI lo exige) y min/max son opcionales.
--    UNIQUE (company_id, name): una empresa no repite el nombre de regla.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.commission_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  name text NOT NULL,
  type commission_rule_type NOT NULL,
  percent numeric(5, 2) NOT NULL CHECK (percent >= 0 AND percent <= 100),
  min_value numeric(14, 2),
  max_value numeric(14, 2),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_commission_rules_company_name UNIQUE (company_id, name)
);

DROP TRIGGER IF EXISTS trg_commission_rules_updated_at ON public.commission_rules;
CREATE TRIGGER trg_commission_rules_updated_at
  BEFORE UPDATE ON public.commission_rules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_commission_rules_company_id ON public.commission_rules (company_id);
CREATE INDEX IF NOT EXISTS idx_commission_rules_company_type ON public.commission_rules (company_id, type);

-- ----------------------------------------------------------------------------
-- 7. Comisiones: commissions (§11.2)
--    source_type + source_id es una referencia polimórfica deliberada
--    (§14.3 del modelo): el origen puede ser un alquiler, una venta o
--    una captación y se resuelve en la aplicación según source_type.
--    El pago de la comisión (Etapa 12) referencia la transacción única
--    para no contar el dinero dos veces (§1.4).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  broker_id uuid NOT NULL REFERENCES public.brokers (id),
  commission_rule_id uuid REFERENCES public.commission_rules (id),
  source_type text NOT NULL,
  source_id uuid NOT NULL,
  base_value numeric(14, 2) NOT NULL,
  percent numeric(5, 2) NOT NULL CHECK (percent >= 0 AND percent <= 100),
  value numeric(14, 2) NOT NULL,
  status commission_status NOT NULL DEFAULT 'pending',
  paid_at timestamptz,
  -- FK a financial_transactions(id): ver nota de la sección 5.
  financial_transaction_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_commissions_updated_at ON public.commissions;
CREATE TRIGGER trg_commissions_updated_at
  BEFORE UPDATE ON public.commissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_commissions_company_id ON public.commissions (company_id);
CREATE INDEX IF NOT EXISTS idx_commissions_broker_id ON public.commissions (broker_id);
CREATE INDEX IF NOT EXISTS idx_commissions_rule_id ON public.commissions (commission_rule_id);
CREATE INDEX IF NOT EXISTS idx_commissions_company_source ON public.commissions (company_id, source_type, source_id);

-- ----------------------------------------------------------------------------
-- 8. Row Level Security (RLS) — aislamiento por tenant, patrón de 001
-- ----------------------------------------------------------------------------
ALTER TABLE public.rental_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rent_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rent_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rent_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commission_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rental_contracts_tenant_isolation ON public.rental_contracts;
CREATE POLICY rental_contracts_tenant_isolation ON public.rental_contracts
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS rent_charges_tenant_isolation ON public.rent_charges;
CREATE POLICY rent_charges_tenant_isolation ON public.rent_charges
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS rent_payments_tenant_isolation ON public.rent_payments;
CREATE POLICY rent_payments_tenant_isolation ON public.rent_payments
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS rent_receipts_tenant_isolation ON public.rent_receipts;
CREATE POLICY rent_receipts_tenant_isolation ON public.rent_receipts
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS owner_settlements_tenant_isolation ON public.owner_settlements;
CREATE POLICY owner_settlements_tenant_isolation ON public.owner_settlements
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS commission_rules_tenant_isolation ON public.commission_rules;
CREATE POLICY commission_rules_tenant_isolation ON public.commission_rules
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS commissions_tenant_isolation ON public.commissions;
CREATE POLICY commissions_tenant_isolation ON public.commissions
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- ----------------------------------------------------------------------------
-- 9. Claves foráneas diferidas (tablas que crean otras etapas)
--    Se añaden SOLO si la tabla destino ya existe; si no, se deja un
--    aviso y un TODO. Mismo patrón que la migración 005.
--
--    TODO (Etapa 6, en paralelo): cuando la migración 006 cree
--    public.contracts, añadir:
--      ALTER TABLE public.rental_contracts
--        ADD CONSTRAINT fk_rental_contracts_contract
--        FOREIGN KEY (contract_id) REFERENCES public.contracts (id);
--    Y la propia 006 debe añadir contracts.rental_contract_id ->
--    rental_contracts(id) (tabla creada aquí).
--    TODO (Etapa 12): cuando se cree public.financial_transactions,
--    añadir las FK de owner_settlements.financial_transaction_id y
--    commissions.financial_transaction_id.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'contracts'
  ) THEN
    ALTER TABLE public.rental_contracts
      ADD CONSTRAINT fk_rental_contracts_contract
      FOREIGN KEY (contract_id) REFERENCES public.contracts (id);
  ELSE
    RAISE NOTICE 'Migración 007: FK rental_contracts.contract_id -> contracts(id) NO añadida: la tabla contracts aún no existe (la crea la Etapa 6). Ver TODO en la migración 007.';
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'financial_transactions'
  ) THEN
    ALTER TABLE public.owner_settlements
      ADD CONSTRAINT fk_owner_settlements_financial_transaction
      FOREIGN KEY (financial_transaction_id) REFERENCES public.financial_transactions (id);
    ALTER TABLE public.commissions
      ADD CONSTRAINT fk_commissions_financial_transaction
      FOREIGN KEY (financial_transaction_id) REFERENCES public.financial_transactions (id);
  ELSE
    RAISE NOTICE 'Migración 007: FKs a financial_transactions NO añadidas: la tabla aún no existe (la crea la Etapa 12). Ver TODO en la migración 007.';
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================================
-- Fin de la migración 007.
-- Próxima migración (Etapa 8): vistorias (inspections, inspection_items).
-- ============================================================================
