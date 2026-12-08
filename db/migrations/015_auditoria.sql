-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 015 (Etapa 15)
-- Seguridad avanzada, auditoría, backups y pruebas finales
--
-- Crea lo que el modelo de datos §18 especifica y NO existe todavía:
--   * `backups` (§18.2) y `notifications` (§18.3) — `audit_log` (§18.1)
--     ya existe desde la migración 001.
-- Añade el mecanismo de auditoría automática que el modelo y la
-- arquitectura §13.3 exigen y que ninguna migración anterior creó:
--   * función `audit_record_change()` + triggers AFTER INSERT/UPDATE/
--     DELETE en las 9 tablas principales de negocio.
--
-- ENDURECIMIENTO RLS (revisión de la Etapa 15, documentado aquí):
--   1. `backups`: solo lectura para admin/financiero de la propia
--      empresa; ninguna escritura desde la app (la plataforma escribe
--      vía service_role). La tabla es el REGISTRO del respaldo, no el
--      mecanismo (§18.2).
--   2. `notifications`: cada usuario solo ve y marca como leídas SUS
--      notificaciones (user_id = auth.uid()); ninguna escritura desde
--      la app (las crea la plataforma / Edge Functions vía service_role).
--   3. `audit_log`: SIN CAMBIO de políticas — la revisión confirma que
--      ya es de solo inserción para la app (solo SELECT para
--      authenticated, sin INSERT/UPDATE/DELETE; la escritura la hace el
--      trigger de esta migración, que es SECURITY DEFINER y corre como
--      propietario de la tabla, fuera de RLS). No se añade ninguna
--      política de escritura para authenticated: permitirla rompería
--      el carácter append-only del registro.
--   4. GRANTs explícitos a `authenticated` sobre las tablas nuevas
--      (lección de la Ola 6: sin GRANT, PostgREST falla con
--      "permission denied" aunque la política RLS lo permita) y
--      REVOKE del exceso que deja el ALTER DEFAULT PRIVILEGES de la
--      migración 002: ese valor por defecto concede INSERT/UPDATE/
--      DELETE a `authenticated` sobre TODAS las tablas futuras, y la
--      revisión de esta etapa detectó que backups y notifications lo
--      heredaban. Se revocan aquí de forma explícita (backups: solo
--      SELECT; notifications: SELECT + UPDATE).
--   5. Revisión completa de RLS: TODAS las tablas de negocio existentes
--      (001–014) ya tienen RLS activado y al menos una política — lo
--      verifica scripts/rls-review.mjs; no hizo falta endurecer
--      ninguna otra tabla en esta migración.
--
-- PENDIENTE FUERA DE ESTA MIGRACIÓN (documentado, no omitido):
--   * Las 3 tablas de formularios del inventario §19 (`public_forms`,
--     `form_submissions`, `form_documents`) NO existen en ninguna
--     migración (001–014) y NO se crean aquí: pertenecen a un módulo
--     de formularios que nunca se construyó y están fuera del alcance
--     de la Etapa 15 (§18). scripts/rls-review.mjs las lista como
--     "esperadas y ausentes".
--   * La prueba de restauración REAL de un backup exige un proyecto
--     de Supabase, que no existe todavía (decisión 2, pendiente de
--     Victor). Esta migración registra el estado; no inventa una
--     restauración probada. Ver docs/operacion.md.
--
-- Enums nuevos (modelo §18, valores en docs/modelo-de-datos.md líneas
-- 149–154): backup_type, backup_status, notification_type,
-- notification_status.
--
-- Tablas auditadas por el trigger (INSERT/UPDATE/DELETE → audit_log
-- con actor, fecha, tabla, id de registro y datos anterior/nuevo):
-- contacts, properties, contracts, rental_contracts, rent_payments,
-- owner_settlements, financial_transactions, valuations, judicial_cases.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Enums (§18)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE backup_type AS ENUM ('full', 'incremental', 'manual');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE backup_status AS ENUM ('scheduled', 'running', 'done', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE notification_type AS ENUM ('task', 'payment', 'contract', 'visit', 'case', 'system', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE notification_status AS ENUM ('unread', 'read', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Tabla `backups` (§18.2)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.backups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies (id),
  type backup_type NOT NULL,
  status backup_status NOT NULL DEFAULT 'scheduled',
  storage_path text,
  size_bytes bigint,
  started_at timestamptz,
  finished_at timestamptz,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_backups_company_created ON public.backups (company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_backups_company_status ON public.backups (company_id, status);

DROP TRIGGER IF EXISTS trg_backups_set_updated_at ON public.backups;
CREATE TRIGGER trg_backups_set_updated_at
  BEFORE UPDATE ON public.backups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Tabla `notifications` (§18.3)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  user_id uuid NOT NULL REFERENCES public.profiles (id),
  type notification_type NOT NULL,
  title text NOT NULL,
  message text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  related_entity_type text,
  related_entity_id uuid,
  status notification_status NOT NULL DEFAULT 'unread',
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_company_user ON public.notifications (company_id, user_id, status);
CREATE INDEX IF NOT EXISTS idx_notifications_company_created ON public.notifications (company_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_notifications_set_updated_at ON public.notifications;
CREATE TRIGGER trg_notifications_set_updated_at
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Función genérica de auditoría + triggers en las tablas de negocio
-- ----------------------------------------------------------------------------
-- SECURITY DEFINER: corre como propietario de la función (el rol que
-- aplica la migración, postgres en Supabase), fuera de RLS, para poder
-- insertar en audit_log aunque `authenticated` no tenga INSERT sobre
-- esa tabla (el registro es append-only por diseño, §13.3).
-- SET search_path = public evita que un esquema malicioso del search
-- path del llamante desvíe la inserción.
CREATE OR REPLACE FUNCTION public.audit_record_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO public.audit_log (company_id, actor_id, action, table_name, record_id, old_data, new_data)
    VALUES (OLD.company_id, auth.uid(), 'delete', TG_TABLE_NAME, OLD.id, to_jsonb(OLD), NULL);
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.audit_log (company_id, actor_id, action, table_name, record_id, old_data, new_data)
    VALUES (NEW.company_id, auth.uid(), 'update', TG_TABLE_NAME, NEW.id, to_jsonb(OLD), to_jsonb(NEW));
    RETURN NEW;
  ELSE
    INSERT INTO public.audit_log (company_id, actor_id, action, table_name, record_id, old_data, new_data)
    VALUES (NEW.company_id, auth.uid(), 'insert', TG_TABLE_NAME, NEW.id, NULL, to_jsonb(NEW));
    RETURN NEW;
  END IF;
END;
$$;

-- Las 9 tablas principales de negocio. Todas tienen company_id e id.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'contacts', 'properties', 'contracts', 'rental_contracts',
    'rent_payments', 'owner_settlements', 'financial_transactions',
    'valuations', 'judicial_cases'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_%s ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_audit_%s AFTER INSERT OR UPDATE OR DELETE ON public.%I ' ||
      'FOR EACH ROW EXECUTE FUNCTION public.audit_record_change()',
      t, t
    );
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 5. RLS
-- ----------------------------------------------------------------------------
ALTER TABLE public.backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- backups: lectura solo para administrador o financiero de la propia
-- empresa. Sin INSERT/UPDATE/DELETE para authenticated: los respaldos
-- los ejecuta y registra la plataforma (service_role).
DROP POLICY IF EXISTS backups_read_admin_financial ON public.backups;
CREATE POLICY backups_read_admin_financial ON public.backups
  FOR SELECT TO authenticated
  USING (
    company_id = public.current_company_id()
    AND (public.user_has_role('administrador') OR public.user_has_role('financiero'))
  );

-- notifications: cada usuario solo ve las suyas; puede marcarlas como
-- leídas (UPDATE propio). Sin INSERT/DELETE para authenticated: las
-- crea la plataforma / Edge Functions (service_role).
DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id() AND user_id = auth.uid());

DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id() AND user_id = auth.uid())
  WITH CHECK (company_id = public.current_company_id() AND user_id = auth.uid());

-- audit_log: SIN CAMBIO (ver encabezado, punto 3). La única política
-- sigue siendo la de lectura de la propia empresa de la migración 001;
-- la escritura la hace el trigger SECURITY DEFINER de esta migración.

-- ----------------------------------------------------------------------------
-- 6. Permisos (GRANTs) — sin ellos PostgREST rechaza aunque RLS permita
-- ----------------------------------------------------------------------------
-- OJO: la migración 002 dejó un ALTER DEFAULT PRIVILEGES que concede
-- SELECT/INSERT/UPDATE/DELETE a `authenticated` sobre TODAS las tablas
-- futuras. Para estas dos tablas ese permiso es excesivo y se revoca
-- aquí de forma explícita (la revisión de la Etapa 15 lo detectó):
-- backups queda solo en lectura y notifications sin INSERT/DELETE.
GRANT SELECT ON public.backups TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.backups FROM authenticated;
GRANT SELECT, UPDATE ON public.notifications TO authenticated;
REVOKE INSERT, DELETE ON public.notifications FROM authenticated;

-- ============================================================================
-- Fin de la migración 015.
-- ============================================================================
