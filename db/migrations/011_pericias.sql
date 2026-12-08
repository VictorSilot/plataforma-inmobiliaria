-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 011: pericias judiciales
-- Etapa 11: Pericias judiciales.
--
-- Crea, exactamente según docs/modelo-de-datos.md:
--   §13.1 public.judicial_cases    (expedientes de pericia judicial)
--   §13.2 public.case_questions    (quesitos del proceso)
--   §13.3 public.case_proceedings  (andamientos del proceso)
--   §13.4 public.case_diligences   (diligencias de la pericia)
--
-- Enums del modelo §2 usados aquí: case_status, case_role,
-- question_status, proceeding_type, diligence_status, diligence_type y
-- financial_status (este último lo usa judicial_cases.fees_status; la
-- Etapa 12 reutiliza el mismo tipo para financial_transactions — se
-- crea aquí con el patrón DO $$ ... EXCEPTION WHEN duplicate_object,
-- así que una redefinición posterior no rompe nada).
--
-- Extensiones documentadas respecto al modelo §13 (exigidas por la
-- ficha de la Etapa 11 del plan de ejecución; mismo precedente que la
-- Etapa 6, que añadió approved_by/approved_at a contracts, y que las
-- Etapas 8 y 9):
--   1. judicial_cases.laudo_status (laudo_status: 'draft' |
--      'under_review' | 'approved' | 'delivered'), laudo_approved_by y
--      laudo_approved_at: el laudo es SIEMPRE un borrador hasta que el
--      perito lo revisa y lo aprueba en la aplicación. Sin un estado
--      explícito no se puede registrar esa aprobación ni impedir que un
--      borrador se entregue como definitivo. El PDF generado lleva la
--      marca BORRADOR mientras laudo_status no sea 'approved' (ver
--      src/features/pericias/services/laudo.ts).
--   2. judicial_cases.laudo_draft (jsonb, DEFAULT '{}'): secciones del
--      laudo redactadas por el perito (introducción, metodología,
--      conclusión, aclaraciones). Son texto escrito por un humano; la
--      plataforma NUNCA redacta conclusiones técnicas por sí misma: si
--      una sección está vacía, el PDF dice que está pendiente de
--      redacción por el perito.
--   3. case_proceedings.deadline_resolved_at y deadline_resolved_by:
--      un plazo deja de figurar como vencido cuando se atiende (se
--      registra el andamiento que lo cumple). Sin esta marca, todo plazo
--      pasado seguiría apareciendo como "Vencido" para siempre en el
--      calendario procesal. Solo se usa cuando la proceeding tiene
--      deadline_at.
--
-- Reglas de integridad (además del modelo):
--   * judicial_cases: UNIQUE (company_id, case_number).
--   * Un expediente judicial NUNCA se mezcla con las evaluaciones
--     comerciales (valuations, Etapa 10): son tablas distintas y las
--     consultas de este módulo solo leen judicial_cases (ver
--     services/cases.ts y tests/features/pericias/cases.test.ts).
--   * Los honorarios (fees_value / fees_status) son solo los valores
--     que el usuario introduce; la plataforma no inventa honorarios ni
--     calcula valores por defecto.
--
-- Sin secretos: este archivo no contiene contraseñas, claves ni tokens.
-- Idempotente en lo razonable: tablas con IF NOT EXISTS, políticas con
-- DROP POLICY IF EXISTS, triggers con DROP TRIGGER IF EXISTS.
-- Ejecutar después de 001, 002, 003 y 005 (depende de companies,
-- profiles, contacts, properties y brokers).
-- Row Level Security (RLS): activado en las 4 tablas, con políticas de
-- aislamiento por tenant (company_id) siguiendo el patrón de 001/009.
-- El endurecimiento por rol se revisa en la Etapa 15.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums (modelo §2; solo los usados por las tablas de esta migración)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE case_status AS ENUM ('active', 'suspended', 'archived', 'closed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE case_role AS ENUM ('plaintiff', 'defendant', 'expert', 'assistant', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE question_status AS ENUM ('pending', 'answered', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE proceeding_type AS ENUM ('hearing', 'filing', 'decision', 'deadline', 'expert_report', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE diligence_status AS ENUM ('scheduled', 'done', 'cancelled', 'pending');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE diligence_type AS ENUM ('inspection', 'measurement', 'photo', 'interview', 'document_collection', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE financial_status AS ENUM ('pending', 'paid', 'partially_paid', 'overdue', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Extensión documentada (ver encabezado, punto 1): estado del laudo.
DO $$ BEGIN
  CREATE TYPE laudo_status AS ENUM ('draft', 'under_review', 'approved', 'delivered');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Expedientes de pericia judicial: judicial_cases (§13.1)
--    El flujo de estados en la interfaz es:
--      active (activo) -> suspended (suspendido) -> active
--      active / suspended -> closed (cerrado) -> archived (archivado)
--      active -> archived | cancelled (cancelado)
--    Las transiciones inválidas se rechazan en la aplicación (ver
--    services/cases.ts, CASE_STATUS_TRANSITIONS); no hay borrado
--    físico de expedientes (modelo §1.1).
--    Las partes y los abogados son contacts (perfil `lawyer` donde
--    corresponda); no se crea una tabla de partes separada (§13.1).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.judicial_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  case_number varchar(50) NOT NULL,
  court text,
  vara text,
  comarca text,
  plaintiff_id uuid REFERENCES public.contacts (id),
  defendant_id uuid REFERENCES public.contacts (id),
  plaintiff_lawyer_id uuid REFERENCES public.contacts (id),
  defendant_lawyer_id uuid REFERENCES public.contacts (id),
  expert_id uuid REFERENCES public.brokers (id),
  appointment_date date,
  object text NOT NULL,
  fees_value numeric(14, 2),
  fees_status financial_status,
  report_storage_path text,
  status case_status NOT NULL DEFAULT 'active',
  -- Extensión documentada (puntos 1 y 2): estado y borrador del laudo.
  laudo_status laudo_status NOT NULL DEFAULT 'draft',
  laudo_approved_by uuid REFERENCES public.profiles (id),
  laudo_approved_at timestamptz,
  laudo_draft jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_judicial_cases_company_case_number UNIQUE (company_id, case_number)
);

