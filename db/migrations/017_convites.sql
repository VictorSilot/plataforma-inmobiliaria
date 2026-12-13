-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 017: convites únicos
-- por persona (decisión de Victor, 2026-12-13)
--
-- Sustituye el mecanismo de invitación v1 (migración 002), donde el
-- invitado se unía a la empresa con el identificador de la empresa
-- (join_company(p_company_id)): un único secreto compartido por todos,
-- sin vencimiento y sin rol definido. Si ese código se filtraba, el
-- problema era de todos.
--
-- Nuevo mecanismo:
--   1. El administrador de la empresa genera un código de convite ÚNICO
--      por persona con public.create_company_invite(): 12 caracteres
--      legibles en grupos XXXX-XXXX-XXXX, rol definido al invitar,
--      correo opcional al que se restringe el convite y vencimiento
--      (7 días por defecto). El código en claro se devuelve UNA sola
--      vez; en la tabla solo se guarda su hash SHA-256.
--   2. La persona invitada, ya con sesión (registro o enlace de acceso
--      por correo), canjea el código con
--      public.redeem_company_invite(p_code): se crea su perfil en la
--      empresa y se le asigna el rol del convite. El código es de un
--      solo uso (used_at/used_by, reclamado atómicamente).
--   3. join_company() queda RETIRADA: sigue existiendo para no romper
--      llamadas viejas, pero ya no une a nadie; lanza una excepción
--      explicando que ahora se entra con código de convite.
--
-- Entropía y hash sin depender de pgcrypto:
--   * En Supabase pgcrypto está instalada (migración 001), pero el
--     arnés local PGlite no la trae (la registra como instalada sin
--     funciones). Por eso el código se genera con funciones del núcleo:
--     md5() sobre dos gen_random_uuid() (122 bits de entropía cada uno,
--     también del núcleo desde PostgreSQL 13) + clock_timestamp().
--     De los 16 bytes resultantes se toman 12 y cada uno se mapea a un
--     alfabeto de 32 caracteres sin ambiguos (sin I, O, 0 ni 1):
--     12 × 5 bits = 60 bits por código, con vencimiento y un solo uso.
--   * El hash es sha256() del núcleo (PostgreSQL 14+), sobre el código
--     normalizado (mayúsculas, sin guiones ni espacios). Así el canje
--     acepta el código con o sin guiones y en cualquier caja.
--
-- Errores del canje con prefijo estable (la interfaz los traduce a
-- pt-BR): invite_no_session, invite_invalid, invite_used,
-- invite_revoked, invite_expired, invite_email_mismatch,
-- invite_already_member, invite_company_inactive.
--
-- IMPORTANTE: esta migración debe aplicarse en el Supabase real
-- (SQL Editor) ANTES de desplegar el frontend que la usa; sin ella,
-- crear/canjear convites fallará porque las funciones no existen.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tabla company_invites
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.company_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id) ON DELETE CASCADE,
  -- Solo el hash SHA-256 (hex) del código normalizado; nunca el código.
  code_hash text NOT NULL,
  -- Nombre de rol del sistema en español (dato, como roles.name):
  -- administrador | corredor | asistente | financiero | perito.
  role_name text NOT NULL CHECK (
    role_name IN ('administrador', 'corredor', 'asistente', 'financiero', 'perito')
  ),
  -- Correo opcional al que se restringe el convite (minúsculas).
  email text,
  created_by uuid REFERENCES public.profiles (id),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  used_by uuid REFERENCES public.profiles (id),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_company_invites_code_hash UNIQUE (code_hash),
  CONSTRAINT ck_company_invites_used_pair CHECK (
    (used_at IS NULL) = (used_by IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_company_invites_company_id
  ON public.company_invites (company_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. RLS: solo administradores de la empresa ven/gestionan sus convites.
--    El canje NO pasa por RLS: lo hace redeem_company_invite()
--    (SECURITY DEFINER), que valida código, vencimiento y correo.
--    Sin política de DELETE: revocar es un UPDATE (revoked_at), para
--    conservar el historial de convites.
-- ----------------------------------------------------------------------------
ALTER TABLE public.company_invites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS company_invites_select_admin ON public.company_invites;
CREATE POLICY company_invites_select_admin ON public.company_invites
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id() AND public.is_company_admin());

DROP POLICY IF EXISTS company_invites_insert_admin ON public.company_invites;
CREATE POLICY company_invites_insert_admin ON public.company_invites
  FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id() AND public.is_company_admin());

DROP POLICY IF EXISTS company_invites_update_admin ON public.company_invites;
CREATE POLICY company_invites_update_admin ON public.company_invites
  FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id() AND public.is_company_admin())
  WITH CHECK (company_id = public.current_company_id() AND public.is_company_admin());

