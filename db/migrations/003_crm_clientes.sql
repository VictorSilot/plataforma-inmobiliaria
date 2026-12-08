-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 003: CRM (clientes)
-- Etapa 3 — CRM y gestión de clientes.
--
-- Crea SOLO las tablas de CRM que faltan del modelo de datos
-- (docs/modelo-de-datos.md §4.3–4.5):
--   * contact_documents    — documentos adjuntos de un contacto
--   * contact_interactions — historial de contacto (llamadas, mensajes,
--                            reuniones) con seguimiento a 30/60/90 días
--   * contact_tasks        — tareas de seguimiento de un contacto
--
-- contacts y contact_profiles YA existen en la migración 001 y NO se
-- recrean aquí. contacts.responsible_broker_id sigue siendo un uuid sin
-- FK: su FK a brokers(id) llega en la migración 005 (ver STAGE_LOG.md).
--
-- Crea también los enums interaction_type, interaction_channel,
-- task_status y task_priority, que la migración 001 no definió.
--
-- RLS: aislamiento por empresa (company_id = public.current_company_id()),
-- mismo patrón que la migración 001. Índices según modelo-de-datos §21.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums de CRM (no definidos en la migración 001)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE interaction_type AS ENUM ('call', 'whatsapp', 'email', 'meeting', 'visit', 'note', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE interaction_channel AS ENUM ('phone', 'whatsapp', 'email', 'in_person', 'portal');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE task_status AS ENUM ('pending', 'in_progress', 'done', 'cancelled', 'overdue');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE task_priority AS ENUM ('low', 'medium', 'high', 'urgent');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 4.3 CRM: contact_documents
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contact_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  contact_id uuid NOT NULL REFERENCES public.contacts (id) ON DELETE CASCADE,
  document_type text NOT NULL,
  file_name text NOT NULL,
  storage_path text NOT NULL,
  mime_type text,
  file_size_bytes bigint,
  verified_at timestamptz,
  verified_by uuid REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_contact_documents_updated_at ON public.contact_documents;
CREATE TRIGGER trg_contact_documents_updated_at
  BEFORE UPDATE ON public.contact_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_contact_documents_company_id ON public.contact_documents (company_id);
CREATE INDEX IF NOT EXISTS idx_contact_documents_contact_id ON public.contact_documents (contact_id);
CREATE INDEX IF NOT EXISTS idx_contact_documents_company_contact ON public.contact_documents (company_id, contact_id);

-- ----------------------------------------------------------------------------
-- 4.4 CRM: contact_interactions
-- next_contact_at / next_contact_reason implementan el seguimiento a
-- 30/60/90 días: la fecha se calcula en la aplicación al registrar la
-- interacción (ver src/features/clientes/services/interactions.ts).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contact_interactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  contact_id uuid NOT NULL REFERENCES public.contacts (id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles (id),
  type interaction_type NOT NULL,
  channel interaction_channel,
  subject text,
  notes text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  next_contact_at timestamptz,
  next_contact_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_contact_interactions_updated_at ON public.contact_interactions;
CREATE TRIGGER trg_contact_interactions_updated_at
  BEFORE UPDATE ON public.contact_interactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_contact_interactions_company_id ON public.contact_interactions (company_id);
CREATE INDEX IF NOT EXISTS idx_contact_interactions_contact_id ON public.contact_interactions (contact_id);
CREATE INDEX IF NOT EXISTS idx_contact_interactions_company_contact_occurred
  ON public.contact_interactions (company_id, contact_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_interactions_next_contact
  ON public.contact_interactions (company_id, next_contact_at) WHERE next_contact_at IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4.5 CRM: contact_tasks
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contact_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  contact_id uuid REFERENCES public.contacts (id) ON DELETE CASCADE,
  assigned_to uuid REFERENCES public.profiles (id),
  created_by uuid REFERENCES public.profiles (id),
  title text NOT NULL,
  description text,
  due_at timestamptz,
  priority task_priority NOT NULL DEFAULT 'medium',
  status task_status NOT NULL DEFAULT 'pending',
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_contact_tasks_updated_at ON public.contact_tasks;
CREATE TRIGGER trg_contact_tasks_updated_at
  BEFORE UPDATE ON public.contact_tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_contact_tasks_company_id ON public.contact_tasks (company_id);
CREATE INDEX IF NOT EXISTS idx_contact_tasks_contact_id ON public.contact_tasks (contact_id);
CREATE INDEX IF NOT EXISTS idx_contact_tasks_company_status_due
  ON public.contact_tasks (company_id, status, due_at);
CREATE INDEX IF NOT EXISTS idx_contact_tasks_assigned_to
  ON public.contact_tasks (company_id, assigned_to) WHERE assigned_to IS NOT NULL;

-- ----------------------------------------------------------------------------
-- RLS: aislamiento por empresa (mismo patrón que la migración 001)
-- ----------------------------------------------------------------------------
ALTER TABLE public.contact_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_tasks ENABLE ROW LEVEL SECURITY;

-- contact_documents: solo documentos de la propia empresa.
DROP POLICY IF EXISTS contact_documents_tenant_isolation ON public.contact_documents;
CREATE POLICY contact_documents_tenant_isolation ON public.contact_documents
  FOR ALL
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- contact_interactions: solo interacciones de la propia empresa.
DROP POLICY IF EXISTS contact_interactions_tenant_isolation ON public.contact_interactions;
CREATE POLICY contact_interactions_tenant_isolation ON public.contact_interactions
  FOR ALL
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- contact_tasks: solo tareas de la propia empresa.
DROP POLICY IF EXISTS contact_tasks_tenant_isolation ON public.contact_tasks;
CREATE POLICY contact_tasks_tenant_isolation ON public.contact_tasks
  FOR ALL
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- ----------------------------------------------------------------------------
-- Notas para migraciones posteriores
-- ----------------------------------------------------------------------------
-- * La FK de contacts.responsible_broker_id a brokers(id) se añade en la
--   migración 005, cuando se cree la tabla brokers.
-- * El bucket de Storage para los documentos de contacto
--   ("contact-documents", privado) se crea en el panel de Supabase; la
--   aplicación sube ahí con la ruta <company_id>/clientes/<contact_id>/<archivo>.
--   Si el bucket no existe, la subida falla con un error claro y la
--   aplicación sigue funcionando sin documentos (ver
--   src/features/clientes/services/documents.ts).
