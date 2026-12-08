-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 016: formularios públicos
-- Etapa 16 (cierre de brecha): formularios públicos para clientes.
--
-- Crea, exactamente según docs/modelo-de-datos.md §16:
--   §16.1 public_forms       (formularios con enlace seguro por token)
--   §16.2 form_submissions   (envíos de los formularios públicos)
--   §16.3 form_documents     (documentos adjuntados en un envío)
--
-- Enums del modelo §2 usados aquí: form_type, form_status y
-- submission_status. Ver "Divergencias documentadas" más abajo: los
-- valores de form_type y submission_status siguen el prompt original
-- del usuario (sección 6, formularios públicos), no los valores
-- orientativos de §2, porque §2 no cubre los estados de flujo que el
-- prompt exige (received, incomplete_docs, cancelled, pending…).
--
-- ESQUEMA DE LA URL PÚBLICA
-- --------------------------
-- Cada formulario tiene un enlace público único por token:
--
--   /formularios/<secure_token>
--
-- `secure_token` es un UUID aleatorio generado en la aplicación
-- (crypto.randomUUID()); NUNCA se reutiliza el `id` de la fila como
-- token (modelo §16.1). El enlace completo es
-- `{origen de la app}/formularios/<secure_token>` y se puede compartir
-- con el cliente (WhatsApp, correo, QR). Sin sesión: la página pública
-- la sirve src/features/formularios/pages/PublicFormPage.tsx.
-- Para que esa ruta renderice sin sesión, el coordinador debe añadir
-- '/formularios/:token' a AUTH_PATHS en src/routes.tsx (mismo patrón
-- de una línea que el portal en la Etapa 13); ver
-- src/features/formularios/routes.tsx.
--
-- DIVERGENCIAS DOCUMENTADAS RESPECTO AL MODELO
-- ---------------------------------------------
-- 1. form_type: el modelo §2 lista `valuation` como quinto valor; el
--    prompt original (§6) y la ficha de esta etapa piden
--    `valuation_request` (solicitud de tasación), que es el nombre que
--    distingue el formulario de la tasación en sí (valuations, §12).
--    Enum creado aquí: rental_candidate | buyer | owner | capture |
--    valuation_request.
-- 2. submission_status: el modelo §2 lista
--    new | under_review | approved | rejected | converted. El prompt
--    original (§6) exige el flujo
--    pending | received | in_review | incomplete_docs | approved |
--    rejected | cancelled:
--      * received: el envío llega con este estado al enviarse el
--        formulario público (DEFAULT de la columna). Es el equivalente
--        del `new` del modelo.
--      * pending: el equipo aparca el envío para revisarlo más tarde
--        (triaje). Nunca lo pone el sistema solo.
--      * in_review: un humano está revisando el envío.
--      * incomplete_docs: un humano marcó que faltan documentos (la
--        marca es informativa: la revisión la hace siempre una persona;
--        NUNCA hay aprobación o rechazo automáticos).
--      * approved / rejected: decisión HUMANA, registrada con
--        reviewed_by + reviewed_at + decision_reason (ver punto 4).
--      * cancelled: el envío se cancela (p. ej. a petición del cliente
--        o por duplicado).
--    `converted` del modelo no se usa: cuando un envío aprobado genera
--    un contacto en el CRM, el vínculo queda en
--    form_submissions.contact_id y el envío sigue en `approved`.
-- 3. Extensiones de columna (mismo precedente que la Etapa 13 con
--    listing_stats.clicks_count — la ficha exige funciones que §16 no
--    tenía dónde guardar):
--      * public_forms.description (text): descripción que ve el
--        cliente en la página pública.
--      * public_forms.fields_schema (jsonb, NOT NULL, DEFAULT '[]'):
--        definición de los campos del formulario (clave, etiqueta,
--        tipo text/email/phone/date/number/select/file, obligatorio,
--        opciones para select). El constructor de formularios la edita;
--        la página pública la renderiza. Las respuestas van en
--        form_submissions.payload (jsonb, §16.2), como prevé §1.2.
--      * public_forms.is_active (boolean, NOT NULL, DEFAULT true):
--        interruptor de publicación del constructor (activo/inactivo).
--        Un formulario solo es visible en público cuando is_active es
--        true, status es 'open' y no ha caducado (expires_at).
--      * form_submissions.decision_reason (text): motivo de la
--        decisión humana (aprobado/rechazado). §16 tiene reviewed_by y
--        reviewed_at pero ninguna columna para el motivo, y la ficha
--        exige registrarlo.
--
-- REGLAS DE DECISIÓN (prompt §6, innegociables)
-- ----------------------------------------------
-- * NINGUNA decisión sobre una persona es automática: no existe
--   ningún trigger, función ni job que ponga `approved` o `rejected`.
--   Solo un usuario autenticado registra la decisión con
--   record_decision (servicio) y queda reviewed_by + reviewed_at +
--   decision_reason.
-- * La IA (Etapa 14) puede señalar documentos que faltan, pero esa
--   señal es solo informativa: el estado `incomplete_docs` lo pone un
--   humano, y no bloquea ni decide nada por sí solo. En esta etapa la
--   marca de "documentos que faltan" es determinista (campo de tipo
--   file obligatorio sin documento adjunto); ver
--   src/features/formularios/types.ts (missingDocuments).
-- * SIN criterios discriminatorios: el esquema no guarda ni evalúa
--   raza, religión, origen, sexo ni ningún atributo protegido. Los
--   campos del formulario los define la empresa; la revisión humana
--   decide sobre documentación y datos del negocio, no sobre la
--   persona.
--
-- ACCESO PÚBLICO — LEER ANTES DE TOCAR ESTE ARCHIVO
-- --------------------------------------------------
-- El formulario público lo consume un visitante SIN sesión, con la
-- clave anónima de Supabase (rol `anon`). Como en la migración 013,
-- la protección tiene DOS capas y ambas son obligatorias:
--
--   1. FILAS (esta migración): las políticas `*_public_*` de abajo
--      solo dejan, como `anon`:
--        - LEER public_forms cuando el formulario está activo,
--          abierto (status = 'open') y sin caducar.
--        - INSERTAR en form_submissions SOLO con status = 'received'
--          y SOLO sobre un formulario activo/abierto/sin caducar de
--          la misma empresa (company_id debe coincidir con el del
--          formulario).
--        - INSERTAR en form_documents SOLO para un envío de un
--          formulario activo/abierto/sin caducar de la misma empresa.
--      NO hay SELECT/UPDATE/DELETE para `anon` sobre envíos ni
--      documentos: un visitante no puede leer los envíos de nadie,
--      ni los suyos, ni modificarlos. La confirmación de envío se
--      muestra con el id generado en el cliente (mismo patrón que el
--      lead del portal en la Etapa 13: `anon` no tiene SELECT y un
--      `.select('id')` tras el insert fallaría).
--   2. COLUMNAS (capa de servicio, NO en SQL): el servicio público
--      (src/features/formularios/services/publicForms.ts) selecciona
--      SOLO las columnas de la lista blanca PUBLIC_FORM_COLUMNS.
--      NUNCA se hace `select('*')` desde la página pública. La lista
--      blanca excluye siempre: contact_id (destinatario interno),
--      created_by y cualquier dato de otros envíos.
--
-- DOCUMENTOS ADJUNTOS
-- -------------------
-- En la base solo se guarda la ruta en Supabase Storage
-- (storage_path), nunca el binario (modelo §1.1). Las rutas siguen el
-- patrón <company_id>/formularios/<submission_id>/<archivo>.
-- El bucket `form-documents` y su política de Storage para `anon`
-- NO se crean en esta migración (no existe esquema `storage` en el
-- arnés local de PGlite y el precedente de la Etapa 13 es el mismo:
-- el bucket `property-photos` quedó "por crear"): el servicio público
-- registra la metadata del documento (tipo, nombre, ruta prevista,
-- mime) y el archivo capturado desde el móvil (la entrada de archivo
-- admite cámara con capture="environment"). La subida del binario al
-- bucket es un pendiente abierto (ver informe de la Etapa 16): hasta
-- que exista, la metadata queda registrada y la revisión muestra qué
-- documentos declaró el cliente, sin inventar que el binario esté
-- guardado.
--
-- Sin secretos: este archivo no contiene contraseñas, claves ni tokens.
-- Idempotente en lo razonable: tablas con IF NOT EXISTS, políticas con
-- DROP POLICY IF EXISTS, triggers con DROP TRIGGER IF EXISTS.
-- Ejecutar después de 001–015 (depende de companies, profiles,
-- contacts y properties).
-- Row Level Security (RLS): activado en las 3 tablas nuevas, con
-- políticas de aislamiento por tenant (company_id) siguiendo el patrón
-- de 001/002. El endurecimiento por rol se revisa en la Etapa 15.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums (modelo §2, con las divergencias documentadas en el encabezado)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE form_type AS ENUM ('rental_candidate', 'buyer', 'owner', 'capture', 'valuation_request');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE form_status AS ENUM ('open', 'submitted', 'under_review', 'approved', 'rejected', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE submission_status AS ENUM ('pending', 'received', 'in_review', 'incomplete_docs', 'approved', 'rejected', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 16.1 public_forms — formularios con enlace seguro por token (sin login):
-- candidato a alquiler, comprador, propietario, captación, tasación.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.public_forms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  type form_type NOT NULL,
  title text NOT NULL,
  -- Extensión documentada (ver encabezado): descripción pública.
  description text,
  secure_token text NOT NULL,
  property_id uuid REFERENCES public.properties (id),
  contact_id uuid REFERENCES public.contacts (id),
  expires_at timestamptz,
  status form_status NOT NULL DEFAULT 'open',
  -- Extensión documentada (ver encabezado): interruptor activo/inactivo.
  is_active boolean NOT NULL DEFAULT true,
  -- Extensión documentada (ver encabezado): definición de campos
  -- (clave, etiqueta, tipo, obligatorio, opciones para select).
  fields_schema jsonb NOT NULL DEFAULT '[]',
  created_by uuid REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT public_forms_secure_token_unique UNIQUE (secure_token)
);

DROP TRIGGER IF EXISTS trg_public_forms_updated_at ON public.public_forms;
CREATE TRIGGER trg_public_forms_updated_at
  BEFORE UPDATE ON public.public_forms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_public_forms_company_id ON public.public_forms (company_id);
CREATE INDEX IF NOT EXISTS idx_public_forms_property_id ON public.public_forms (property_id);
CREATE INDEX IF NOT EXISTS idx_public_forms_contact_id ON public.public_forms (contact_id);
-- Índices §21 del modelo: (company_id, status); más (company_id, type)
-- para el filtro del panel de formularios.
CREATE INDEX IF NOT EXISTS idx_public_forms_company_status ON public.public_forms (company_id, status);
CREATE INDEX IF NOT EXISTS idx_public_forms_company_type ON public.public_forms (company_id, type);

-- ----------------------------------------------------------------------------
-- 16.2 form_submissions — envíos de los formularios públicos.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.form_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  public_form_id uuid NOT NULL REFERENCES public.public_forms (id),
  contact_id uuid REFERENCES public.contacts (id),
  payload jsonb NOT NULL DEFAULT '{}',
  status submission_status NOT NULL DEFAULT 'received',
  reviewed_by uuid REFERENCES public.profiles (id),
  reviewed_at timestamptz,
  -- Extensión documentada (ver encabezado): motivo de la decisión humana.
  decision_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_form_submissions_updated_at ON public.form_submissions;
CREATE TRIGGER trg_form_submissions_updated_at
  BEFORE UPDATE ON public.form_submissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_form_submissions_company_id ON public.form_submissions (company_id);
CREATE INDEX IF NOT EXISTS idx_form_submissions_public_form_id ON public.form_submissions (public_form_id);
CREATE INDEX IF NOT EXISTS idx_form_submissions_contact_id ON public.form_submissions (contact_id);
-- Índice §21 del modelo: (company_id, status) para el filtro del panel.
CREATE INDEX IF NOT EXISTS idx_form_submissions_company_status ON public.form_submissions (company_id, status);

-- ----------------------------------------------------------------------------
-- 16.3 form_documents — documentos adjuntados en un envío
-- (RG, comprobante de ingresos…).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.form_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  form_submission_id uuid NOT NULL REFERENCES public.form_submissions (id) ON DELETE CASCADE,
  document_type text NOT NULL,
  file_name text NOT NULL,
  storage_path text NOT NULL,
  mime_type text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_form_documents_updated_at ON public.form_documents;
CREATE TRIGGER trg_form_documents_updated_at
  BEFORE UPDATE ON public.form_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_form_documents_company_id ON public.form_documents (company_id);
CREATE INDEX IF NOT EXISTS idx_form_documents_form_submission_id ON public.form_documents (form_submission_id);
-- Búsqueda de documentos por envío y tipo (marca de documentos que faltan).
CREATE INDEX IF NOT EXISTS idx_form_documents_submission_type ON public.form_documents (form_submission_id, document_type);

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS) — aislamiento por tenant, patrón de 001/002
-- ----------------------------------------------------------------------------
ALTER TABLE public.public_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_documents ENABLE ROW LEVEL SECURITY;