DROP TRIGGER IF EXISTS trg_judicial_cases_updated_at ON public.judicial_cases;
CREATE TRIGGER trg_judicial_cases_updated_at
  BEFORE UPDATE ON public.judicial_cases
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_judicial_cases_company_id ON public.judicial_cases (company_id);
CREATE INDEX IF NOT EXISTS idx_judicial_cases_company_case_number ON public.judicial_cases (company_id, case_number);
CREATE INDEX IF NOT EXISTS idx_judicial_cases_company_status ON public.judicial_cases (company_id, status);
CREATE INDEX IF NOT EXISTS idx_judicial_cases_plaintiff_id ON public.judicial_cases (plaintiff_id);
CREATE INDEX IF NOT EXISTS idx_judicial_cases_defendant_id ON public.judicial_cases (defendant_id);
CREATE INDEX IF NOT EXISTS idx_judicial_cases_plaintiff_lawyer_id ON public.judicial_cases (plaintiff_lawyer_id);
CREATE INDEX IF NOT EXISTS idx_judicial_cases_defendant_lawyer_id ON public.judicial_cases (defendant_lawyer_id);
CREATE INDEX IF NOT EXISTS idx_judicial_cases_expert_id ON public.judicial_cases (expert_id);

-- ----------------------------------------------------------------------------
-- 2. Quesitos (preguntas) del proceso: case_questions (§13.2)
--    asked_by indica quién formuló el quesito (parte demandante,
--    demandada, perito, asistente u otro). answer_text solo lo escribe
--    el perito; la plataforma no redacta respuestas por sí misma.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.case_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  judicial_case_id uuid NOT NULL REFERENCES public.judicial_cases (id) ON DELETE CASCADE,
  asked_by case_role NOT NULL,
  question_text text NOT NULL,
  answer_text text,
  status question_status NOT NULL DEFAULT 'pending',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_case_questions_updated_at ON public.case_questions;
CREATE TRIGGER trg_case_questions_updated_at
  BEFORE UPDATE ON public.case_questions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_case_questions_company_id ON public.case_questions (company_id);
CREATE INDEX IF NOT EXISTS idx_case_questions_judicial_case_id ON public.case_questions (judicial_case_id);
CREATE INDEX IF NOT EXISTS idx_case_questions_case_sort_order ON public.case_questions (judicial_case_id, sort_order);

