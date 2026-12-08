-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 006: contratos y documentos
-- Etapa 6: contratos y documentos automáticos.
--
-- Crea, exactamente según docs/modelo-de-datos.md:
--   §6.1  public.contract_templates  (plantillas editables y versionadas)
--   §6.2  public.contracts           (contratos generados)
--   §6.3  public.contract_versions   (historial inmutable por regeneración)
--   §2    enums contract_status, contract_template_status, signature_status
--
-- Ampliaciones documentadas respecto al modelo (necesarias para cumplir
-- el plan de ejecución de la Etapa 6; ninguna inventa contenido legal):
--
-- 1. `contract_templates.language` (text, 'es' | 'pt', DEFAULT 'es'):
--    el plan exige generar el PDF en portugués o español según la
--    plantilla. El modelo no contempla el idioma del documento. La
--    decisión de qué idioma usa cada plantilla la confirma Victor o su
--    asesor jurídico; la plataforma no la asume (ver plan, "Qué se
--    necesita de Victor", Etapa 6).
--
-- 2. `contracts.approved_by` (uuid -> profiles) y `contracts.approved_at`
--    (timestamptz): el plan exige registrar quién aprobó un contrato y
--    cuándo antes de que un borrador pase a vigente. El modelo no tiene
--    dónde guardar esa aprobación.
--
-- 3. `contracts.rental_contract_id` se crea SIN clave foránea: la tabla
--    `rental_contracts` no existe hasta la migración 007 (Etapa 7),
--    igual que la 001 dejó `contacts.responsible_broker_id` sin FK hasta
--    la 005. TODO (Etapa 7): añadir
--      ALTER TABLE public.contracts ADD CONSTRAINT
--        fk_contracts_rental_contract FOREIGN KEY (rental_contract_id)
--        REFERENCES public.rental_contracts (id);
--    cuando la tabla exista y los datos lo permitan.
--
-- Notas:
-- * Idempotente en lo razonable: enums y tablas con IF NOT EXISTS /
--   bloques DO con EXCEPTION WHEN duplicate_object; políticas con
--   DROP POLICY IF EXISTS; trigger updated_at con DROP TRIGGER IF EXISTS.
-- * Sin secretos: este archivo no contiene contraseñas, claves ni tokens.
-- * Sin texto legal: la plataforma solo rellena marcadores {{campo}} con
--   datos reales del sistema; las cláusulas las aporta Victor o su
--   asesor jurídico. La única plantilla semilla es un esqueleto de
--   ejemplo marcado como sin validez legal (ver seed_006_contratos.sql).
-- * Row Level Security (RLS): activado en las tres tablas, con políticas
--   de aislamiento por tenant (company_id) siguiendo el patrón de 001/002.
--   El endurecimiento por rol se revisa en la Etapa 15.
-- * Storage: los PDF generados van al bucket privado `contract-documents`
--   (ver src/features/contratos/services/storage.ts). El bucket debe
--   crearse en el proyecto de Supabase; las migraciones no pueden
--   crearlo. Si el bucket no existe, la subida degrada con gracia y el
--   PDF se regenera bajo demanda desde los datos guardados.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums (modelo §2; solo los usados por las tablas de esta migración)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE contract_status AS ENUM (
    'draft', 'pending_signature', 'active', 'expired', 'terminated', 'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE contract_template_status AS ENUM ('active', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE signature_status AS ENUM ('pending', 'signed', 'declined');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Plantillas de contrato: contract_templates (§6.1)
--    Editar una plantilla crea una nueva versión (nueva fila con
--    version + 1 y la anterior archivada); los contratos ya generados
--    guardan template_id + template_version y no cambian.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contract_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  name text NOT NULL,
  category text NOT NULL
    CHECK (category IN ('sale', 'rent', 'administration', 'capture', 'service', 'other')),
  body text NOT NULL,
  fields_schema jsonb NOT NULL DEFAULT '[]'::jsonb,
  version integer NOT NULL DEFAULT 1,
  status contract_template_status NOT NULL DEFAULT 'active',
  -- Ampliación documentada (ver encabezado, punto 1): idioma del
  -- documento generado a partir de esta plantilla.
  language text NOT NULL DEFAULT 'es' CHECK (language IN ('es', 'pt')),
  created_by uuid REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_contract_templates_company_name_version UNIQUE (company_id, name, version)
);

DROP TRIGGER IF EXISTS trg_contract_templates_updated_at ON public.contract_templates;
CREATE TRIGGER trg_contract_templates_updated_at
  BEFORE UPDATE ON public.contract_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_contract_templates_company_id ON public.contract_templates (company_id);
CREATE INDEX IF NOT EXISTS idx_contract_templates_company_status ON public.contract_templates (company_id, status);
CREATE INDEX IF NOT EXISTS idx_contract_templates_company_category ON public.contract_templates (company_id, category);

-- ----------------------------------------------------------------------------
-- 2. Contratos: contracts (§6.2)
--    `status` arranca en 'draft'. Un borrador NUNCA pasa a 'active' sin
--    confirmación explícita: la aplicación exige confirmar la activación
--    y registra quién aprobó y cuándo (approved_by / approved_at).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  template_id uuid REFERENCES public.contract_templates (id),
  template_version integer,
  property_id uuid REFERENCES public.properties (id),
  owner_id uuid REFERENCES public.contacts (id),
  client_id uuid REFERENCES public.contacts (id),
  broker_id uuid REFERENCES public.brokers (id),
  -- SIN FK hasta la Etapa 7 (ver encabezado, punto 3).
  rental_contract_id uuid,
  title text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  status contract_status NOT NULL DEFAULT 'draft',
  signed_at timestamptz,
  pdf_storage_path text,
  signed_pdf_storage_path text,
  -- Ampliación documentada (ver encabezado, punto 2): aprobación que
  -- habilita el paso de borrador a vigente.
  approved_by uuid REFERENCES public.profiles (id),
  approved_at timestamptz,
  created_by uuid REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_contracts_updated_at ON public.contracts;
CREATE TRIGGER trg_contracts_updated_at
  BEFORE UPDATE ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Índices (§21 del modelo): company_id y cada FK, más (company_id, status).
CREATE INDEX IF NOT EXISTS idx_contracts_company_id ON public.contracts (company_id);
CREATE INDEX IF NOT EXISTS idx_contracts_company_status ON public.contracts (company_id, status);
CREATE INDEX IF NOT EXISTS idx_contracts_template_id ON public.contracts (template_id);
CREATE INDEX IF NOT EXISTS idx_contracts_property_id ON public.contracts (property_id);
CREATE INDEX IF NOT EXISTS idx_contracts_owner_id ON public.contracts (owner_id);
CREATE INDEX IF NOT EXISTS idx_contracts_client_id ON public.contracts (client_id);
CREATE INDEX IF NOT EXISTS idx_contracts_broker_id ON public.contracts (broker_id);
CREATE INDEX IF NOT EXISTS idx_contracts_rental_contract_id ON public.contracts (rental_contract_id);
CREATE INDEX IF NOT EXISTS idx_contracts_created_by ON public.contracts (created_by) WHERE created_by IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. Versiones del contrato: contract_versions (§6.3)
--    Cada regeneración del PDF crea una versión nueva e inmutable con su
--    instantánea de `contracts.data` y su propio PDF. Las versiones
--    anteriores se conservan.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contract_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  contract_id uuid NOT NULL REFERENCES public.contracts (id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  data jsonb NOT NULL,
  pdf_storage_path text,
  signature_status signature_status NOT NULL DEFAULT 'pending',
  created_by uuid REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_contract_versions_contract_number UNIQUE (contract_id, version_number)
);

DROP TRIGGER IF EXISTS trg_contract_versions_updated_at ON public.contract_versions;
CREATE TRIGGER trg_contract_versions_updated_at
  BEFORE UPDATE ON public.contract_versions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_contract_versions_company_id ON public.contract_versions (company_id);
CREATE INDEX IF NOT EXISTS idx_contract_versions_contract_id ON public.contract_versions (contract_id);
CREATE INDEX IF NOT EXISTS idx_contract_versions_contract_number ON public.contract_versions (contract_id, version_number);

-- ----------------------------------------------------------------------------
-- 4. Row Level Security (RLS) — aislamiento por tenant, patrón de 001
-- ----------------------------------------------------------------------------
ALTER TABLE public.contract_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contract_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS contract_templates_tenant_isolation ON public.contract_templates;
CREATE POLICY contract_templates_tenant_isolation ON public.contract_templates
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS contracts_tenant_isolation ON public.contracts;
CREATE POLICY contracts_tenant_isolation ON public.contracts
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS contract_versions_tenant_isolation ON public.contract_versions;
CREATE POLICY contract_versions_tenant_isolation ON public.contract_versions
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- ============================================================================
-- Fin de la migración 006.
-- Próxima migración (Etapa 7): alquileres, cobros, recibos y liquidaciones
-- (rental_contracts, rent_charges, rent_payments, rent_receipts,
-- owner_settlements) + FK contracts.rental_contract_id -> rental_contracts.
-- ============================================================================
