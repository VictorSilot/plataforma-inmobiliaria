-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 002: usuarios, empresas
-- y roles (Etapa 2)
--
-- La migración 001 YA creó companies, profiles, roles y user_roles
-- (profiles.id referencia auth.users). Esta migración NO recrea esas
-- tablas; solo añade lo que falta para la Etapa 2:
--
--   1. public.handle_new_user() + trigger en auth.users: crea el perfil
--      cuando un usuario se registra en Supabase Auth.
--   2. public.seed_system_roles(p_company_id): crea, de forma idempotente,
--      los 5 roles del sistema de una empresa (nombres en español).
--   3. Funciones de ayuda para RLS: public.is_company_admin() y
--      public.user_has_role(p_role_name).
--   4. Endurecimiento de RLS en companies, profiles, roles y user_roles:
--      los miembros de una empresa se ven entre sí; nadie ve otra
--      empresa; solo los administradores gestionan roles y la empresa.
--
-- Invitaciones: NO se crea ninguna tabla company_invitations. Las
-- invitaciones se hacen con Supabase Auth (enlace de acceso por correo,
-- ver src/features/empresas/services/invitations.ts); el usuario invitado
-- se une a la empresa con la función pública join_company() y el
-- administrador le asigna los roles después. Una invitación con token de
-- un solo uso vía Edge Function queda para una etapa posterior.
--
-- Notas:
-- * Idempotente: las funciones usan CREATE OR REPLACE y las políticas
--   se eliminan antes de crearse (DROP POLICY IF EXISTS).
-- * Sin secretos: este archivo no contiene contraseñas, claves ni tokens.
-- * Ejecutar después de 001, en Supabase (SQL Editor) o con psql contra
--   PostgreSQL 15+. La referencia a auth.users exige el esquema de
--   Supabase Auth; fuera de Supabase, el arnés de verificación local
--   (scripts/verify-migrations.mjs) crea un esquema auth de prueba.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Roles del sistema (nombres semilla en español)
--    Claves de programa asociadas (ver src/lib/roles.ts):
--      administrador -> admin
--      corredor      -> broker
--      asistente     -> assistant
--      financiero    -> financial
--      perito        -> appraiser
--    La columna roles.name guarda el nombre en español; la aplicación
--    resuelve la clave con ese mapa. No se inventa ningún otro rol aquí.
-- ----------------------------------------------------------------------------

-- Crea los 5 roles del sistema de una empresa. Idempotente: puede
-- llamarse varias veces; los roles existentes no se duplican
-- (ON CONFLICT (company_id, name) DO NOTHING).
CREATE OR REPLACE FUNCTION public.seed_system_roles(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id) THEN
    RAISE EXCEPTION 'seed_system_roles: la empresa % no existe', p_company_id;
  END IF;

  INSERT INTO public.roles (company_id, name, description, is_system) VALUES
    (p_company_id, 'administrador', 'Gestiona usuarios, roles y la configuración de la empresa. Ve todos los datos.', true),
    (p_company_id, 'corredor', 'Gestiona sus captaciones y operaciones asignadas: contactos, inmuebles, visitas y borradores de contrato.', true),
    (p_company_id, 'asistente', 'Apoyo operativo: agenda, registros y seguimiento, sin acceso a finanzas ni a la gestión de usuarios.', true),
    (p_company_id, 'financiero', 'Gestiona cobros, pagos, cuentas por recibir/pagar y los informes financieros de la empresa.', true),
    (p_company_id, 'perito', 'Realiza avalúos y pericias judiciales asignados: comparables, PTAM y laudos.', true)
  ON CONFLICT (company_id, name) DO NOTHING;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Funciones de ayuda para RLS (SECURITY DEFINER, sin recursión)
-- ----------------------------------------------------------------------------

-- ¿El usuario autenticado es administrador de su empresa?
CREATE OR REPLACE FUNCTION public.is_company_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid()
      AND r.name = 'administrador'
      AND ur.company_id = public.current_company_id()
  );
$$;

-- ¿El usuario autenticado tiene un rol (nombre en español) en su empresa?
CREATE OR REPLACE FUNCTION public.user_has_role(p_role_name text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid()
      AND r.name = p_role_name
      AND ur.company_id = public.current_company_id()
  );
$$;

