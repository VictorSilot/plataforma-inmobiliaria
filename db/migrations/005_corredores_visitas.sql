-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 005: corredores y visitas
-- Etapa 5: gestión de corredores y visitas.
--
-- Crea, exactamente según docs/modelo-de-datos.md:
--   §11.1  public.brokers  (corretores; las comisiones y las reglas de
--          comisión de §11.2 y §11.3 pertenecen a la Etapa 7 y NO se
--          crean aquí)
--   §7.1   public.visits   (visitas a inmuebles)
--
-- Además añade las dos claves foráneas diferidas de la Etapa 1:
--   contacts.responsible_broker_id -> brokers(id)
--   captures.broker_id             -> brokers(id)
-- (ver la sección 4 más abajo: se añaden solo si los datos existentes
-- lo permiten; si hay valores huérfanos, se deja un aviso y un TODO).
--
-- Ampliación documentada respecto al modelo (§11.1 no la contempla):
--   brokers.documents (jsonb): metadatos de los documentos profesionales
--   del corredor (tipo, nombre de archivo y ruta en Supabase Storage).
--   Solo metadatos: el binario vive en Storage, nunca en la base
--   (§1.1 del modelo). Sin esta columna la ficha no podría registrar
--   qué documentos profesionales entregó cada corredor.
--
-- Notas:
-- * Idempotente en lo razonable: enums y tablas con IF NOT EXISTS /
--   bloques DO con EXCEPTION WHEN duplicate_object; políticas con
--   DROP POLICY IF EXISTS; trigger updated_at con DROP TRIGGER IF EXISTS.
-- * Sin secretos: este archivo no contiene contraseñas, claves ni tokens.
-- * Ejecutar después de 001 y 002, en Supabase (SQL Editor) o con psql
--   contra PostgreSQL 15+. No depende de las migraciones 003 ni 004:
--   solo referencia tablas creadas en 001 (companies, profiles,
--   contacts, properties, captures).
-- * Row Level Security (RLS): activado en ambas tablas, con políticas
--   de aislamiento por tenant (company_id) siguiendo el patrón de 001.
--   El endurecimiento por rol (qué puede hacer cada rol) sigue el
--   criterio de la Etapa 2 y se revisa en la Etapa 15.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums (modelo §2; solo los usados por las tablas de esta migración)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE broker_status AS ENUM ('active', 'inactive', 'suspended');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE visit_status AS ENUM ('scheduled', 'confirmed', 'done', 'cancelled', 'no_show', 'rescheduled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE visit_outcome AS ENUM ('interested', 'not_interested', 'proposal', 'undecided', 'no_answer');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE visit_interest_level AS ENUM ('low', 'medium', 'high');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Corretores: brokers (§11.1)
--    Un corretor es un usuario (profiles) con CRECI. No todo usuario es
--    corretor. UNIQUE (company_id, user_id): un usuario es corretor una
--    sola vez por empresa. UNIQUE (company_id, creci, creci_state): un
--    CRECI no se repite dentro de la empresa.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brokers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  user_id uuid NOT NULL REFERENCES public.profiles (id),
  creci varchar(20) NOT NULL,
  creci_state varchar(2) NOT NULL DEFAULT 'MS',
  specialties text[] NOT NULL DEFAULT '{}'::text[],
  status broker_status NOT NULL DEFAULT 'active',
  hired_at date,
  -- Metadatos de documentos profesionales (ver encabezado): lista de
  -- objetos {document_type, file_name, storage_path, verified_at}.
  -- document_type: 'creci_card' | 'diploma' | 'rg' | 'cpf' | 'other'.
  documents jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_brokers_company_user UNIQUE (company_id, user_id),
  CONSTRAINT uq_brokers_company_creci UNIQUE (company_id, creci, creci_state)
);

DROP TRIGGER IF EXISTS trg_brokers_updated_at ON public.brokers;
CREATE TRIGGER trg_brokers_updated_at
  BEFORE UPDATE ON public.brokers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_brokers_company_id ON public.brokers (company_id);
CREATE INDEX IF NOT EXISTS idx_brokers_user_id ON public.brokers (user_id);
CREATE INDEX IF NOT EXISTS idx_brokers_company_status ON public.brokers (company_id, status);

