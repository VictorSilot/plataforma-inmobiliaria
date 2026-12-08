-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed Etapa 16: formularios públicos
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ningún cliente, inmueble ni documento real.
--
-- Uso (Supabase, después de aplicar las migraciones 001–016 y de haber
-- aplicado supabase/seed/seed.sql):
--   psql / SQL Editor: ejecutar este archivo.
--
-- Reutiliza la empresa de demostración de seed.sql
-- (11111111-1111-1111-1111-111111111111) y crea:
--   * 1 formulario ACTIVO de candidato a alquiler (con 5 campos: nombre,
--     correo, teléfono, comprobante de ingresos [archivo obligatorio] y
--     RG [archivo obligatorio]),
--   * 1 formulario ACTIVO de comprador (con 4 campos: nombre, correo,
--     teléfono y presupuesto),
--   * 1 envío RECIBIDO del formulario de candidato a alquiler, con 1
--     documento (comprobante de ingresos). El documento RG falta a
--     propósito: la página de revisión debe marcarlo como documento
--     que falta (campo file obligatorio sin documento adjunto).
--
-- Los tokens públicos son UUID fijos de prueba. La URL pública de cada
-- formulario es /formularios/<secure_token> (ver migración 016).
-- Los storage_path siguen el patrón
-- <company_id>/formularios/<submission_id>/<archivo> (ver migración
-- 016): la metadata queda registrada; el bucket `form-documents` y la
-- subida del binario son un pendiente abierto (ver informe de la
-- Etapa 16).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Formularios de prueba (activos y abiertos).
-- ----------------------------------------------------------------------------
INSERT INTO public.public_forms (
  id, company_id, type, title, description, secure_token,
  property_id, contact_id, expires_at, status, is_active,
  fields_schema, created_by
) VALUES
  ('16161616-1616-1616-1616-161616161616',
   '11111111-1111-1111-1111-111111111111',
   'rental_candidate',
   'Formulario de candidato a alquiler (PRUEBA)',
   'Formulario de prueba para candidatos a alquiler: datos de contacto y documentos.',
   'a1616161-6161-4616-8616-161616161616',
   NULL, NULL, NULL, 'open', true,
   '[
     {"key": "full_name", "label": "Nombre completo", "type": "text", "required": true},
     {"key": "email", "label": "Correo electrónico", "type": "email", "required": true},
     {"key": "phone", "label": "Teléfono / WhatsApp", "type": "phone", "required": true},
     {"key": "proof_of_income", "label": "Comprobante de ingresos", "type": "file", "required": true},
     {"key": "rg", "label": "RG (documento de identidad)", "type": "file", "required": true}
   ]'::jsonb,
   NULL),
  ('27272727-2727-2727-2727-272727272727',
   '11111111-1111-1111-1111-111111111111',
   'buyer',
   'Formulario de comprador (PRUEBA)',
   'Formulario de prueba para compradores interesados.',
   'a2727272-7272-4727-8727-272727272727',
   NULL, NULL, NULL, 'open', true,
   '[
     {"key": "full_name", "label": "Nombre completo", "type": "text", "required": true},
     {"key": "email", "label": "Correo electrónico", "type": "email", "required": true},
     {"key": "phone", "label": "Teléfono / WhatsApp", "type": "phone", "required": false},
     {"key": "budget", "label": "Presupuesto máximo (R$)", "type": "number", "required": false}
   ]'::jsonb,
   NULL)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Envío de prueba: recibido, del formulario de candidato a alquiler.
-- ----------------------------------------------------------------------------
INSERT INTO public.form_submissions (
  id, company_id, public_form_id, contact_id,
  payload, status, reviewed_by, reviewed_at, decision_reason
) VALUES (
  '38383838-3838-3838-3838-383838383838',
  '11111111-1111-1111-1111-111111111111',
  '16161616-1616-1616-1616-161616161616',
  NULL,
  '{"full_name": "Candidato de Prueba (DATOS DE PRUEBA)", "email": "candidato@prueba.invalid", "phone": "+55 67 99999-0016"}'::jsonb,
  'received',
  NULL, NULL, NULL
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Documento de prueba del envío: solo el comprobante de ingresos.
-- El RG falta a propósito (ver encabezado): la revisión debe marcarlo
-- como documento que falta.
-- ----------------------------------------------------------------------------
INSERT INTO public.form_documents (
  id, company_id, form_submission_id,
  document_type, file_name, storage_path, mime_type
) VALUES (
  '49494949-4949-4949-4949-494949494949',
  '11111111-1111-1111-1111-111111111111',
  '38383838-3838-3838-3838-383838383838',
  'proof_of_income',
  'comprobante-ingresos-prueba.pdf',
  '11111111-1111-1111-1111-111111111111/formularios/38383838-3838-3838-3838-383838383838/comprobante-ingresos-prueba.pdf',
  'application/pdf'
)
ON CONFLICT (id) DO NOTHING;