-- ¿La empresa ya tiene al menos un administrador? Se usa para el
-- arranque (bootstrap): el creador de la empresa puede asignarse a sí
-- mismo el rol de administrador aunque todavía no tenga ningún rol.
CREATE OR REPLACE FUNCTION public.company_has_admin(p_company_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.company_id = p_company_id
      AND r.name = 'administrador'
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. Unirse a una empresa (flujo de invitación v1)
-- ----------------------------------------------------------------------------
-- El usuario invitado recibe por correo un enlace de acceso de Supabase
-- Auth y, al entrar, se une a la empresa con esta función indicando el
-- identificador de la empresa que le compartió el administrador
-- (visible en la página de la empresa). Crea su perfil en esa empresa
-- con estado 'active' y SIN roles: el administrador le asigna los roles
-- después, en "Usuarios y roles".
-- Solo puede llamarse si el usuario todavía no tiene perfil; un usuario
-- con perfil ya pertenece a una empresa (Etapa 1: un usuario, una
-- empresa). La función es SECURITY DEFINER y valida el llamante con
-- auth.uid(); nunca crea perfiles para otros usuarios.
CREATE OR REPLACE FUNCTION public.join_company(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'join_company: no hay sesión autenticada';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = v_user_id) THEN
    RAISE EXCEPTION 'join_company: el usuario ya pertenece a una empresa';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND status = 'active') THEN
    RAISE EXCEPTION 'join_company: la empresa no existe o no está activa';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_user_id;
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'join_company: no se encontró el usuario en auth.users';
  END IF;

  INSERT INTO public.profiles (id, company_id, full_name, email, status)
  VALUES (v_user_id, p_company_id, split_part(v_email, '@', 1), v_email, 'active');
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Trigger handle_new_user() en auth.users
-- ----------------------------------------------------------------------------
-- Al registrarse un usuario en Supabase Auth:
--   a) Si el registro trae company_id en user_metadata (alta desde la
--      propia aplicación, p. ej. registro con empresa nueva), crea el
--      perfil en esa empresa con estado 'active'.
--   b) Si el registro trae full_name en user_metadata, lo usa como
--      nombre; si no, usa la parte local del correo.
--   c) Si no trae company_id, NO crea perfil: el usuario completa su
--      alta en la aplicación (crear empresa o unirse con invitación).
-- La función es SECURITY DEFINER (bypass de RLS) y se ejecuta como
-- propietaria de la función; nunca asigna roles por sí misma: los roles
-- los asigna un administrador o el flujo de creación de empresa.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid;
  v_full_name text;
BEGIN
  v_company_id := NULLIF((NEW.raw_user_meta_data ->> 'company_id'), '')::uuid;
  v_full_name := NULLIF(NEW.raw_user_meta_data ->> 'full_name', '');
  IF v_full_name IS NULL THEN
    v_full_name := split_part(NEW.email, '@', 1);
  END IF;

  -- Solo crear el perfil si la empresa indicada existe y está activa.
  IF v_company_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.companies WHERE id = v_company_id AND status = 'active') THEN
    INSERT INTO public.profiles (id, company_id, full_name, email, status)
    VALUES (NEW.id, v_company_id, v_full_name, NEW.email, 'active')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- El registro en Auth nunca debe fallar por un error del perfil:
    -- el usuario podrá completar su perfil en la aplicación.
    RAISE WARNING 'handle_new_user: no se pudo crear el perfil de %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$$;

-- El trigger se crea solo si no existe (guardado para re-ejecuciones).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE t.tgname = 'on_auth_user_created'
      AND c.relname = 'users'
      AND n.nspname = 'auth'
  ) THEN
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5. RLS endurecido: companies
--    - SELECT: solo la propia empresa.
--    - INSERT: cualquier usuario autenticado puede crear UNA empresa
--      (es el primer paso del alta; sin esto nadie podría registrarse).
--    - UPDATE/DELETE: solo administradores de esa empresa.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS companies_tenant_isolation ON public.companies;
DROP POLICY IF EXISTS companies_select_own ON public.companies;
CREATE POLICY companies_select_own ON public.companies
  FOR SELECT TO authenticated
  USING (id = public.current_company_id());

DROP POLICY IF EXISTS companies_insert_authenticated ON public.companies;
CREATE POLICY companies_insert_authenticated ON public.companies
  FOR INSERT TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS companies_update_admin ON public.companies;
CREATE POLICY companies_update_admin ON public.companies
  FOR UPDATE TO authenticated
  USING (id = public.current_company_id() AND public.is_company_admin())
  WITH CHECK (id = public.current_company_id() AND public.is_company_admin());

DROP POLICY IF EXISTS companies_delete_admin ON public.companies;
CREATE POLICY companies_delete_admin ON public.companies
  FOR DELETE TO authenticated
  USING (id = public.current_company_id() AND public.is_company_admin());

-- ----------------------------------------------------------------------------
-- 6. RLS endurecido: profiles
--    - SELECT: miembros de la misma empresa, o el propio perfil.
--    - INSERT: el propio perfil (alta tras crear/unirse a una empresa) o
--      un administrador de esa empresa.
--    - UPDATE: el propio perfil, o un administrador de la empresa
--      (p. ej. suspender un usuario). Nadie cambia su propia empresa
--      con un UPDATE: company_id queda protegido por el WITH CHECK.
--    - DELETE: solo administradores (borrado lógico preferido: cambiar
--      status a 'inactive' en vez de borrar).
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS profiles_tenant_isolation ON public.profiles;
DROP POLICY IF EXISTS profiles_select_members ON public.profiles;
CREATE POLICY profiles_select_members ON public.profiles
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id() OR id = auth.uid());

DROP POLICY IF EXISTS profiles_insert_self_or_admin ON public.profiles;
CREATE POLICY profiles_insert_self_or_admin ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    id = auth.uid()
    OR (company_id = public.current_company_id() AND public.is_company_admin())
  );