-- ----------------------------------------------------------------------------
-- 2. Visitas: visits (§7.1)
--    NOTA sobre el estado inicial: el modelo (§2 y §7.1) define el enum
--    visit_status como scheduled | confirmed | done | cancelled |
--    no_show | rescheduled, con DEFAULT 'scheduled'. No existe un estado
--    'requested' en el modelo: una visita se crea como 'scheduled'
--    (agendada) y se confirma con 'confirmed'. La ficha de la Etapa 5
--    del plan de ejecución menciona "requested" en texto, pero la
--    referencia canónica es el modelo de datos y es la que se aplica.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  property_id uuid NOT NULL REFERENCES public.properties (id),
  client_id uuid NOT NULL REFERENCES public.contacts (id),
  broker_id uuid NOT NULL REFERENCES public.brokers (id),
  scheduled_at timestamptz NOT NULL,
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes > 0),
  status visit_status NOT NULL DEFAULT 'scheduled',
  outcome visit_outcome,
  interest_level visit_interest_level,
  proposal_value numeric(14, 2),
  feedback text,
  next_action text,
  next_action_at timestamptz,
  created_by uuid REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_visits_updated_at ON public.visits;
CREATE TRIGGER trg_visits_updated_at
  BEFORE UPDATE ON public.visits
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Índices (§21 del modelo): (company_id, scheduled_at) y
-- (broker_id, scheduled_at), más company_id y cada FK.
CREATE INDEX IF NOT EXISTS idx_visits_company_id ON public.visits (company_id);
CREATE INDEX IF NOT EXISTS idx_visits_company_scheduled_at ON public.visits (company_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_visits_broker_scheduled_at ON public.visits (broker_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_visits_property_id ON public.visits (property_id);
CREATE INDEX IF NOT EXISTS idx_visits_client_id ON public.visits (client_id);
CREATE INDEX IF NOT EXISTS idx_visits_broker_id ON public.visits (broker_id);
CREATE INDEX IF NOT EXISTS idx_visits_created_by ON public.visits (created_by) WHERE created_by IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. Row Level Security (RLS) — aislamiento por tenant, patrón de 001
-- ----------------------------------------------------------------------------
ALTER TABLE public.brokers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS brokers_tenant_isolation ON public.brokers;
CREATE POLICY brokers_tenant_isolation ON public.brokers
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS visits_tenant_isolation ON public.visits;
CREATE POLICY visits_tenant_isolation ON public.visits
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- ----------------------------------------------------------------------------
-- 4. Claves foráneas diferidas de la Etapa 1
--    La migración 001 dejó estas dos columnas como uuid sin FK porque la
--    tabla brokers aún no existía. Se añaden ahora, pero SOLO si los
--    datos existentes lo permiten: si hay valores que no apuntan a un
--    broker, la FK se omite y se emite un aviso (RAISE NOTICE) en lugar
--    de romper la migración.
--
--    TODO (migración de datos, etapa posterior): si alguna de las dos FK
--    quedó pendiente por valores huérfanos, hay que mapear esos valores
--    a registros de brokers antes de añadir la FK:
--      * captures.broker_id: el formulario de captación de la Etapa 4
--        guardó identificadores de PERFIL (profiles.id), no de broker.
--        Cada captación necesita su broker correspondiente
--        (brokers.user_id = captures.broker_id) antes de poder añadir
--        la FK; las captaciones sin usuario con registro de broker
--        quedan bloqueando la FK.
--      * contacts.responsible_broker_id: la 001 permitía guardar ahí
--        un identificador de perfil o dejarlo nulo. Los valores que
--        sean perfiles sin registro de broker también bloquean la FK.
--    Verificar con:
--      SELECT * FROM contacts c WHERE c.responsible_broker_id IS NOT NULL
--        AND NOT EXISTS (SELECT 1 FROM brokers b WHERE b.id = c.responsible_broker_id);
--      SELECT * FROM captures c
--        WHERE NOT EXISTS (SELECT 1 FROM brokers b WHERE b.id = c.broker_id);
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.contacts c
    WHERE c.responsible_broker_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.brokers b WHERE b.id = c.responsible_broker_id)
  ) THEN
    ALTER TABLE public.contacts
      ADD CONSTRAINT fk_contacts_responsible_broker
      FOREIGN KEY (responsible_broker_id) REFERENCES public.brokers (id);
  ELSE
    RAISE NOTICE 'Migración 005: FK contacts.responsible_broker_id -> brokers(id) NO añadida: hay valores que no apuntan a un broker. Ver TODO en la migración 005.';
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.captures c
    WHERE NOT EXISTS (SELECT 1 FROM public.brokers b WHERE b.id = c.broker_id)
  ) THEN
    ALTER TABLE public.captures
      ADD CONSTRAINT fk_captures_broker
      FOREIGN KEY (broker_id) REFERENCES public.brokers (id);
  ELSE
    RAISE NOTICE 'Migración 005: FK captures.broker_id -> brokers(id) NO añadida: hay captaciones cuyo broker_id no apunta a un broker (probablemente identificadores de perfil de la Etapa 4). Ver TODO en la migración 005.';
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================================
-- Fin de la migración 005.
-- Próxima migración (Etapa 6): contratos y documentos automáticos
-- (contract_templates, contracts, contract_versions).
-- ============================================================================
