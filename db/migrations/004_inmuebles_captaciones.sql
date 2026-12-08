-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 004: Inmuebles y captaciones
-- (Etapa 4)
--
-- Esta migración crea SOLO la tabla `property_history` (modelo de datos
-- §5.3). Las tablas `properties`, `property_media` y `captures` ya existen
-- en la migración 001 y NO se recrean aquí.
--
-- Nota sobre `captures.broker_id`: sigue siendo un uuid sin FK. La FK a
-- `brokers(id)` llega con la migración 005, que crea la tabla `brokers`
-- (ver STAGE_LOG, Etapa 1). Hasta entonces la aplicación valida en
-- código que el id guardado corresponde a un usuario de la empresa con
-- el rol `corredor`.
--
-- Depende de: 001 (tablas, enums, función set_updated_at() y
-- current_company_id()).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- property_history — §5.3 del modelo de datos.
-- Registro de cambios relevantes del inmueble (precio, estado,
-- propietario). Complementa a audit_log con lectura de negocio.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.property_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  property_id uuid NOT NULL REFERENCES public.properties (id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles (id),
  event_type text NOT NULL CHECK (event_type IN ('price_change', 'status_change', 'owner_change', 'note', 'other')),
  description text NOT NULL,
  old_value text,
  new_value text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_property_history_updated_at ON public.property_history;
CREATE TRIGGER trg_property_history_updated_at
  BEFORE UPDATE ON public.property_history
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Índices (§21: índice en cada company_id, en cada FK y en las columnas
-- de filtro/orden habituales). El historial se lista por inmueble y en
-- orden cronológico inverso.
CREATE INDEX IF NOT EXISTS idx_property_history_company_id ON public.property_history (company_id);
CREATE INDEX IF NOT EXISTS idx_property_history_property_id ON public.property_history (property_id);
CREATE INDEX IF NOT EXISTS idx_property_history_property_occurred ON public.property_history (property_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_property_history_user_id ON public.property_history (user_id) WHERE user_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- RLS: aislamiento por empresa, mismo patrón que la migración 001.
-- ----------------------------------------------------------------------------
ALTER TABLE public.property_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS property_history_tenant_isolation ON public.property_history;
CREATE POLICY property_history_tenant_isolation ON public.property_history
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- ============================================================================
-- Fin de la migración 004.
-- ============================================================================
