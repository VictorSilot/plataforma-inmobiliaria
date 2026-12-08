-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed de la Etapa 8
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ninguna empresa, persona, inmueble ni documento real.
--
-- Uso (Supabase, después de aplicar las migraciones 001, 002, 005, 007
-- y 008 y los seeds anteriores):
--   1. Aplicar supabase/seed/seed.sql (empresa de demostración).
--   2. Aplicar supabase/seed/seed_003_crm.sql (propietaria e inquilino).
--   3. Aplicar supabase/seed/seed_007_alquileres.sql (alquiler de prueba).
--   4. Aplicar este archivo.
--
-- Reutiliza la empresa de demostración de seed.sql (UUID fijo
-- 11111111-1111-1111-1111-111111111111), el inmueble de prueba
-- 99999999-9999-9999-9999-999999999991 (CAS-9007) y el contrato de
-- alquiler de prueba 99999999-9999-9999-9999-999999999901 de seed_007
-- (R$ 2.000,00/mes, vigencia 2025-12-01 a 2026-11-30). Crea:
--   * 1 vistoria de ENTRADA (2025-12-01, realizada, confirmada por las
--     tres partes) con 9 ítems
--   * 1 vistoria de SALIDA (2026-11-28, realizada, confirmada solo por
--     el inspector) con 10 ítems
--
-- La comparación entrada/salida tiene algo que mostrar:
--   * Sin cambio: Cocina/Piso (bueno), Baño/Paredes (regular — la
--     mancha preexistente de la entrada sigue igual), Baño/Inodoro
--     (bueno), Dormitorio principal/Paredes (excelente).
--   * Cambió: Cocina/Paredes (bueno → dañado), Cocina/Grifo
--     (bueno → regular), Dormitorio principal/Puerta (bueno → dañado),
--     Sala de estar/Piso (excelente → bueno), Sala de estar/Ventanas
--     (bueno → faltante: persiana faltante).
--   * Solo en la salida: Área de servicio/Tendedero (instalado durante
--     el alquiler; no existía en la entrada).
--   * Daño preexistente: la mancha del Baño ya estaba en la entrada
--     (estado regular con descripción que lo indica); el informe la
--     muestra como hecho, sin concluir nada sobre responsabilidad.
--   * La nota de comparación del Grifo de la cocina es un EJEMPLO de
--     nota humana ("desgaste normal"); las demás diferencias quedan sin
--     nota para que una persona las clasifique. La plataforma NUNCA
--     clasifica una diferencia sola y NUNCA valora daños en dinero.
--
-- Fotos: las rutas `pendiente/<archivo>` son metadatos de prueba: el
-- bucket `inspection-photos` aún no existe en Supabase y ninguna foto
-- real se subió. Muestran la degradación con gracia de la Etapa 4.
--
-- Todas las inserciones son idempotentes (ON CONFLICT DO NOTHING).
-- El inspector es el perfil de prueba de seed.local.sql (Carlos
-- Corretor, 33333333-3333-3333-3333-333333333333); si ese perfil no
-- existe, inspector_id queda en NULL.
-- ============================================================================

-- Empresa de demostración (debe existir; la crea supabase/seed/seed.sql).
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

-- ----------------------------------------------------------------------------
-- Vistorias de entrada y salida del alquiler de prueba
-- ----------------------------------------------------------------------------
INSERT INTO public.inspections (
  id, company_id, property_id, rental_contract_id, type,
  inspector_id, inspection_date, status, general_notes,
  confirmed_by_owner_name, confirmed_by_owner_at,
  confirmed_by_tenant_name, confirmed_by_tenant_at,
  confirmed_by_inspector_name, confirmed_by_inspector_at
)
SELECT
  '99999999-9999-9999-9999-999999999801',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999991',
  '99999999-9999-9999-9999-999999999901',
  'entry',
  p.id,
  '2025-12-01T10:00:00-04:00',
  'done',
  'Vistoria de entrada del alquiler de prueba (DATOS DE PRUEBA). Inmueble entregado en buen estado general, salvo la mancha preexistente en el baño.',
  'María Propietaria de Prueba', '2025-12-01T11:00:00-04:00',
  'João Inquilino de Prueba', '2025-12-01T11:05:00-04:00',
  'Carlos Corretor', '2025-12-01T11:00:00-04:00'
FROM (SELECT '33333333-3333-3333-3333-333333333333'::uuid AS profile_id) wanted
LEFT JOIN public.profiles p ON p.id = wanted.profile_id
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.inspections (
  id, company_id, property_id, rental_contract_id, type,
  inspector_id, inspection_date, status, general_notes,
  confirmed_by_owner_name, confirmed_by_owner_at,
  confirmed_by_tenant_name, confirmed_by_tenant_at,
  confirmed_by_inspector_name, confirmed_by_inspector_at
)
SELECT
  '99999999-9999-9999-9999-999999999802',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999991',
  '99999999-9999-9999-9999-999999999901',
  'exit',
  p.id,
  '2026-11-28T10:00:00-04:00',
  'done',
  'Vistoria de salida del alquiler de prueba (DATOS DE PRUEBA). Varios ítems cambiaron respecto a la entrada; las diferencias están pendientes de revisión humana.',
  NULL, NULL,
  NULL, NULL,
  'Carlos Corretor', '2026-11-28T11:00:00-04:00'