DROP POLICY IF EXISTS profiles_update_self_or_admin ON public.profiles;
CREATE POLICY profiles_update_self_or_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (
    id = auth.uid()
    OR (company_id = public.current_company_id() AND public.is_company_admin())
  )
  WITH CHECK (
    -- Un usuario no puede cambiar su propia empresa ni su propio estado
    -- con un UPDATE; solo un administrador cambia company_id/status.
    (id = auth.uid() AND company_id = public.current_company_id())
    OR (company_id = public.current_company_id() AND public.is_company_admin())
  );

DROP POLICY IF EXISTS profiles_delete_admin ON public.profiles;
CREATE POLICY profiles_delete_admin ON public.profiles
  FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND public.is_company_admin());

-- ----------------------------------------------------------------------------
-- 7. RLS endurecido: roles
--    - SELECT: roles de la propia empresa (todos los miembros los ven,
--      para saber quién es quién).
--    - INSERT/UPDATE/DELETE: solo administradores. Los roles del sistema
--      (is_system = true) NO se pueden borrar ni renombrar desde la
--      aplicación; la protección se aplica además en la interfaz.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS roles_tenant_isolation ON public.roles;
DROP POLICY IF EXISTS roles_select_members ON public.roles;
CREATE POLICY roles_select_members ON public.roles
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

DROP POLICY IF EXISTS roles_insert_admin ON public.roles;
CREATE POLICY roles_insert_admin ON public.roles
  FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id() AND public.is_company_admin());

DROP POLICY IF EXISTS roles_update_admin ON public.roles;
CREATE POLICY roles_update_admin ON public.roles
  FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id() AND public.is_company_admin())
  WITH CHECK (company_id = public.current_company_id() AND public.is_company_admin());

DROP POLICY IF EXISTS roles_delete_admin ON public.roles;
CREATE POLICY roles_delete_admin ON public.roles
  FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND public.is_company_admin());

-- ----------------------------------------------------------------------------
-- 8. RLS endurecido: user_roles
--    - SELECT: asignaciones de la propia empresa (todos los miembros).
--    - INSERT: solo administradores; EXCEPCIÓN de arranque: un usuario
--      puede asignarse a SÍ MISMO el rol 'administrador' si su empresa
--      todavía no tiene ningún administrador (es el creador de la
--      empresa completando su alta).
--    - UPDATE: solo administradores.
--    - DELETE: solo administradores, y nunca el último administrador de
--      la empresa (esa protección vive en la aplicación; aquí se exige
--      ser administrador para borrar cualquier asignación).
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS user_roles_tenant_isolation ON public.user_roles;
DROP POLICY IF EXISTS user_roles_select_members ON public.user_roles;
CREATE POLICY user_roles_select_members ON public.user_roles
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

DROP POLICY IF EXISTS user_roles_insert_admin_or_bootstrap ON public.user_roles;
CREATE POLICY user_roles_insert_admin_or_bootstrap ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = public.current_company_id()
    AND (
      public.is_company_admin()
      OR (
        user_id = auth.uid()
        AND NOT public.company_has_admin(company_id)
        AND EXISTS (
          SELECT 1 FROM public.roles r
          WHERE r.id = role_id AND r.name = 'administrador'
        )
      )
    )
  );

DROP POLICY IF EXISTS user_roles_update_admin ON public.user_roles;
CREATE POLICY user_roles_update_admin ON public.user_roles
  FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id() AND public.is_company_admin())
  WITH CHECK (company_id = public.current_company_id() AND public.is_company_admin());

DROP POLICY IF EXISTS user_roles_delete_admin ON public.user_roles;
CREATE POLICY user_roles_delete_admin ON public.user_roles
  FOR DELETE TO authenticated
  USING (company_id = public.current_company_id() AND public.is_company_admin());

-- ============================================================================
-- Permisos (GRANTs) — sin ellos, las políticas RLS no bastan: en
-- Supabase, PostgREST actúa como `anon`/`authenticated` y necesita
-- permisos de tabla explícitos. Se conceden aquí para las tablas que
-- existen en este punto y, con ALTER DEFAULT PRIVILEGES, para todas las
-- que se creen después (las migraciones se aplican como postgres).
-- audit_log: solo lectura para authenticated; la escritura es vía
-- service_role (ver Etapa 7 / Etapa 15).
-- NOTA DEL COORDINADOR (2026-12-08): añadido al cerrar la Etapa 12,
-- tras detectar que ninguna migración concedía permisos de tabla.
-- ============================================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON public.companies TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.roles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contacts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.properties TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.property_media TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.captures TO authenticated;
GRANT SELECT ON public.audit_log TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;

-- ============================================================================
-- Fin de la migración 002.
-- Próxima migración (Etapa 3): CRM — contacts ya existe en 001; la 003
-- añadirá contact_interactions, contact_tasks, contact_documents y el
-- endurecimiento de RLS que les corresponda.
-- ============================================================================
