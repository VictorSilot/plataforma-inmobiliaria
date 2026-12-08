-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed SOLO para el arnés local
-- (PGlite, scripts/verify-migrations.mjs)
-- *** SOLO PARA PRUEBAS LOCALES — DATOS DE PRUEBA ***
-- Nunca aplicar en Supabase ni en producción. Este archivo inserta
-- filas en el esquema auth de prueba (auth.users stub) con UUID fijos,
-- algo imposible y prohibido en el Auth real de Supabase.
--
-- Usuarios de prueba (UUID fijos, coinciden con los perfiles):
--   * Ana Administradora  — 22222222-2222-2222-2222-222222222222
--     empresa demo, rol administrador
--   * Carlos Corretor     — 33333333-3333-3333-3333-333333333333
--     empresa demo, rol corredor
-- La empresa es la misma de supabase/seed/seed.sql (UUID fijo
-- 11111111-1111-1111-1111-111111111111). Las contraseñas NO existen aquí:
-- auth.users de prueba solo guarda el correo; la autenticación real es
-- Supabase Auth y no se simula con credenciales.
-- ============================================================================

-- Empresa de demostración (igual que en seed.sql).
INSERT INTO public.companies (
  id, legal_name, trade_name, email, phone,
  address_city, address_state, status
) VALUES (
  '11111111-1111-1111-1111-111111111111',
  'Inmobiliaria Demo LTDA (DATOS DE PRUEBA)',
  'Inmobiliaria Demo (DATOS DE PRUEBA)',
  'demo@inmobiliaria-demo.invalid',
  '+55 67 99999-0000',
  'Campo Grande', 'MS', 'active'
)
ON CONFLICT (id) DO NOTHING;

-- Usuarios de Auth de prueba (stub local).
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('22222222-2222-2222-2222-222222222222', 'ana.admin@inmobiliaria-demo.invalid', '{"full_name": "Ana Administradora"}'::jsonb),
  ('33333333-3333-3333-3333-333333333333', 'carlos.corretor@inmobiliaria-demo.invalid', '{"full_name": "Carlos Corretor"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- Perfiles de los usuarios de prueba en la empresa demo.
INSERT INTO public.profiles (id, company_id, full_name, email, status) VALUES
  ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'Ana Administradora', 'ana.admin@inmobiliaria-demo.invalid', 'active'),
  ('33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 'Carlos Corretor', 'carlos.corretor@inmobiliaria-demo.invalid', 'active')
ON CONFLICT (id) DO NOTHING;

-- Roles del sistema de la empresa demo.
SELECT public.seed_system_roles('11111111-1111-1111-1111-111111111111');

-- Asignación de roles a los usuarios de prueba.
INSERT INTO public.user_roles (company_id, user_id, role_id, assigned_by)
SELECT
  '11111111-1111-1111-1111-111111111111',
  u.id,
  r.id,
  '22222222-2222-2222-2222-222222222222'
FROM (VALUES
  ('22222222-2222-2222-2222-222222222222'::uuid, 'administrador'),
  ('33333333-3333-3333-3333-333333333333'::uuid, 'corredor')
) AS u(id, role_name)
JOIN public.roles r
  ON r.company_id = '11111111-1111-1111-1111-111111111111'
 AND r.name = u.role_name
ON CONFLICT (company_id, user_id, role_id) DO NOTHING;