-- ----------------------------------------------------------------------------
-- 3. create_company_invite(): solo administradores; devuelve el código
--    en claro una única vez (XXXX-XXXX-XXXX).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_company_invite(
  p_role_name text,
  p_email text DEFAULT NULL,
  p_expires_days int DEFAULT 7
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_company_id uuid := public.current_company_id();
  v_email text := NULLIF(lower(btrim(COALESCE(p_email, ''))), '');
  v_days int := LEAST(GREATEST(COALESCE(p_expires_days, 7), 1), 30);
  -- Alfabeto de 32 caracteres sin ambiguos (sin I, O, 0 ni 1).
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text;
  v_attempt int := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'invite_no_session: no hay sesión autenticada';
  END IF;
  IF v_company_id IS NULL OR NOT public.is_company_admin() THEN
    RAISE EXCEPTION 'invite_not_admin: solo un administrador de la empresa puede crear convites';
  END IF;
  IF p_role_name NOT IN ('administrador', 'corredor', 'asistente', 'financiero', 'perito') THEN
    RAISE EXCEPTION 'invite_invalid_role: rol no válido: %', p_role_name;
  END IF;

  -- Reintenta si el hash colisiona (prácticamente imposible con 60 bits,
  -- pero la unicidad la garantiza la restricción UNIQUE).
  LOOP
    v_attempt := v_attempt + 1;
    v_bytes := decode(
      md5(gen_random_uuid()::text || gen_random_uuid()::text || clock_timestamp()::text),
      'hex'
    );
    v_code := '';
    FOR i IN 0..11 LOOP
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
    END LOOP;
    BEGIN
      INSERT INTO public.company_invites (
        company_id, code_hash, role_name, email, created_by, expires_at
      ) VALUES (
        v_company_id,
        encode(sha256(convert_to(v_code, 'UTF8')), 'hex'),
        p_role_name,
        v_email,
        v_user_id,
        now() + make_interval(days => v_days)
      );
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt >= 5 THEN
        RAISE;
      END IF;
    END;
  END LOOP;

  RETURN substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4);
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. redeem_company_invite(): canje de un solo uso.
--    - Exige sesión autenticada y que el usuario aún no tenga perfil
--      (un usuario, una empresa; si ya pertenece a otra, error claro).
--    - Bloquea la fila del convite (FOR UPDATE) y lo marca usado dentro
--      de la misma transacción: dos canjes concurrentes del mismo
--      código no pueden pasar los dos.
--    - Crea el perfil y asigna el rol del convite (siembra los roles
--      del sistema si faltaran).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.redeem_company_invite(p_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_normalized text := upper(regexp_replace(COALESCE(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_invite public.company_invites%ROWTYPE;
  v_email text;
  v_full_name text;
  v_role_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'invite_no_session: no hay sesión autenticada';
  END IF;
  IF v_normalized = '' THEN
    RAISE EXCEPTION 'invite_invalid: código de convite no válido';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = v_user_id) THEN
    RAISE EXCEPTION 'invite_already_member: el usuario ya pertenece a una empresa';
  END IF;

  SELECT * INTO v_invite
  FROM public.company_invites
  WHERE code_hash = encode(sha256(convert_to(v_normalized, 'UTF8')), 'hex')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invite_invalid: código de convite no válido';
  END IF;
  IF v_invite.used_at IS NOT NULL THEN
    RAISE EXCEPTION 'invite_used: este código de convite ya fue utilizado';
  END IF;
  IF v_invite.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'invite_revoked: este código de convite fue revocado';
  END IF;
  IF v_invite.expires_at <= now() THEN
    RAISE EXCEPTION 'invite_expired: este código de convite venció';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.companies
    WHERE id = v_invite.company_id AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'invite_company_inactive: la empresa no existe o no está activa';
  END IF;

  SELECT email, NULLIF(raw_user_meta_data ->> 'full_name', '')
    INTO v_email, v_full_name
  FROM auth.users
  WHERE id = v_user_id;
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'invite_invalid: no se encontró el usuario en auth.users';
  END IF;
  IF v_invite.email IS NOT NULL AND lower(v_email) <> v_invite.email THEN
    RAISE EXCEPTION 'invite_email_mismatch: este convite es para otro correo';
  END IF;

  -- Perfil primero (used_by referencia profiles) y reclamo atómico del
  -- código después, todo en la misma transacción con la fila bloqueada
  -- (FOR UPDATE): si el reclamo fallara, el perfil se revierte con él.
  INSERT INTO public.profiles (id, company_id, full_name, email, status)
  VALUES (
    v_user_id,
    v_invite.company_id,
    COALESCE(v_full_name, split_part(v_email, '@', 1)),
    v_email,
    'active'
  );

  UPDATE public.company_invites
  SET used_at = now(), used_by = v_user_id
  WHERE id = v_invite.id AND used_at IS NULL AND revoked_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invite_used: este código de convite ya fue utilizado';
  END IF;

  PERFORM public.seed_system_roles(v_invite.company_id);

  SELECT id INTO v_role_id
  FROM public.roles
  WHERE company_id = v_invite.company_id AND name = v_invite.role_name;
  IF v_role_id IS NULL THEN
    RAISE EXCEPTION 'invite_invalid_role: rol no válido: %', v_invite.role_name;
  END IF;

  INSERT INTO public.user_roles (company_id, user_id, role_id, assigned_by)
  VALUES (v_invite.company_id, v_user_id, v_role_id, v_invite.created_by)
  ON CONFLICT (company_id, user_id, role_id) DO NOTHING;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Retirar el camino viejo: join_company() ya no une a nadie con el
--    identificador de la empresa. Se mantiene la firma para que un
--    frontend viejo reciba un error claro en vez de "función no existe".
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.join_company(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'join_company_retired: ya no se entra con el identificador de la empresa; pide a tu administrador un código de convite único y canjéalo con redeem_company_invite';
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Permisos (GRANTs). El ALTER DEFAULT PRIVILEGES de la migración 002
--    concede SELECT/INSERT/UPDATE/DELETE a authenticated en tablas
--    nuevas: aquí se revoca DELETE (revocar = UPDATE, con historial).
--    anon no recibe nada. Las funciones: EXECUTE solo para
--    authenticated (por defecto PostgreSQL lo concede a PUBLIC).
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON public.company_invites TO authenticated;
REVOKE DELETE ON public.company_invites FROM authenticated;
REVOKE ALL ON public.company_invites FROM anon;

REVOKE EXECUTE ON FUNCTION public.create_company_invite(text, text, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_company_invite(text, text, int) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.redeem_company_invite(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_company_invite(text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.join_company(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_company(uuid) TO authenticated;

-- ============================================================================
-- Fin de la migración 017.
-- ============================================================================
