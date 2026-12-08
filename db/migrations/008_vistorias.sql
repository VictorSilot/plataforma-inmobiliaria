-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 008: vistorias de entrada
-- y salida
-- Etapa 8: Vistorias de entrada y salida.
--
-- Crea, exactamente según docs/modelo-de-datos.md:
--   §9.1  public.inspections       (vistorias de entrada, salida y periódicas)
--   §9.2  public.inspection_items  (ítems del checklist por ambiente)
--
-- Extensiones documentadas (fuera del modelo §9, exigidas por la ficha
-- de la Etapa 8 del plan de ejecución, que pide "firma/confirmación de
-- las partes (registro de quién confirma y cuándo)" y distinguir daño
-- preexistente / desgaste normal / daño posterior SIN conclusiones
-- automáticas):
--   * inspections.confirmed_by_owner_name / confirmed_by_owner_at,
--     confirmed_by_tenant_name / confirmed_by_tenant_at y
--     confirmed_by_inspector_name / confirmed_by_inspector_at:
--     registro de confirmación por parte (nombre + fecha/hora). Es un
--     registro interno de aceptación, NO una firma electrónica
--     certificada (ver plan, Etapa 8: "Explícitamente NO incluido").
--   * inspection_items.comparison_note: nota HUMANA opcional sobre la
--     diferencia de un ítem respecto a la vistoria de entrada (p. ej.
--     "desgaste normal" o "daño posterior"). La plataforma NUNCA la
--     rellena sola: clasificar una diferencia exige juicio humano y la
--     nota queda vacía hasta que una persona la escriba. Tampoco hay
--     ninguna valoración de daños en dinero en esta etapa (eso es la
--     Etapa 9, como reparación/reembolso).
--
-- Notas:
-- * Enums: se crean con bloques DO con EXCEPTION WHEN duplicate_object,
--   como en la 005/007.
-- * inspection_items.photo_storage_paths es text[] con DEFAULT '{}'
--   (§9.2): las rutas de las fotos en Storage. Las fotos se suben al
--   bucket privado `inspection-photos` (debe crearse en el proyecto de
--   Supabase; las migraciones no pueden crearlo). Si la subida falla o
--   Storage no está configurado, la aplicación guarda el metadato con
--   la ruta `pendiente/<nombre-del-archivo>` (mismo patrón de
--   degradación de la Etapa 4, src/features/inmuebles/services/
--   photos.ts) y la foto debe volver a subirse cuando Storage esté
--   disponible. En la base solo se guarda la ruta, nunca el binario
--   (modelo §1.1).
-- * inspections.rental_contract_id -> rental_contracts(id) (tabla creada
--   en la migración 007, que ya existe cuando se aplica esta migración).
-- * Sin borrado físico: una vistoria se cancela cambiando su estado.
--   Los ítems se borran en cascada solo si se borra la vistoria (ON
--   DELETE CASCADE, §9.2).
-- * Idempotente en lo razonable: tablas con IF NOT EXISTS, políticas
--   con DROP POLICY IF EXISTS, triggers con DROP TRIGGER IF EXISTS.
-- * Sin secretos: este archivo no contiene contraseñas, claves ni tokens.
-- * Ejecutar después de 001, 002 y 007 (depende de companies, profiles,
--   properties y rental_contracts).
-- * Row Level Security (RLS): activado en las 2 tablas, con políticas
--   de aislamiento por tenant (company_id) siguiendo el patrón de 001.
--   El endurecimiento por rol se revisa en la Etapa 15.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums (modelo §2; solo los usados por las tablas de esta migración)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE inspection_type AS ENUM ('entry', 'exit', 'periodic');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE inspection_status AS ENUM ('scheduled', 'in_progress', 'done', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE item_condition AS ENUM ('new', 'excellent', 'good', 'regular', 'damaged', 'missing');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Vistorias: inspections (§9.1)
--    Una vistoria pertenece a un inmueble y, cuando corresponde, a un
--    contrato de alquiler. El tipo distingue entrada, salida y
--    periódica; la comparación entrada/salida se hace en la aplicación
--    ítem por ítem (ver src/features/vistorias/services/comparison.ts).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  property_id uuid NOT NULL REFERENCES public.properties (id),
  rental_contract_id uuid REFERENCES public.rental_contracts (id),
  type inspection_type NOT NULL,
  inspector_id uuid REFERENCES public.profiles (id),
  inspection_date timestamptz NOT NULL,
  status inspection_status NOT NULL DEFAULT 'scheduled',
  general_notes text,
  pdf_storage_path text,
  -- Confirmación de las partes (extensión documentada, ver encabezado):
  -- nombre de quien confirma y cuándo. NULL = aún no confirmada por
  -- esa parte. Solo la registra una persona; nunca se rellena sola.
  confirmed_by_owner_name text,
  confirmed_by_owner_at timestamptz,
  confirmed_by_tenant_name text,
  confirmed_by_tenant_at timestamptz,
  confirmed_by_inspector_name text,
  confirmed_by_inspector_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_inspections_updated_at ON public.inspections;
CREATE TRIGGER trg_inspections_updated_at
  BEFORE UPDATE ON public.inspections
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_inspections_company_id ON public.inspections (company_id);
CREATE INDEX IF NOT EXISTS idx_inspections_property_id ON public.inspections (property_id);
CREATE INDEX IF NOT EXISTS idx_inspections_rental_contract_id ON public.inspections (rental_contract_id);
CREATE INDEX IF NOT EXISTS idx_inspections_inspector_id ON public.inspections (inspector_id);
CREATE INDEX IF NOT EXISTS idx_inspections_company_type ON public.inspections (company_id, type);
CREATE INDEX IF NOT EXISTS idx_inspections_company_status ON public.inspections (company_id, status);
CREATE INDEX IF NOT EXISTS idx_inspections_company_date ON public.inspections (company_id, inspection_date);

-- ----------------------------------------------------------------------------
-- 2. Ítems de vistoria: inspection_items (§9.2)
--    Un ítem es un elemento de un ambiente (p. ej. ambiente "Cocina",
--    elemento "Grifo") con su estado y sus fotos. La comparación con la
--    vistoria de entrada se hace por (room, element) en la aplicación.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inspection_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  inspection_id uuid NOT NULL REFERENCES public.inspections (id) ON DELETE CASCADE,
  room text NOT NULL,
  element text NOT NULL,
  condition item_condition NOT NULL,
  description text,
  photo_storage_paths text[] NOT NULL DEFAULT '{}',
  -- Nota humana sobre la diferencia respecto a la vistoria de entrada
  -- (extensión documentada, ver encabezado). Solo la escribe una
  -- persona; la plataforma nunca la genera sola.
  comparison_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_inspection_items_updated_at ON public.inspection_items;
CREATE TRIGGER trg_inspection_items_updated_at
  BEFORE UPDATE ON public.inspection_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_inspection_items_company_id ON public.inspection_items (company_id);
CREATE INDEX IF NOT EXISTS idx_inspection_items_inspection_id ON public.inspection_items (inspection_id);
CREATE INDEX IF NOT EXISTS idx_inspection_items_inspection_room ON public.inspection_items (inspection_id, room);

-- ----------------------------------------------------------------------------
-- 3. Row Level Security (RLS) — aislamiento por tenant, patrón de 001
-- ----------------------------------------------------------------------------
ALTER TABLE public.inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspection_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS inspections_tenant_isolation ON public.inspections;
CREATE POLICY inspections_tenant_isolation ON public.inspections
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS inspection_items_tenant_isolation ON public.inspection_items;
CREATE POLICY inspection_items_tenant_isolation ON public.inspection_items
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- ============================================================================
-- Fin de la migración 008.
-- Próxima migración (Etapa 9): reparaciones, inversiones y reembolsos.
-- Pendiente externo: crear el bucket privado de Storage
-- `inspection-photos` en el proyecto de Supabase (las migraciones no
-- pueden crearlo). Sin el bucket, las fotos se guardan como metadato
-- `pendiente/<archivo>` y deben volver a subirse después.
-- ============================================================================
