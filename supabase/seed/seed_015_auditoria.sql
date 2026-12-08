-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed de la Etapa 15
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ninguna empresa, persona, inmueble ni documento real.
--
-- Reutiliza la empresa de demostración de seed.sql (UUID fijo
-- 11111111-1111-1111-1111-111111111111) y el usuario de prueba
-- 22222222-2222-2222-2222-222222222222 (administrador de la demo).
--
-- Crea:
--   * 3 filas de audit_log de prueba: una creación de contacto, una
--     edición de inmueble y una eliminación de pago (las dos primeras
--     con los datos que el trigger audit_record_change() escribiría;
--     se insertan a mano porque el seed corre como superusuario y el
--     trigger no se dispara con actor real).
--   * 2 registros de respaldo de prueba: 1 exitoso (full, done, con
--     tamaño y ruta) y 1 fallido (incremental, failed, con mensaje de
--     error). NINGÚN respaldo fue restaurado ni probado: la tabla es
--     solo el registro de estado (§18.2); la prueba de restauración
--     real exige un proyecto de Supabase (decisión 2, pendiente).
--
-- Todas las inserciones son idempotentes (ON CONFLICT DO NOTHING).
-- ============================================================================

-- 3 filas de auditoría de prueba (empresa demo, actor: admin de prueba).
INSERT INTO public.audit_log (id, company_id, actor_id, action, table_name, record_id, old_data, new_data, created_at) VALUES
  (
    'a1500000-0000-0000-0000-000000000001',
    '11111111-1111-1111-1111-111111111111',
    '22222222-2222-2222-2222-222222222222',
    'insert', 'contacts', '44444444-4444-4444-4444-444444444444',
    NULL,
    '{"full_name": "María Propietaria de Prueba (DATOS DE PRUEBA)", "status": "active"}'::jsonb,
    '2026-12-08 10:00:00+00'
  ),
  (
    'a1500000-0000-0000-0000-000000000002',
    '11111111-1111-1111-1111-111111111111',
    '22222222-2222-2222-2222-222222222222',
    'update', 'properties', '66666666-6666-6666-6666-666666666666',
    '{"status": "capture", "rent_price": 2000}'::jsonb,
    '{"status": "available", "rent_price": 2000}'::jsonb,
    '2026-12-08 10:05:00+00'
  ),
  (
    'a1500000-0000-0000-0000-000000000003',
    '11111111-1111-1111-1111-111111111111',
    '22222222-2222-2222-2222-222222222222',
    'delete', 'rent_payments', '99999999-9999-9999-9999-999999999921',
    '{"value": 2000, "status": "paid"}'::jsonb,
    NULL,
    '2026-12-08 10:10:00+00'
  )
ON CONFLICT (id) DO NOTHING;

-- 2 registros de respaldo de prueba: 1 exitoso y 1 fallido.
-- La ruta es un ejemplo de nomenclatura, no un archivo real: ningún
-- respaldo existe todavía fuera de este registro.
INSERT INTO public.backups (id, company_id, type, status, storage_path, size_bytes, started_at, finished_at, error_message, created_at) VALUES
  (
    'b1500000-0000-0000-0000-000000000001',
    '11111111-1111-1111-1111-111111111111',
    'full', 'done',
    'backups/demo/2026-12-08/full-20261208-020000.dump',
    10485760,
    '2026-12-08 02:00:00+00',
    '2026-12-08 02:04:37+00',
    NULL,
    '2026-12-08 02:04:37+00'
  ),
  (
    'b1500000-0000-0000-0000-000000000002',
    '11111111-1111-1111-1111-111111111111',
    'incremental', 'failed',
    'backups/demo/2026-12-07/incr-20261207-020000.dump',
    NULL,
    '2026-12-07 02:00:00+00',
    '2026-12-07 02:00:41+00',
    'Fallo de prueba: el almacenamiento de destino no respondió (DATOS DE PRUEBA, no es un error real).',
    '2026-12-07 02:00:41+00'
  )
ON CONFLICT (id) DO NOTHING;