FROM (SELECT '33333333-3333-3333-3333-333333333333'::uuid AS profile_id) wanted
LEFT JOIN public.profiles p ON p.id = wanted.profile_id
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Ítems de la vistoria de ENTRADA (9 ítems)
-- ----------------------------------------------------------------------------
INSERT INTO public.inspection_items (
  id, company_id, inspection_id, room, element, condition,
  description, photo_storage_paths, comparison_note
) VALUES
  (
    '99999999-9999-9999-9999-999999999811',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999801',
    'Cocina', 'Paredes', 'good',
    'Sin daños visibles (DATOS DE PRUEBA).', '{}', NULL
  ),
  (
    '99999999-9999-9999-9999-999999999812',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999801',
    'Cocina', 'Piso', 'good',
    'Sin daños visibles (DATOS DE PRUEBA).', '{}', NULL
  ),
  (
    '99999999-9999-9999-9999-999999999813',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999801',
    'Cocina', 'Grifo', 'good',
    'Funciona sin goteo (DATOS DE PRUEBA).',
    ARRAY['pendiente/grifo-cocina-entrada.jpg'], NULL
  ),
  (
    '99999999-9999-9999-9999-999999999814',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999801',
    'Baño', 'Paredes', 'regular',
    'Mancha preexistente junto a la ducha, anterior a la entrada (DATOS DE PRUEBA).',
    ARRAY['pendiente/mancha-bano-entrada.jpg'], NULL
  ),
  (
    '99999999-9999-9999-9999-999999999815',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999801',
    'Baño', 'Inodoro', 'good',
    'Funciona correctamente (DATOS DE PRUEBA).', '{}', NULL
  ),
  (
    '99999999-9999-9999-9999-999999999816',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999801',
    'Dormitorio principal', 'Paredes', 'excellent',
    'Recién pintadas (DATOS DE PRUEBA).', '{}', NULL
  ),
  (
    '99999999-9999-9999-9999-999999999817',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999801',
    'Dormitorio principal', 'Puerta', 'good',
    'Cierra correctamente (DATOS DE PRUEBA).', '{}', NULL
  ),
  (
    '99999999-9999-9999-9999-999999999818',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999801',
    'Sala de estar', 'Piso', 'excellent',
    'Sin rayones (DATOS DE PRUEBA).', '{}', NULL
  ),
  (
    '99999999-9999-9999-9999-999999999819',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999801',
    'Sala de estar', 'Ventanas', 'good',
    'Con persianas completas (DATOS DE PRUEBA).', '{}', NULL
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Ítems de la vistoria de SALIDA (10 ítems)
-- 5 cambiaron, 4 siguen iguales, 1 solo existe en la salida.
-- ----------------------------------------------------------------------------
INSERT INTO public.inspection_items (
  id, company_id, inspection_id, room, element, condition,
  description, photo_storage_paths, comparison_note
) VALUES
  (
    '99999999-9999-9999-9999-999999999821',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999802',
    'Cocina', 'Paredes', 'damaged',
    'Marca nueva en la pared junto a la mesada (DATOS DE PRUEBA).',
    ARRAY['pendiente/pared-cocina-salida.jpg'], NULL
  ),
  (
    '99999999-9999-9999-9999-999999999822',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999802',
    'Cocina', 'Piso', 'good',
    'Sin daños visibles (DATOS DE PRUEBA).', '{}', NULL
  ),
  (
    '99999999-9999-9999-9999-999999999823',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999802',
    'Cocina', 'Grifo', 'regular',
    'Goteo leve (DATOS DE PRUEBA).',
    ARRAY['pendiente/grifo-cocina-salida.jpg'],
    'Desgaste normal — nota humana de ejemplo (DATOS DE PRUEBA).'
  ),
  (
    '99999999-9999-9999-9999-999999999824',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999802',
    'Baño', 'Paredes', 'regular',
    'La mancha preexistente junto a la ducha sigue igual (DATOS DE PRUEBA).',
    ARRAY['pendiente/mancha-bano-salida.jpg'], NULL
  ),
  (
    '99999999-9999-9999-9999-999999999825',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999802',
    'Baño', 'Inodoro', 'good',
    'Funciona correctamente (DATOS DE PRUEBA).', '{}', NULL
  ),
  (
    '99999999-9999-9999-9999-999999999826',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999802',
    'Dormitorio principal', 'Paredes', 'excellent',
    'Sin cambios (DATOS DE PRUEBA).', '{}', NULL
  ),
  (
    '99999999-9999-9999-9999-999999999827',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999802',
    'Dormitorio principal', 'Puerta', 'damaged',
    'Bisagra suelta; la puerta no cierra bien (DATOS DE PRUEBA).', '{}', NULL
  ),
  (
    '99999999-9999-9999-9999-999999999828',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999802',
    'Sala de estar', 'Piso', 'good',
    'Rayones leves en la zona de paso (DATOS DE PRUEBA).', '{}', NULL
  ),
  (
    '99999999-9999-9999-9999-999999999829',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999802',
    'Sala de estar', 'Ventanas', 'missing',
    'Persiana de una ventana faltante (DATOS DE PRUEBA).', '{}', NULL
  ),
  (
    '99999999-9999-9999-9999-99999999982a',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999802',
    'Área de servicio', 'Tendedero', 'good',
    'Instalado durante el alquiler; no existía en la entrada (DATOS DE PRUEBA).', '{}', NULL
  )
ON CONFLICT (id) DO NOTHING;
