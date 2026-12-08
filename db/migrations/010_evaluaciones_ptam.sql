-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 010: evaluaciones
-- inmobiliarias y PTAM
-- Etapa 10: Evaluaciones inmobiliarias y PTAM.
--
-- Crea, exactamente según docs/modelo-de-datos.md:
--   §12.1 public.valuations      (evaluaciones / tasaciones)
--   §12.2 public.comparables     (inmuebles comparables, con fuente)
--   §12.3 public.valuation_items (memoria de cálculo de la tasación)
--
-- Enums del modelo §2 usados aquí: valuation_purpose,
-- valuation_method, valuation_status, comparable_source. Las
-- migraciones 001–009 no los definían, así que se crean aquí.
--
-- Extensión documentada respecto al modelo §12 (exigida por la ficha
-- de la Etapa 10 del plan de ejecución; mismo precedente que las
-- etapas 6 y 9, que añadieron approved_by/approved_at):
--   1. valuations.approved_by / approved_at: el PTAM es BORRADOR
--      hasta que un profesional cualificado lo revisa y lo aprueba
--      dentro de la aplicación; quedan registrados quién aprobó y
--      cuándo. La IA nunca aprueba y la aplicación nunca presenta un
--      borrador como final. El estado del PTAM se deriva de estas
--      columnas: approved_at IS NULL => BORRADOR; aprobado en otro
--      caso. Si el valor concluido cambia después de aprobar, la
--      aplicación limpia la aprobación (hay que volver a aprobar).
--
-- Reglas de integridad (además del modelo):
--   * comparables.source es NOT NULL en el modelo: un comparable sin
--     fuente no puede existir en la base y, por tanto, nunca puede
--     entrar en el cálculo. La aplicación lo refuerza antes de
--     calcular (services/calculation.ts) y la interfaz lo bloquea.
--   * valuation_items.factor es el factor de ajuste derivado del
--     ajuste en R$ que introduce el usuario: factor =
--     adjusted_value / value (1.0000 = sin ajuste). adjusted_value es
--     el valor autorizado de la línea; el promedio de los
--     adjusted_value es el valor estimado (ver services/calculation.ts).
--     Método provisional hasta que Victor confirme el suyo (decisión
--     10 del plan, pendiente): promedio simple de los valores
--     ajustados, sin ponderación inventada. La función de cálculo es
--     un módulo puro aislado para poder sustituirla.
--   * valuations.property_id es NULLABLE en el modelo (§12.1): una
--     evaluación puede registrarse antes de vincular el inmueble.
--   * comparables.valuation_id es NULLABLE en el modelo (§12.2):
--     NULL significa comparable de la biblioteca general (sin
--     evaluación asignada); con valor, comparable vinculado a esa
--     evaluación. Borrado en cascada solo desde valuations.
--
-- Sin secretos: este archivo no contiene contraseñas, claves ni tokens.
-- Idempotente en lo razonable: tablas con IF NOT EXISTS, políticas con
-- DROP POLICY IF EXISTS, triggers con DROP TRIGGER IF EXISTS.
-- Ejecutar después de 001, 002, 004 y 005 (depende de companies,
-- profiles, contacts, properties y brokers).
-- Row Level Security (RLS): activado en las 3 tablas, con políticas de
-- aislamiento por tenant (company_id) siguiendo el patrón de 001/009.
-- El endurecimiento por rol se revisa en la Etapa 15.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums (modelo §2; solo los usados por las tablas de esta migración)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE valuation_purpose AS ENUM ('sale', 'purchase', 'rent', 'judicial', 'financing', 'insurance', 'inventory', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE valuation_method AS ENUM ('comparative', 'income', 'cost', 'mixed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE valuation_status AS ENUM ('requested', 'in_progress', 'done', 'delivered', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE comparable_source AS ENUM ('portal', 'internal', 'registry', 'broker', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Evaluaciones: valuations (§12.1)
--    Ciclo de estados en la interfaz:
--      requested (solicitada) -> in_progress (en curso) -> done
--      (concluida: valor estimado calculado) -> delivered (entregada)
--    y cancelled (cancelada). El PTAM es BORRADOR mientras
--    approved_at sea NULL, aunque el estado sea 'done'; solo pasa a
--    PTAM aprobado cuando un profesional lo aprueba en la aplicación.
--    'delivered' exige aprobación previa (la aplicación lo impone).
--    conclusion_value es el valor concluido por el evaluador; al
--    guardar el cálculo se fija igual al valor estimado, y el
--    evaluador puede ajustarlo con fundamentación (conclusion_notes).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.valuations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  property_id uuid REFERENCES public.properties (id),
  requester_id uuid NOT NULL REFERENCES public.contacts (id),
  appraiser_id uuid REFERENCES public.brokers (id),
  purpose valuation_purpose NOT NULL,
  method valuation_method NOT NULL DEFAULT 'comparative',
  market_data jsonb NOT NULL DEFAULT '{}',
  conclusion_value numeric(14, 2),
  conclusion_notes text,
  status valuation_status NOT NULL DEFAULT 'requested',
  pdf_storage_path text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  -- Extensión documentada (punto 1): aprobación del PTAM. Sin
  -- aprobación no hay PTAM final: el documento generado es BORRADOR.
  approved_by uuid REFERENCES public.profiles (id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_valuations_updated_at ON public.valuations;
CREATE TRIGGER trg_valuations_updated_at
  BEFORE UPDATE ON public.valuations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_valuations_company_id ON public.valuations (company_id);
CREATE INDEX IF NOT EXISTS idx_valuations_property_id ON public.valuations (property_id);
CREATE INDEX IF NOT EXISTS idx_valuations_requester_id ON public.valuations (requester_id);
CREATE INDEX IF NOT EXISTS idx_valuations_appraiser_id ON public.valuations (appraiser_id);
CREATE INDEX IF NOT EXISTS idx_valuations_company_status ON public.valuations (company_id, status);
CREATE INDEX IF NOT EXISTS idx_valuations_company_property ON public.valuations (company_id, property_id);

-- ----------------------------------------------------------------------------
-- 2. Comparables: comparables (§12.2)
--    Filtrables por barrio, tipo, área, dormitorios, estado, valor y
--    fecha (índices §21). source es NOT NULL: cada comparable registra
--    de dónde sale su valor (portal, base propia, registro, corretor
--    u otro). source_url y notes guardan el detalle de la fuente.
--    value_per_m2 lo calcula la aplicación al crear/editar el
--    comparable cuando hay área (value / built_area_m2, o total si no
--    hay construida); nunca se inventa.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.comparables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  valuation_id uuid REFERENCES public.valuations (id) ON DELETE CASCADE,
  property_id uuid REFERENCES public.properties (id),
  source comparable_source NOT NULL,
  address_neighborhood text,
  address_city text,
  type property_type,
  total_area_m2 numeric(10, 2),
  built_area_m2 numeric(10, 2),
  bedrooms smallint,
  condition property_condition,
  value numeric(14, 2) NOT NULL,
  value_per_m2 numeric(14, 2),
  reference_date date,
  source_url text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_comparables_updated_at ON public.comparables;
CREATE TRIGGER trg_comparables_updated_at
  BEFORE UPDATE ON public.comparables
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_comparables_company_id ON public.comparables (company_id);
CREATE INDEX IF NOT EXISTS idx_comparables_valuation_id ON public.comparables (valuation_id);
CREATE INDEX IF NOT EXISTS idx_comparables_property_id ON public.comparables (property_id);
CREATE INDEX IF NOT EXISTS idx_comparables_company_neighborhood ON public.comparables (company_id, address_neighborhood);
CREATE INDEX IF NOT EXISTS idx_comparables_company_type ON public.comparables (company_id, type);
CREATE INDEX IF NOT EXISTS idx_comparables_company_value ON public.comparables (company_id, value);
CREATE INDEX IF NOT EXISTS idx_comparables_company_reference_date ON public.comparables (company_id, reference_date);

-- ----------------------------------------------------------------------------
-- 3. Memoria de cálculo: valuation_items (§12.3)
--    Una línea por comparable usado en el cálculo, en el orden en que
--    el evaluador los presenta (sort_order). description registra el
--    motivo del ajuste en palabras del evaluador (p. ej. "Ajuste por
--    estado de conservación: -R$ 15.000,00"). factor es el factor de
--    ajuste derivado (adjusted_value / value, 4 decimales); el valor
--    estimado es el promedio de los adjusted_value.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.valuation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  valuation_id uuid NOT NULL REFERENCES public.valuations (id) ON DELETE CASCADE,
  comparable_id uuid REFERENCES public.comparables (id),
  description text NOT NULL,
  factor numeric(10, 4),
  adjusted_value numeric(14, 2),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_valuation_items_updated_at ON public.valuation_items;
CREATE TRIGGER trg_valuation_items_updated_at
  BEFORE UPDATE ON public.valuation_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_valuation_items_company_id ON public.valuation_items (company_id);
CREATE INDEX IF NOT EXISTS idx_valuation_items_valuation_id ON public.valuation_items (valuation_id);
CREATE INDEX IF NOT EXISTS idx_valuation_items_comparable_id ON public.valuation_items (comparable_id);

-- ----------------------------------------------------------------------------
-- 4. Row Level Security (RLS) — aislamiento por tenant, patrón de 001/009
-- ----------------------------------------------------------------------------
ALTER TABLE public.valuations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comparables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.valuation_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS valuations_tenant_isolation ON public.valuations;
CREATE POLICY valuations_tenant_isolation ON public.valuations
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS comparables_tenant_isolation ON public.comparables;
CREATE POLICY comparables_tenant_isolation ON public.comparables
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS valuation_items_tenant_isolation ON public.valuation_items;
CREATE POLICY valuation_items_tenant_isolation ON public.valuation_items
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- ============================================================================
-- Fin de la migración 010.
-- Próxima migración (Etapa 11): pericias judiciales (judicial_cases,
-- case_questions, case_proceedings, case_diligences). La Etapa 11
-- reutiliza valuations como base técnica de la pericia.
-- Pendiente fuera de la base: crear el bucket privado
-- `valuation-documents` en el proyecto de Supabase para archivar el
-- PTAM en PDF (la aplicación genera el PDF y ofrece la descarga; el
-- archivo en Storage con pdf_storage_path llega con el endurecimiento
-- de la Etapa 15, como en las etapas 6–9).
-- Pendiente de Victor (decisión 10 del plan): confirmar el método de
-- ponderación de comparables y la estructura del PTAM que usa hoy.
-- Hasta entonces, el cálculo es el promedio simple de los valores
-- ajustados (services/calculation.ts, módulo puro sustituible).
-- ============================================================================
