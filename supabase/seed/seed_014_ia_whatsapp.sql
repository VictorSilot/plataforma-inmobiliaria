-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed de la Etapa 14
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ninguna empresa, persona, inmueble ni documento real.
-- Los números de teléfono son del rango de prueba +55 67 99999-XXXX,
-- ya usados por los seeds anteriores; ningún mensaje de este seed se
-- envió a ningún número real (los mensajes salientes quedan en estado
-- 'simulated': modo simulación, ver la migración 014).
--
-- Uso (Supabase, después de aplicar las migraciones 001–014 y los seeds
-- anteriores):
--   1. Aplicar supabase/seed/seed.sql (empresa de demostración).
--   2. Aplicar supabase/seed/seed_003_crm.sql (contactos de prueba).
--   3. Aplicar supabase/seed/seed_005_corredores_visitas.sql (visitas).
--   4. Aplicar supabase/seed/seed_007_alquileres.sql (cargos de alquiler).
--   5. Aplicar este archivo.
--
-- Reutiliza la empresa de demostración de seed.sql (UUID fijo
-- 11111111-1111-1111-1111-111111111111), el inquilino de prueba
-- 66666666-6666-6666-6666-666666666666 ("João Inquilino de Prueba",
-- WhatsApp +55 67 99999-6666), el comprador de prueba
-- 44444444-4444-4444-4444-444444444445 ("Comprador Prueba (DATOS DE
-- PRUEBA)", WhatsApp +55 67 99999-4445), la visita de prueba
-- 77777777-7777-7777-7777-777777777771 (agendada, seed_005) y el cargo
-- de alquiler de prueba 99999999-9999-9999-9999-999999999914
-- (2026-03, R$ 2.000,00, vencimiento 2026-03-10, estado 'overdue',
-- seed_007).
--
-- Crea:
--   * 2 plantillas de WhatsApp de prueba (recordatorio de vencimiento
--     y confirmación de visita), con variables {{...}}.
--   * 2 mensajes de prueba: 1 saliente en modo SIMULACIÓN (recordatorio
--     de vencimiento al inquilino; NUNCA enviado) y 1 entrante
--     'received' (consulta del comprador por WhatsApp).
--   * 2 recordatorios de prueba: 1 de vencimiento de alquiler (cargo
--     2026-03) y 1 de visita (visita 77777777-...-777777777771).
--
-- CONSENTIMIENTO DE PRUEBA: los dos contactos destinatarios NO tenían
-- consentimiento registrado en los seeds anteriores, y la regla de la
-- Etapa 14 prohíbe encolar mensajes sin consentimiento. Este seed
-- registra consentimiento de WhatsApp DE PRUEBA para ambos contactos
-- (consent_lgpd_at / consent_lgpd_source, con la marca "prueba") antes
-- de crear los mensajes. Sin ese paso, el servicio de mensajería
-- rechazaría los envíos.
--
-- Todas las inserciones son idempotentes (ON CONFLICT DO NOTHING /
-- ON CONFLICT DO UPDATE solo para el consentimiento de prueba).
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
-- Consentimiento de WhatsApp DE PRUEBA para los dos contactos destinatarios.
-- Sin consentimiento no se encola ningún mensaje (regla de la Etapa 14).
-- ----------------------------------------------------------------------------
UPDATE public.contacts
SET consent_lgpd_at = now() - interval '5 days',
    consent_lgpd_source = 'formulario de captación (prueba) — consentimiento WhatsApp'
WHERE id IN (
  '66666666-6666-6666-6666-666666666666',
  '44444444-4444-4444-4444-444444444445'
)
AND company_id = '11111111-1111-1111-1111-111111111111';

