-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed Etapa 10: evaluaciones y PTAM
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ningún inmueble, persona, comparable ni documento real.
-- Las fuentes de los comparables son ejemplos de prueba (dominios
-- .invalid, que no existen): no son valores de mercado reales.
--
-- Uso (Supabase, después de aplicar las migraciones 001–010 y de haber
-- aplicado supabase/seed/seed.sql y seed_004_inmuebles.sql):
--   psql / SQL Editor: ejecutar este archivo.
--
-- Reutiliza la empresa de demostración de seed.sql
-- (11111111-1111-1111-1111-111111111111), el inmueble APT-0001 de
-- seed_004 (66666666-6666-6666-6666-666666666666), la solicitante
-- Propietaria de Prueba Uno (44444444-4444-4444-4444-444444444444) y el
-- corredor evaluador de prueba (66666666-6666-6666-6666-666666666666).
--
-- Crea:
--   * 1 evaluación de prueba del APT-0001 (finalidad venta, método
--     comparativo, estado 'done': cálculo concluido),
--   * 3 comparables de prueba vinculados a esa evaluación, TODOS CON
--     FUENTE registrada (portal, base interna y corretor), con sus
--     ajustes introducidos por el evaluador,
--   * 3 líneas de memoria de cálculo (valuation_items) con el valor
--     ajustado de cada comparable,
--   * 1 comparable de prueba en la biblioteca general (sin evaluación
--     asignada) para probar los filtros.
--
-- MATEMÁTICA DEL VALOR ESTIMADO (verificable a mano):
--   Comparable 1: valor R$ 430.000,00 + ajuste R$ 10.000,00
--                 = ajustado R$ 440.000,00 (factor 440000/430000 = 1,0233)
--   Comparable 2: valor R$ 470.000,00 + ajuste -R$ 15.000,00
--                 = ajustado R$ 455.000,00 (factor 455000/470000 = 0,9681)
--   Comparable 3: valor R$ 460.000,00 + ajuste R$ 5.000,00
--                 = ajustado R$ 465.000,00 (factor 465000/460000 = 1,0109)
--   Suma de ajustados: 440.000 + 455.000 + 465.000 = R$ 1.360.000,00
--   Valor estimado (promedio simple): 1.360.000 / 3 = R$ 453.333,33
--   Valor concluido de la evaluación: R$ 453.333,33 (= el estimado).
--
-- ESTADO DEL PTAM DE PRUEBA: la evaluación está en estado 'done'
-- (cálculo concluido) pero approved_by/approved_at son NULL: el PTAM
-- es un BORRADOR pendiente de aprobación por un profesional. La
-- aplicación nunca lo presenta como final hasta que alguien lo apruebe.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Evaluación de prueba del APT-0001.
-- ----------------------------------------------------------------------------
INSERT INTO public.valuations (
  id, company_id, property_id, requester_id, appraiser_id,
  purpose, method, market_data,
  conclusion_value, conclusion_notes, status,
  pdf_storage_path, requested_at, delivered_at,
  approved_by, approved_at
) VALUES (
  'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1',
  '11111111-1111-1111-1111-111111111111',
  '66666666-6666-6666-6666-666666666666',
  '44444444-4444-4444-4444-444444444444',
  '66666666-6666-6666-6666-666666666666',
  'sale', 'comparative',
  '{"indice_referencia": "Índice de ejemplo (PRUEBA)", "fuente_datos_mercado": "Base interna de prueba"}'::jsonb,
  453333.33,
  'Valor concluido igual al promedio de los comparables ajustados. Fundamentación de prueba: los tres comparables son del mismo barrio y de características similares al inmueble evaluado.',
  'done',
  NULL, '2026-12-08 10:00:00+00', NULL,
  NULL, NULL
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Comparables de prueba vinculados a la evaluación (TODOS CON FUENTE).
-- Los valores por m² son value / built_area_m2 (o total si no hay
-- construida): 430000/70 = 6.142,86; 470000/90 = 5.222,22;
-- 460000/80 = 5.750,00.
-- ----------------------------------------------------------------------------
INSERT INTO public.comparables (
  id, company_id, valuation_id, property_id, source,
  address_neighborhood, address_city, type,
  total_area_m2, built_area_m2, bedrooms, condition,
  value, value_per_m2, reference_date, source_url, notes
) VALUES
  ('b1b1b1b1-b1b1-b1b1-b1b1-b1b1b1b1b1b1',
   '11111111-1111-1111-1111-111111111111',
   'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1',
   NULL, 'portal',
   'Centro', 'Campo Grande', 'apartment',
   80.00, 70.00, 2, 'good',
   430000.00, 6142.86, '2026-11-20',
   'https://ejemplo.invalid/anuncio-1 (PRUEBA, no existe)',
   'Comparable de prueba 1: apartamento 2 dormitorios en el Centro. Ajuste +R$ 10.000,00 por reforma reciente en la cocina.'),
  ('b2b2b2b2-b2b2-b2b2-b2b2-b2b2b2b2b2b2',
   '11111111-1111-1111-1111-111111111111',
   'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1',
   NULL, 'internal',
   'Centro', 'Campo Grande', 'apartment',
   95.00, 90.00, 3, 'regular',
   470000.00, 5222.22, '2026-11-05',
   NULL,
   'Comparable de prueba 2: apartamento 3 dormitorios vendido por la propia inmobiliaria (base interna). Ajuste -R$ 15.000,00 por estado de conservación regular.'),
  ('b3b3b3b3-b3b3-b3b3-b3b3-b3b3b3b3b3b3',
   '11111111-1111-1111-1111-111111111111',
   'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1',
   NULL, 'broker',
   'Centro', 'Campo Grande', 'apartment',
   85.00, 80.00, 2, 'excellent',
   460000.00, 5750.00, '2026-11-28',
   NULL,
   'Comparable de prueba 3: apartamento 2 dormitorios, dato aportado por un corretor colega. Ajuste +R$ 5.000,00 por varanda gourmet.')
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Comparable de prueba en la biblioteca general (sin evaluación).
-- ----------------------------------------------------------------------------
INSERT INTO public.comparables (
  id, company_id, valuation_id, property_id, source,
  address_neighborhood, address_city, type,
  total_area_m2, built_area_m2, bedrooms, condition,
  value, value_per_m2, reference_date, source_url, notes
) VALUES (
  'b4b4b4b4-b4b4-b4b4-b4b4-b4b4b4b4b4b4',
  '11111111-1111-1111-1111-111111111111',
  NULL, NULL, 'portal',
  'Jardim dos Estados', 'Campo Grande', 'house',
  300.00, 150.00, 3, 'excellent',
  850000.00, 5666.67, '2026-11-15',
  'https://ejemplo.invalid/anuncio-2 (PRUEBA, no existe)',
  'Comparable de biblioteca (PRUEBA): casa 3 dormitorios, sin evaluación asignada.'
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Memoria de cálculo de prueba (valuation_items).
-- Ajustados: 440.000,00 + 455.000,00 + 465.000,00 = 1.360.000,00.
-- Promedio: 1.360.000,00 / 3 = R$ 453.333,33 (valor estimado y
-- concluido de la evaluación).
-- ----------------------------------------------------------------------------
INSERT INTO public.valuation_items (
  id, company_id, valuation_id, comparable_id,
  description, factor, adjusted_value, sort_order
) VALUES
  ('c1c1c1c1-c1c1-c1c1-c1c1-c1c1c1c1c1c1',
   '11111111-1111-1111-1111-111111111111',
   'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1',
   'b1b1b1b1-b1b1-b1b1-b1b1-b1b1b1b1b1b1',
   'Comparable 1 (portal, Centro): valor R$ 430.000,00 + ajuste R$ 10.000,00 por reforma reciente en la cocina.',
   1.0233, 440000.00, 0),
  ('c2c2c2c2-c2c2-c2c2-c2c2-c2c2c2c2c2c2',
   '11111111-1111-1111-1111-111111111111',
   'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1',
   'b2b2b2b2-b2b2-b2b2-b2b2-b2b2b2b2b2b2',
   'Comparable 2 (base interna, Centro): valor R$ 470.000,00 + ajuste -R$ 15.000,00 por estado de conservación regular.',
   0.9681, 455000.00, 1),
  ('c3c3c3c3-c3c3-c3c3-c3c3-c3c3c3c3c3c3',
   '11111111-1111-1111-1111-111111111111',
   'a1a1a1a1-a1a1-a1a1-a1a1-a1a1a1a1a1a1',
   'b3b3b3b3-b3b3-b3b3-b3b3-b3b3b3b3b3b3',
   'Comparable 3 (corretor, Centro): valor R$ 460.000,00 + ajuste R$ 5.000,00 por varanda gourmet.',
   1.0109, 465000.00, 2)
ON CONFLICT (id) DO NOTHING;
