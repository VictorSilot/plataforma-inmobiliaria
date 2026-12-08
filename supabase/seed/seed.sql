-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Datos de prueba (seed)
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ninguna empresa, persona ni documento real.
--
-- Uso (Supabase, después de aplicar las migraciones 001 y 002):
--   psql / SQL Editor: ejecutar este archivo.
--
-- Crea UNA empresa de demostración y sus 5 roles del sistema mediante
-- la función public.seed_system_roles(). NO crea usuarios de Auth ni
-- perfiles: los usuarios de prueba se crean desde la aplicación
-- (registro) o desde el panel de Supabase Auth, y se unen a esta empresa
-- con el flujo de invitación. Para el arnés local con PGlite, usar
-- supabase/seed/seed.local.sql, que además crea usuarios stub.
-- ============================================================================

-- Empresa de demostración (UUID fijo para que los entornos de prueba
-- puedan referenciarla siempre igual).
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

-- Roles del sistema de la empresa de demostración.
SELECT public.seed_system_roles('11111111-1111-1111-1111-111111111111');