-- ----------------------------------------------------------------------------
-- Plantillas de WhatsApp de prueba
-- ----------------------------------------------------------------------------
INSERT INTO public.message_templates (
  id, company_id, name, channel, subject, body, is_active
) VALUES
  (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01',
    '11111111-1111-1111-1111-111111111111',
    'recordatorio_vencimiento',
    'whatsapp',
    NULL,
    'Hola {{nombre}}, te recordamos que tu alquiler de {{valor}} vence el {{vencimiento}} (referencia {{referencia}}). Si ya pagaste, ignora este mensaje. (DATOS DE PRUEBA)',
    true
  ),
  (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02',
    '11111111-1111-1111-1111-111111111111',
    'confirmacion_visita',
    'whatsapp',
    NULL,
    'Hola {{nombre}}, confirmamos tu visita al inmueble {{inmueble}} el {{fecha}} a las {{hora}}. ¡Te esperamos! (DATOS DE PRUEBA)',
    true
  )
ON CONFLICT (company_id, name, channel) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Mensajes de prueba
--   1. Saliente SIMULADO: recordatorio de vencimiento al inquilino.
--      Estado 'simulated': compuesto y guardado, NUNCA enviado a Meta
--      ni a ningún número real (no hay credenciales de WhatsApp).
--   2. Entrante 'received': consulta del comprador por WhatsApp.
-- ----------------------------------------------------------------------------
INSERT INTO public.messages (
  id, company_id, contact_id, template_id, channel, direction, status,
  subject, body, metadata, sent_at, created_by
) VALUES
  (
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '11111111-1111-1111-1111-111111111111',
    '66666666-6666-6666-6666-666666666666',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01',
    'whatsapp', 'outbound', 'simulated',
    NULL,
    'Hola João Inquilino de Prueba, te recordamos que tu alquiler de R$ 2.000,00 vence el 10/03/2026 (referencia 2026-03). Si ya pagaste, ignora este mensaje. (DATOS DE PRUEBA)',
    '{"mode": "simulated", "reason": "WhatsApp no configurado: sin credenciales de Meta (DATOS DE PRUEBA)"}'::jsonb,
    NULL,
    NULL
  ),
  (
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2',
    '11111111-1111-1111-1111-111111111111',
    '44444444-4444-4444-4444-444444444445',
    NULL,
    'whatsapp', 'inbound', 'received',
    NULL,
    'Hola, ¿sigue disponible el apartamento del centro? (DATOS DE PRUEBA)',
    '{"provider_message_id": null, "note": "Mensaje entrante de prueba; la recepción real por webhook llega en la Etapa 15"}'::jsonb,
    NULL,
    NULL
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Recordatorios de prueba
--   1. Vencimiento de alquiler: cargo 2026-03 (overdue, R$ 2.000,00).
--   2. Visita: visita agendada 77777777-...-777777777771 (seed_005).
-- user_id queda NULL: el destinatario interno se asigna en la aplicación
-- (el perfil de prueba 22222222-... solo existe en el arnés local).
-- ----------------------------------------------------------------------------
INSERT INTO public.reminders (
  id, company_id, user_id, related_entity_type, related_entity_id,
  title, message, remind_at, status
) VALUES
  (
    'cccccccc-cccc-cccc-cccc-cccccccccc01',
    '11111111-1111-1111-1111-111111111111',
    NULL,
    'rent_charge',
    '99999999-9999-9999-9999-999999999914',
    'Vencimiento de alquiler 2026-03 (DATOS DE PRUEBA)',
    'El alquiler de marzo (R$ 2.000,00) del inquilino João Inquilino de Prueba está vencido desde el 10/03/2026. Enviar recordatorio por WhatsApp (solo con consentimiento).',
    now() + interval '1 day',
    'pending'
  ),
  (
    'cccccccc-cccc-cccc-cccc-cccccccccc02',
    '11111111-1111-1111-1111-111111111111',
    NULL,
    'visit',
    '77777777-7777-7777-7777-777777777771',
    'Confirmar visita al apartamento APT-9001 (DATOS DE PRUEBA)',
    'Visita agendada con el comprador de prueba. Confirmar por WhatsApp 24 h antes.',
    now() + interval '2 hours',
    'pending'
  )
ON CONFLICT (id) DO NOTHING;