-- Aislamiento por empresa para usuarios autenticados.
DROP POLICY IF EXISTS public_forms_tenant_isolation ON public.public_forms;
CREATE POLICY public_forms_tenant_isolation ON public.public_forms
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS form_submissions_tenant_isolation ON public.form_submissions;
CREATE POLICY form_submissions_tenant_isolation ON public.form_submissions
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS form_documents_tenant_isolation ON public.form_documents;
CREATE POLICY form_documents_tenant_isolation ON public.form_documents
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- ----------------------------------------------------------------------------
-- Políticas públicas (`anon`): solo lo que el formulario público
-- necesita, nada más. La segunda capa de protección (columnas) vive en
-- el servicio público (lista blanca PUBLIC_FORM_COLUMNS); ver el
-- encabezado de este archivo.
-- ----------------------------------------------------------------------------

-- Lectura pública de formularios: SOLO los activos, abiertos y sin
-- caducar. Un formulario inactivo, caducado o en otro estado NO es
-- legible como `anon`, ni siquiera su existencia.
DROP POLICY IF EXISTS public_forms_public_read ON public.public_forms;
CREATE POLICY public_forms_public_read ON public.public_forms
  FOR SELECT TO anon
  USING (is_active AND status = 'open' AND (expires_at IS NULL OR expires_at > now()));

