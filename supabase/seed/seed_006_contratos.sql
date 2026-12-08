-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed de la Etapa 6
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ninguna empresa, persona, inmueble ni documento real.
--
-- Uso (Supabase, después de aplicar las migraciones 001, 002 y 006):
--   1. Aplicar supabase/seed/seed.sql (empresa de demostración).
--   2. Opcional: aplicar seed_005_corredores_visitas.sql para tener los
--      contactos y el inmueble de prueba que usa el contrato de ejemplo.
--   3. Aplicar este archivo.
--
-- Reutiliza la empresa de demostración de seed.sql (UUID fijo
-- 11111111-1111-1111-1111-111111111111) y, si existen, los datos de
-- prueba de seed_005:
--   * Propietaria Prueba — 44444444-4444-4444-4444-444444444444
--   * Comprador Prueba  — 44444444-4444-4444-4444-444444444445
--   * Apartamento APT-9001 — 55555555-5555-5555-5555-555555555555
--
-- Crea: UNA plantilla de ejemplo y UN contrato de prueba en borrador
-- con su primera versión. La plantilla es SOLO un esqueleto estructural
-- con marcadores {{campo}} y un aviso claro de que NO tiene validez
-- legal: la plataforma nunca inventa cláusulas; el texto legal debe
-- aportarlo Victor o su asesor jurídico.
--
-- Todas las inserciones son idempotentes (ON CONFLICT DO NOTHING). El
-- contrato y su versión solo se crean si existen los contactos y el
-- inmueble de seed_005 (INSERT ... SELECT con WHERE EXISTS).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Plantilla de ejemplo (esqueleto estructural, SIN VALIDEZ LEGAL)
-- ----------------------------------------------------------------------------
INSERT INTO public.contract_templates (
  id, company_id, name, category, body, fields_schema, version, status,
  language, created_by
) VALUES (
  '88888888-8888-8888-8888-888888888888',
  '11111111-1111-1111-1111-111111111111',
  'Plantilla de ejemplo — alquiler (SIN VALIDEZ LEGAL)',
  'rent',
  'PLANTILLA DE EJEMPLO — SIN VALIDEZ LEGAL' || chr(10) || chr(10) ||
  'El texto legal de este documento debe aportarlo Victor o su asesor jurídico. ' ||
  'Esta plantilla solo muestra la estructura y los marcadores de datos: la plataforma ' ||
  'rellena los datos entre {{...}} con información real del sistema y nunca inventa cláusulas.' || chr(10) || chr(10) ||
  'CONTRATO DE ALQUILER (ESQUELETO ESTRUCTURAL)' || chr(10) || chr(10) ||
  'Partes:' || chr(10) ||
  '- Propietario: {{propietario_nombre}} (CPF: {{propietario_cpf}})' || chr(10) ||
  '- Inquilino: {{inquilino_nombre}} (CPF: {{cliente_cpf}})' || chr(10) ||
  '- Inmueble: {{inmueble_direccion}}, {{inmueble_ciudad}} — {{inmueble_barrio}}' || chr(10) ||
  '- Valor del alquiler: {{valor_alquiler}}' || chr(10) ||
  '- Fecha de inicio: {{fecha_inicio}}' || chr(10) ||
  '- Plazo: {{plazo_meses}} meses' || chr(10) ||
  '- Día de vencimiento: {{dia_vencimiento}}' || chr(10) || chr(10) ||
  '[CLÁUSULAS LEGALES PENDIENTES — las redacta Victor o su asesor jurídico.]' || chr(10) || chr(10) ||
  'Empresa: {{empresa_nombre}}' || chr(10) ||
  'Fecha: {{fecha_hoy}}',
  '[
    {"key": "valor_alquiler", "label": "Valor del alquiler (R$)", "type": "money", "required": true},
    {"key": "fecha_inicio", "label": "Fecha de inicio", "type": "date", "required": true},
    {"key": "plazo_meses", "label": "Plazo (meses)", "type": "number", "required": true},
    {"key": "dia_vencimiento", "label": "Día de vencimiento", "type": "number", "required": false}
  ]'::jsonb,
  1, 'active', 'es', NULL
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Contrato de prueba en borrador (solo si existen los datos de seed_005)
-- ----------------------------------------------------------------------------
INSERT INTO public.contracts (
  id, company_id, template_id, template_version, property_id, owner_id,
  client_id, title, data, status, created_by
)
SELECT
  '99999999-9999-9999-9999-999999999999',
  '11111111-1111-1111-1111-111111111111',
  '88888888-8888-8888-8888-888888888888',
  1,
  '55555555-5555-5555-5555-555555555555',
  '44444444-4444-4444-4444-444444444444',
  '44444444-4444-4444-4444-444444444445',
  'Contrato de prueba — alquiler APT-9001 (DATOS DE PRUEBA)',
  '{
    "empresa_nombre": "Inmobiliaria Demo (DATOS DE PRUEBA)",
    "propietario_nombre": "Propietaria Prueba (DATOS DE PRUEBA)",
    "propietario_cpf": null,
    "inquilino_nombre": "Comprador Prueba (DATOS DE PRUEBA)",
    "cliente_nombre": "Comprador Prueba (DATOS DE PRUEBA)",
    "cliente_cpf": null,
    "inmueble_direccion": "Centro, Campo Grande - MS (DATOS DE PRUEBA)",
    "inmueble_ciudad": "Campo Grande",
    "inmueble_barrio": "Centro",
    "valor_alquiler": 1800,
    "fecha_inicio": "2026-12-10",
    "plazo_meses": 12,
    "dia_vencimiento": 10
  }'::jsonb,
  'draft', NULL
WHERE EXISTS (SELECT 1 FROM public.properties p WHERE p.id = '55555555-5555-5555-5555-555555555555')
  AND EXISTS (SELECT 1 FROM public.contacts c WHERE c.id = '44444444-4444-4444-4444-444444444444')
  AND EXISTS (SELECT 1 FROM public.contacts c WHERE c.id = '44444444-4444-4444-4444-444444444445')
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Primera versión del contrato de prueba (instantánea de sus datos)
-- ----------------------------------------------------------------------------
INSERT INTO public.contract_versions (
  id, company_id, contract_id, version_number, data, signature_status, created_by
)
SELECT
  '99999999-9999-9999-9999-999999999998',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999999',
  1, c.data, 'pending', NULL
FROM public.contracts c
WHERE c.id = '99999999-9999-9999-9999-999999999999'
ON CONFLICT (contract_id, version_number) DO NOTHING;