-- ----------------------------------------------------------------------------
-- 3. Andamientos del proceso: case_proceedings (§13.3)
--    deadline_at es el plazo asociado al andamiento, si lo hay. El
--    calendario procesal lista los andamientos con deadline_at,
--    ordenados por vencimiento; un plazo está vencido cuando
--    deadline_at ya pasó y deadline_resolved_at es nulo (extensión
--    documentada, punto 3). document_storage_path guarda la ruta del
--    documento del proceso en el bucket `case-documents` ("pendiente/…"
--    si el archivo aún no llegó a Storage, mismo patrón que las fotos
--    de la Etapa 4).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.case_proceedings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  judicial_case_id uuid NOT NULL REFERENCES public.judicial_cases (id) ON DELETE CASCADE,
  type proceeding_type NOT NULL,
  description text NOT NULL,
  occurred_at timestamptz NOT NULL,
  deadline_at timestamptz,
  document_storage_path text,
  created_by uuid REFERENCES public.profiles (id),
  -- Extensión documentada (punto 3): cuándo y quién atendió el plazo.
  deadline_resolved_at timestamptz,
  deadline_resolved_by uuid REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_case_proceedings_updated_at ON public.case_proceedings;
CREATE TRIGGER trg_case_proceedings_updated_at
  BEFORE UPDATE ON public.case_proceedings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_case_proceedings_company_id ON public.case_proceedings (company_id);
CREATE INDEX IF NOT EXISTS idx_case_proceedings_judicial_case_id ON public.case_proceedings (judicial_case_id);
CREATE INDEX IF NOT EXISTS idx_case_proceedings_company_deadline ON public.case_proceedings (company_id, deadline_at);
CREATE INDEX IF NOT EXISTS idx_case_proceedings_created_by ON public.case_proceedings (created_by);

-- ----------------------------------------------------------------------------
-- 4. Diligencias: case_diligences (§13.4)
--    La diligencia queda registrada en el historial del expediente
--    (andamientos + diligencias ordenados por fecha, ver
--    services/proceedings.ts, listCaseHistory). property_id es el
--    inmueble objeto de la diligencia, cuando aplica.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.case_diligences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  judicial_case_id uuid NOT NULL REFERENCES public.judicial_cases (id) ON DELETE CASCADE,
  type diligence_type NOT NULL,
  description text,
  scheduled_at timestamptz,
  done_at timestamptz,
  status diligence_status NOT NULL DEFAULT 'scheduled',
  property_id uuid REFERENCES public.properties (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_case_diligences_updated_at ON public.case_diligences;
CREATE TRIGGER trg_case_diligences_updated_at
  BEFORE UPDATE ON public.case_diligences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_case_diligences_company_id ON public.case_diligences (company_id);
CREATE INDEX IF NOT EXISTS idx_case_diligences_judicial_case_id ON public.case_diligences (judicial_case_id);
CREATE INDEX IF NOT EXISTS idx_case_diligences_property_id ON public.case_diligences (property_id);
CREATE INDEX IF NOT EXISTS idx_case_diligences_company_scheduled ON public.case_diligences (company_id, scheduled_at);

-- ----------------------------------------------------------------------------
-- 5. Row Level Security (RLS) — aislamiento por tenant, patrón de 001/009
-- ----------------------------------------------------------------------------
ALTER TABLE public.judicial_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.case_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.case_proceedings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.case_diligences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS judicial_cases_tenant_isolation ON public.judicial_cases;
CREATE POLICY judicial_cases_tenant_isolation ON public.judicial_cases
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS case_questions_tenant_isolation ON public.case_questions;
CREATE POLICY case_questions_tenant_isolation ON public.case_questions
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS case_proceedings_tenant_isolation ON public.case_proceedings;
CREATE POLICY case_proceedings_tenant_isolation ON public.case_proceedings
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS case_diligences_tenant_isolation ON public.case_diligences;
CREATE POLICY case_diligences_tenant_isolation ON public.case_diligences
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- ============================================================================
-- Fin de la migración 011.
-- Próxima migración (Etapa 12): finanzas (accounts, financial_transactions,
-- financial_categories, monthly_results). Nota: financial_status ya se
-- creó en esta migración (lo exige judicial_cases.fees_status); la
-- Etapa 12 debe reutilizarlo, no recrearlo.
-- Pendiente fuera de la base: crear el bucket privado `case-documents`
-- en el proyecto de Supabase para los documentos del proceso y el laudo
-- (las migraciones no pueden crearlo). Sin el bucket, la subida degrada
-- con gracia a "pendiente/<archivo>" (ver services/documents.ts).
-- ============================================================================
