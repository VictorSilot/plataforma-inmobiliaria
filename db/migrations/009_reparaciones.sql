-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 009: reparaciones,
-- inversiones y reembolsos
-- Etapa 9: Reparaciones, inversiones y reembolsos.
--
-- Crea, exactamente según docs/modelo-de-datos.md:
--   §10.1 public.repair_projects          (proyectos de reparación/inversión)
--   §10.2 public.repair_items             (ítems del proyecto)
--   §10.3 public.repair_quotes            (presupuestos de proveedores)
--   §10.4 public.repair_payments          (pagos de reparación)
--   §10.5 public.reimbursement_agreements (acuerdos de reembolso)
--
-- Enums del modelo §2 usados aquí: repair_status, repair_item_status,
-- quote_status, reimbursement_status. payment_method ya lo creó la
-- migración 007 (también lo usa repair_payments, §10.4).
--
-- Extensiones documentadas respecto al modelo §10 (exigidas por la
-- ficha de la Etapa 9 del plan de ejecución; mismo precedente que la
-- Etapa 6, que añadió approved_by/approved_at a contracts):
--   1. repair_projects.kind (repair_kind: 'repair' | 'investment'):
--      clasificación reparación vs. inversión/mejora. El plan exige
--      distinguirlas y no confundir el valor de la inversión con el
--      valor del alquiler; el modelo §10 no trae columna para ello.
--   2. repair_projects.approved_by / approved_at / approved_value:
--      la ficha exige que aprobar un gasto cambie su estado Y quede
--      registrado quién aprobó, cuándo y el monto aprobado. El modelo
--      §10.1 no trae esas columnas.
--   3. repair_payments.receipt_storage_path: comprobante (foto o PDF)
--      del pago en el bucket `repair-documents`. La ficha exige
--      comprobantes de gastos; §10.4 solo trae el comprobante del
--      presupuesto (repair_quotes.document_storage_path).
--   4. reimbursement_agreements.recipient_id: contacto que recibe el
--      reembolso (inquilino o propietario). La ficha exige registrar
--      reembolsos al inquilino o al propietario; §10.5 no trae columna
--      para el destinatario (solo rental_contract_id opcional).
--
-- Reglas de integridad (además del modelo):
--   * reimbursement_agreements: reimbursed_value nunca supera
--     invested_value y balance_value = invested_value -
--     reimbursed_value (CHECK en base; la aplicación valida lo mismo
--     antes de insertar/actualizar). Un reembolso nunca puede superar
--     el gasto aprobado.
--   * repair_payments.financial_transaction_id se crea SIN FK: la
--     tabla financial_transactions la crea la Etapa 12 (mismo patrón
--     que la 007). La Etapa 12 debe añadir la FK; queda registrado
--     como TODO al final de este archivo.
--
-- Sin secretos: este archivo no contiene contraseñas, claves ni tokens.
-- Idempotente en lo razonable: tablas con IF NOT EXISTS, políticas con
-- DROP POLICY IF EXISTS, triggers con DROP TRIGGER IF EXISTS.
-- Ejecutar después de 001, 002, 005 y 007 (depende de companies,
-- profiles, contacts, properties y rental_contracts).
-- Row Level Security (RLS): activado en las 5 tablas, con políticas de
-- aislamiento por tenant (company_id) siguiendo el patrón de 001/007.
-- El endurecimiento por rol se revisa en la Etapa 15.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums (modelo §2; solo los usados por las tablas de esta migración)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE repair_status AS ENUM ('planned', 'quoted', 'approved', 'in_progress', 'done', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE repair_item_status AS ENUM ('pending', 'done', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE quote_status AS ENUM ('pending', 'approved', 'rejected', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE reimbursement_status AS ENUM ('active', 'fully_reimbursed', 'written_off', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Extensión documentada (ver encabezado, punto 1): clasificación del
-- proyecto. No existe un enum de este tipo en el modelo §2.
DO $$ BEGIN
  CREATE TYPE repair_kind AS ENUM ('repair', 'investment');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Proyectos de reparación / inversión: repair_projects (§10.1)
--    El flujo de estados en la interfaz es:
--      planned (pendiente) -> quoted (presupuestada) -> approved
--      (aprobada) -> in_progress (en ejecución) -> done (concluida)
--    y "reembolsada" es un estado DERIVADO: proyecto done + acuerdo de
--    reembolso fully_reimbursed (ver services/totals.ts). El valor de la
--    inversión NUNCA se confunde con el valor del alquiler: son tablas
--    y columnas distintas (rental_contracts.monthly_value).
--    estimated_value es la inversión inicial prevista; actual_value es
--    lo realmente pagado (la aplicación lo mantiene igual a la suma de
--    repair_payments del proyecto).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.repair_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  property_id uuid NOT NULL REFERENCES public.properties (id),
  owner_id uuid REFERENCES public.contacts (id),
  rental_contract_id uuid REFERENCES public.rental_contracts (id),
  title text NOT NULL,
  description text,
  -- Extensión documentada (punto 1): reparación o inversión/mejora.
  kind repair_kind NOT NULL DEFAULT 'repair',
  status repair_status NOT NULL DEFAULT 'planned',
  estimated_value numeric(14, 2),
  actual_value numeric(14, 2),
  start_date date,
  end_date date,
  -- Extensión documentada (punto 2): quién aprobó el gasto, cuándo y
  -- por cuánto. Sin aprobación no hay gasto aprobado que reembolsar.
  approved_by uuid REFERENCES public.profiles (id),
  approved_at timestamptz,
  approved_value numeric(14, 2),
  created_by uuid REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_repair_projects_updated_at ON public.repair_projects;
CREATE TRIGGER trg_repair_projects_updated_at
  BEFORE UPDATE ON public.repair_projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_repair_projects_company_id ON public.repair_projects (company_id);
CREATE INDEX IF NOT EXISTS idx_repair_projects_property_id ON public.repair_projects (property_id);
CREATE INDEX IF NOT EXISTS idx_repair_projects_owner_id ON public.repair_projects (owner_id);
CREATE INDEX IF NOT EXISTS idx_repair_projects_rental_contract_id ON public.repair_projects (rental_contract_id);
CREATE INDEX IF NOT EXISTS idx_repair_projects_company_status ON public.repair_projects (company_id, status);
CREATE INDEX IF NOT EXISTS idx_repair_projects_company_kind ON public.repair_projects (company_id, kind);

-- ----------------------------------------------------------------------------
-- 2. Ítems del proyecto: repair_items (§10.2)
--    total_value es el valor de la línea (quantity × unit_value cuando
--    hay valor unitario); la aplicación lo calcula al crear el ítem.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.repair_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  repair_project_id uuid NOT NULL REFERENCES public.repair_projects (id) ON DELETE CASCADE,
  description text NOT NULL,
  quantity numeric(10, 2) NOT NULL DEFAULT 1,
  unit_value numeric(14, 2),
  total_value numeric(14, 2),
  status repair_item_status NOT NULL DEFAULT 'pending',
  supplier_id uuid REFERENCES public.contacts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_repair_items_updated_at ON public.repair_items;
CREATE TRIGGER trg_repair_items_updated_at
  BEFORE UPDATE ON public.repair_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_repair_items_company_id ON public.repair_items (company_id);
CREATE INDEX IF NOT EXISTS idx_repair_items_repair_project_id ON public.repair_items (repair_project_id);
CREATE INDEX IF NOT EXISTS idx_repair_items_supplier_id ON public.repair_items (supplier_id);

-- ----------------------------------------------------------------------------
-- 3. Presupuestos: repair_quotes (§10.3)
--    document_storage_path es el presupuesto en PDF (o foto) en el
--    bucket `repair-documents`. Si el archivo aún no llegó a Storage,
--    la aplicación guarda "pendiente/<archivo>" (mismo patrón que las
--    fotos de la Etapa 4) y no inventa una URL.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.repair_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  repair_project_id uuid NOT NULL REFERENCES public.repair_projects (id) ON DELETE CASCADE,
  supplier_id uuid REFERENCES public.contacts (id),
  value numeric(14, 2) NOT NULL,
  valid_until date,
  document_storage_path text,
  status quote_status NOT NULL DEFAULT 'pending',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_repair_quotes_updated_at ON public.repair_quotes;
CREATE TRIGGER trg_repair_quotes_updated_at
  BEFORE UPDATE ON public.repair_quotes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_repair_quotes_company_id ON public.repair_quotes (company_id);
CREATE INDEX IF NOT EXISTS idx_repair_quotes_repair_project_id ON public.repair_quotes (repair_project_id);
CREATE INDEX IF NOT EXISTS idx_repair_quotes_supplier_id ON public.repair_quotes (supplier_id);

-- ----------------------------------------------------------------------------
-- 4. Pagos de reparación: repair_payments (§10.4)
--    Registro MANUAL de pagos: la plataforma NUNCA simula ni ejecuta
--    un pago. financial_transaction_id evita el doble conteo (§1.4 del
--    modelo) cuando la Etapa 12 cree financial_transactions.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.repair_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  repair_project_id uuid NOT NULL REFERENCES public.repair_projects (id),
  paid_at timestamptz NOT NULL,
  value numeric(14, 2) NOT NULL CHECK (value > 0),
  payment_method payment_method,
  paid_by uuid REFERENCES public.profiles (id),
  -- Extensión documentada (punto 3): comprobante del pago (foto/PDF)
  -- en el bucket `repair-documents` ("pendiente/<archivo>" si aún no
  -- llegó a Storage).
  receipt_storage_path text,
  -- FK a financial_transactions(id): la tabla la crea la Etapa 12. La
  -- columna existe desde ahora; la FK se añade abajo solo si la tabla
  -- ya existe (ver sección 6).
  financial_transaction_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_repair_payments_updated_at ON public.repair_payments;
CREATE TRIGGER trg_repair_payments_updated_at
  BEFORE UPDATE ON public.repair_payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_repair_payments_company_id ON public.repair_payments (company_id);
CREATE INDEX IF NOT EXISTS idx_repair_payments_repair_project_id ON public.repair_payments (repair_project_id);
CREATE INDEX IF NOT EXISTS idx_repair_payments_company_paid_at ON public.repair_payments (company_id, paid_at);

-- ----------------------------------------------------------------------------
-- 5. Acuerdos de reembolso: reimbursement_agreements (§10.5)
--    invested_value es el monto a reembolsar (nunca mayor que el gasto
--    aprobado del proyecto; la aplicación lo valida al crear el
--    acuerdo). reimbursed_value acumula lo ya reembolsado y
--    balance_value es el saldo pendiente. Los CHECK impiden en base
--    reembolsar más que lo invertido.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reimbursement_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  repair_project_id uuid NOT NULL REFERENCES public.repair_projects (id),
  rental_contract_id uuid REFERENCES public.rental_contracts (id),
  -- Extensión documentada (punto 4): quién recibe el reembolso
  -- (inquilino o propietario).
  recipient_id uuid REFERENCES public.contacts (id),
  invested_value numeric(14, 2) NOT NULL,
  reimbursed_value numeric(14, 2) NOT NULL DEFAULT 0,
  balance_value numeric(14, 2) NOT NULL,
  expected_recovery_date date,
  status reimbursement_status NOT NULL DEFAULT 'active',
  terms text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_reimbursement_agreements_reimbursed_non_negative CHECK (reimbursed_value >= 0),
  CONSTRAINT chk_reimbursement_agreements_not_over_invested CHECK (reimbursed_value <= invested_value),
  CONSTRAINT chk_reimbursement_agreements_balance CHECK (balance_value = invested_value - reimbursed_value)
);

DROP TRIGGER IF EXISTS trg_reimbursement_agreements_updated_at ON public.reimbursement_agreements;
CREATE TRIGGER trg_reimbursement_agreements_updated_at
  BEFORE UPDATE ON public.reimbursement_agreements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_reimbursement_agreements_company_id ON public.reimbursement_agreements (company_id);
CREATE INDEX IF NOT EXISTS idx_reimbursement_agreements_repair_project_id ON public.reimbursement_agreements (repair_project_id);
CREATE INDEX IF NOT EXISTS idx_reimbursement_agreements_rental_contract_id ON public.reimbursement_agreements (rental_contract_id);
CREATE INDEX IF NOT EXISTS idx_reimbursement_agreements_recipient_id ON public.reimbursement_agreements (recipient_id);
CREATE INDEX IF NOT EXISTS idx_reimbursement_agreements_company_status ON public.reimbursement_agreements (company_id, status);

-- ----------------------------------------------------------------------------
-- 6. Row Level Security (RLS) — aislamiento por tenant, patrón de 001/007
-- ----------------------------------------------------------------------------
ALTER TABLE public.repair_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reimbursement_agreements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS repair_projects_tenant_isolation ON public.repair_projects;
CREATE POLICY repair_projects_tenant_isolation ON public.repair_projects
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS repair_items_tenant_isolation ON public.repair_items;
CREATE POLICY repair_items_tenant_isolation ON public.repair_items
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS repair_quotes_tenant_isolation ON public.repair_quotes;
CREATE POLICY repair_quotes_tenant_isolation ON public.repair_quotes
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS repair_payments_tenant_isolation ON public.repair_payments;
CREATE POLICY repair_payments_tenant_isolation ON public.repair_payments
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS reimbursement_agreements_tenant_isolation ON public.reimbursement_agreements;
CREATE POLICY reimbursement_agreements_tenant_isolation ON public.reimbursement_agreements
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- ----------------------------------------------------------------------------
-- 7. Clave foránea diferida (tabla que crea otra etapa)
--    Se añade SOLO si la tabla destino ya existe; si no, se deja un
--    aviso y un TODO. Mismo patrón que las migraciones 005 y 007.
--
--    TODO (Etapa 12): cuando se cree public.financial_transactions,
--    añadir:
--      ALTER TABLE public.repair_payments
--        ADD CONSTRAINT fk_repair_payments_financial_transaction
--        FOREIGN KEY (financial_transaction_id)
--        REFERENCES public.financial_transactions (id);
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'financial_transactions'
  ) THEN
    ALTER TABLE public.repair_payments
      ADD CONSTRAINT fk_repair_payments_financial_transaction
      FOREIGN KEY (financial_transaction_id) REFERENCES public.financial_transactions (id);
  ELSE
    RAISE NOTICE 'Migración 009: FK repair_payments.financial_transaction_id -> financial_transactions(id) NO añadida: la tabla aún no existe (la crea la Etapa 12). Ver TODO en la migración 009.';
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================================
-- Fin de la migración 009.
-- Próxima migración (Etapa 10): evaluaciones y PTAM (valuations, comparables).
-- Pendiente fuera de la base: crear el bucket privado `repair-documents`
-- en el proyecto de Supabase para presupuestos y comprobantes (las
-- migraciones no pueden crearlo). Sin el bucket, la subida degrada con
-- gracia a "pendiente/<archivo>" (ver services/documents.ts).
-- ============================================================================