-- El visitante envía el formulario: solo INSERT, solo con
-- status = 'received', solo sobre un formulario activo/abierto/sin
-- caducar de la misma empresa. No hay SELECT/UPDATE/DELETE para
-- `anon` sobre form_submissions.
DROP POLICY IF EXISTS form_submissions_public_insert ON public.form_submissions;
CREATE POLICY form_submissions_public_insert ON public.form_submissions
  FOR INSERT TO anon
  WITH CHECK (
    status = 'received'
    AND EXISTS (
      SELECT 1 FROM public.public_forms f
      WHERE f.id = public_form_id
        AND f.company_id = company_id
        AND f.is_active
        AND f.status = 'open'
        AND (f.expires_at IS NULL OR f.expires_at > now())
    )
  );

-- El visitante adjunta documentos a su envío: solo INSERT, solo para
-- un envío de un formulario activo/abierto/sin caducar de la misma
-- empresa. No hay SELECT/UPDATE/DELETE para `anon` sobre
-- form_documents.
DROP POLICY IF EXISTS form_documents_public_insert ON public.form_documents;
CREATE POLICY form_documents_public_insert ON public.form_documents
  FOR INSERT TO anon
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.form_submissions s
      JOIN public.public_forms f ON f.id = s.public_form_id
      WHERE s.id = form_submission_id
        AND s.company_id = form_documents.company_id
        AND f.is_active
        AND f.status = 'open'
        AND (f.expires_at IS NULL OR f.expires_at > now())
    )
  );

-- ============================================================================
-- Permisos (GRANTs) — las políticas RLS de arriba no bastan por sí
-- solas: PostgREST actúa como `anon` y necesita permisos de tabla
-- explícitos. Solo lo que el formulario público necesita: lectura de
-- formularios activos y creación de envíos y documentos. Sin GRANTs,
-- el formulario público fallaría con "permission denied" en un
-- Supabase real (mismo defecto que la Etapa 13 detectó en el portal).
-- ============================================================================
GRANT SELECT ON public.public_forms TO anon;
GRANT INSERT ON public.form_submissions TO anon;
GRANT INSERT ON public.form_documents TO anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.public_forms TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.form_submissions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.form_documents TO authenticated;
