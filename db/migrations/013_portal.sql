-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 013: portal público
-- Etapa 13: Portal público.
--
-- Crea, exactamente según docs/modelo-de-datos.md:
--   §15.1 public.listings            (anuncios publicados de inmuebles)
--   §15.2 public.listing_stats       (estadísticas del anuncio)
--   §15.3 public.listing_inquiries  (consultas recibidas desde el portal)
--
-- Enums del modelo §2 usados aquí: listing_status
-- (draft | published | paused | sold | rented | archived) e
-- inquiry_status (new | contacted | qualified | discarded | converted).
--
-- Extensión documentada respecto al modelo §15.2 (exigida por la ficha
-- de la Etapa 13 del plan de ejecución, mismo precedente que las
-- Etapas 8, 9 y 11):
--   * listing_stats.clicks_count (integer, NOT NULL, DEFAULT 0): la
--     ficha pide estadísticas de clics (p. ej. clic en el botón de
--     WhatsApp o en "contactar") y §15.2 no tenía columna para
--     guardarlos. Los clics se registran con record_listing_event()
--     y NUNCA se presentan solos como indicador de calidad: la UI del
--     panel los muestra siempre junto a visitas y consultas recibidas
--     (ver src/features/portal/pages/PublishControlPage.tsx).
--
-- PUBLICACIÓN Y DATOS PÚBLICOS — LEER ANTES DE TOCAR ESTE ARCHIVO
-- ------------------------------------------------------------------
-- El portal público lo consume un visitante SIN sesión, con la clave
-- anónima de Supabase (rol `anon`). RLS no puede restringir COLUMNAS,
-- solo filas, así que la protección de los datos públicos tiene DOS
-- capas y ambas son obligatorias:
--
--   1. FILAS (esta migración): las políticas `*_public_*` de abajo
--      solo dejan ver, como `anon`, los anuncios con
--      status = 'published' y los inmuebles/fotos de esos anuncios.
--      Nada más: ningún inmueble sin publicar, ningún dato de otra
--      empresa, ningún documento interno es legible como `anon`.
--   2. COLUMNAS (capa de servicio, NO en SQL): el servicio público
--      (src/features/portal/services/publicPortal.ts) selecciona
--      SOLO las columnas de la lista blanca PUBLIC_*_COLUMNS.
--      NUNCA se hace `select('*')` desde el portal. La lista blanca
--      excluye siempre: datos del propietario (owner_id), dirección
--      exacta (calle, número, complemento, CEP), coordenadas,
--      matrícula/IPTU, condiciones de negociación, comisiones,
--      valores internos y seo_data.
--
-- Escrituras públicas (formulario de contacto y solicitud de visita):
-- el visitante crea su consulta sin sesión. Las políticas de INSERT
-- para `anon` son deliberadamente estrechas (WITH CHECK sobre los
-- valores que el formulario puede escribir) y están documentadas en
-- cada política. El visitante NO puede leer contactos, interacciones
-- ni visitas de nadie: solo insertar su propia consulta como lead
-- con origin = 'portal'. La protección anti-spam (límite por IP,
-- CAPTCHA) es endurecimiento de la Etapa 15 (ver arquitectura §12.2);
-- mientras tanto, el panel de leads permite descartar consultas.
--
-- Funciones SECURITY DEFINER (mínima exposición, solo lo público):
--   * record_listing_event(p_listing_id, p_event): registra un evento
--     ('view' | 'click' | 'inquiry') en listing_stats. Es la ÚNICA vía
--     por la que `anon` modifica estadísticas; no hay UPDATE directo.
--   * portal_visit_broker(p_listing_id): devuelve el corredor que
--     atiende una solicitud de visita del portal (captador activo del
--     inmueble, o si no lo hay, cualquier corredor activo de la
--     empresa). Devuelve SOLO un uuid, ningún dato interno.
--   * company_public_contact(p_company_id): devuelve SOLO el nombre
--     comercial y el teléfono público de la empresa (para el botón
--     de WhatsApp del portal). Ningún otro dato de la empresa.
--
-- Sincronización con el estado del inmueble: cuando un inmueble pasa
-- a 'rented' o 'sold', el trigger trg_sync_listing_status_on_property
-- mueve su anuncio publicado al mismo estado, de modo que deja de
-- aparecer en el portal sin intervención manual (arquitectura §12.2).
-- Volver a 'available' NO republica solo: la republicación es una
-- decisión explícita del equipo (panel de publicación).
--
-- Sin secretos: este archivo no contiene contraseñas, claves ni tokens.
-- Idempotente en lo razonable: tablas con IF NOT EXISTS, políticas con
-- DROP POLICY IF EXISTS, triggers con DROP TRIGGER IF EXISTS.
-- Ejecutar después de 001–005 (depende de companies, contacts,
-- contact_interactions, properties, property_media, captures, brokers
-- y visits).
-- Row Level Security (RLS): activado en las 3 tablas nuevas, con
-- políticas de aislamiento por tenant (company_id) siguiendo el patrón
-- de 001/002. El endurecimiento por rol se revisa en la Etapa 15.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums (modelo §2; solo los usados por las tablas de esta migración)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE listing_status AS ENUM ('draft', 'published', 'paused', 'sold', 'rented', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE inquiry_status AS ENUM ('new', 'contacted', 'qualified', 'discarded', 'converted');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 15.1 listings — un anuncio publicado es una vista de un inmueble; el
-- inmueble sigue siendo la fuente de verdad.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  property_id uuid NOT NULL REFERENCES public.properties (id),
  status listing_status NOT NULL DEFAULT 'draft',
  is_featured boolean NOT NULL DEFAULT false,
  priority integer NOT NULL DEFAULT 0,
  public_title text,
  public_description text,
  seo_data jsonb NOT NULL DEFAULT '{}',
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT listings_one_per_property UNIQUE (property_id)
);

DROP TRIGGER IF EXISTS trg_listings_updated_at ON public.listings;
CREATE TRIGGER trg_listings_updated_at
  BEFORE UPDATE ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_listings_company_id ON public.listings (company_id);
CREATE INDEX IF NOT EXISTS idx_listings_property_id ON public.listings (property_id);
-- Índices §21 del modelo: (company_id, status) y
-- (company_id, is_featured, priority).
CREATE INDEX IF NOT EXISTS idx_listings_company_status ON public.listings (company_id, status);
CREATE INDEX IF NOT EXISTS idx_listings_company_featured_priority
  ON public.listings (company_id, is_featured, priority);

-- ----------------------------------------------------------------------------
-- 15.2 listing_stats — estadísticas del anuncio. Se actualiza por
-- eventos (record_listing_event); no es auditoría.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.listing_stats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  listing_id uuid NOT NULL REFERENCES public.listings (id) ON DELETE CASCADE,
  views_count integer NOT NULL DEFAULT 0,
  contacts_count integer NOT NULL DEFAULT 0,
  favorites_count integer NOT NULL DEFAULT 0,
  -- Extensión documentada (ver encabezado): la ficha de la Etapa 13
  -- pide estadísticas de clics y §15.2 no tenía columna para ellos.
  clicks_count integer NOT NULL DEFAULT 0,
  last_viewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT listing_stats_one_per_listing UNIQUE (listing_id)
);

DROP TRIGGER IF EXISTS trg_listing_stats_updated_at ON public.listing_stats;
CREATE TRIGGER trg_listing_stats_updated_at
  BEFORE UPDATE ON public.listing_stats
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_listing_stats_company_id ON public.listing_stats (company_id);
CREATE INDEX IF NOT EXISTS idx_listing_stats_listing_id ON public.listing_stats (listing_id);

-- ----------------------------------------------------------------------------
-- 15.3 listing_inquiries — consultas recibidas desde el portal
-- (visitante no autenticado).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.listing_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  listing_id uuid NOT NULL REFERENCES public.listings (id),
  contact_id uuid REFERENCES public.contacts (id),
  visitor_name text NOT NULL,
  visitor_email citext,
  visitor_phone varchar(20),
  message text,
  status inquiry_status NOT NULL DEFAULT 'new',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_listing_inquiries_updated_at ON public.listing_inquiries;
CREATE TRIGGER trg_listing_inquiries_updated_at
  BEFORE UPDATE ON public.listing_inquiries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_listing_inquiries_company_id ON public.listing_inquiries (company_id);
CREATE INDEX IF NOT EXISTS idx_listing_inquiries_listing_id ON public.listing_inquiries (listing_id);
CREATE INDEX IF NOT EXISTS idx_listing_inquiries_contact_id
  ON public.listing_inquiries (contact_id) WHERE contact_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_listing_inquiries_company_status
  ON public.listing_inquiries (company_id, status);

-- ----------------------------------------------------------------------------
-- Funciones SECURITY DEFINER de superficie pública mínima.
-- Solo exponen lo que el portal necesita; re-aplican manualmente la
-- comprobación de "anuncio publicado" que RLS haría por ellas.
-- ----------------------------------------------------------------------------

-- Registra un evento del portal en listing_stats (vista, clic o
-- consulta). Crea la fila de estadísticas si no existe. Es la única
-- vía por la que `anon` toca las estadísticas: no hay política de
-- UPDATE directo para `anon` sobre listing_stats.
CREATE OR REPLACE FUNCTION public.record_listing_event(
  p_listing_id uuid,
  p_event text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid;
BEGIN
  IF p_event NOT IN ('view', 'click', 'inquiry') THEN
    RAISE EXCEPTION 'Evento de portal no válido: %', p_event;
  END IF;

  SELECT company_id INTO v_company_id
  FROM public.listings
  WHERE id = p_listing_id AND status = 'published';
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Anuncio no publicado o inexistente: %', p_listing_id;
  END IF;

  INSERT INTO public.listing_stats (
    company_id, listing_id, views_count, contacts_count,
    favorites_count, clicks_count, last_viewed_at
  ) VALUES (
    v_company_id, p_listing_id,
    CASE WHEN p_event = 'view' THEN 1 ELSE 0 END,
    CASE WHEN p_event = 'inquiry' THEN 1 ELSE 0 END,
    0,
    CASE WHEN p_event = 'click' THEN 1 ELSE 0 END,
    CASE WHEN p_event = 'view' THEN now() ELSE NULL END
  )
  ON CONFLICT (listing_id) DO UPDATE SET
    views_count = public.listing_stats.views_count
      + CASE WHEN p_event = 'view' THEN 1 ELSE 0 END,
    contacts_count = public.listing_stats.contacts_count
      + CASE WHEN p_event = 'inquiry' THEN 1 ELSE 0 END,
    clicks_count = public.listing_stats.clicks_count
      + CASE WHEN p_event = 'click' THEN 1 ELSE 0 END,
    last_viewed_at = CASE WHEN p_event = 'view'
      THEN now() ELSE public.listing_stats.last_viewed_at END,
    updated_at = now();
END;
$$;

-- Corredor que atiende una solicitud de visita del portal: el captador
-- activo del inmueble, o si no lo hay, cualquier corredor activo de la
-- empresa. Devuelve SOLO el uuid del corredor (o NULL si la empresa no
-- tiene corredores activos). No devuelve ningún dato interno: la
-- comisión de la captación, por ejemplo, nunca sale de `captures`.
-- Si el anuncio no está publicado, devuelve NULL sin revelar nada.
CREATE OR REPLACE FUNCTION public.portal_visit_broker(p_listing_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(capture_broker_id, any_broker_id)
  FROM (
    SELECT
      (
        SELECT c.broker_id
        FROM public.captures c
        WHERE c.property_id = l.property_id
          AND c.company_id = l.company_id
          AND c.status = 'active'
        ORDER BY c.capture_date DESC
        LIMIT 1
      ) AS capture_broker_id,
      (
        SELECT b.id
        FROM public.brokers b
        WHERE b.company_id = l.company_id
          AND b.status = 'active'
        ORDER BY b.created_at ASC
        LIMIT 1
      ) AS any_broker_id
    FROM public.listings l
    WHERE l.id = p_listing_id
      AND l.status = 'published'
  ) AS resolved;
$$;

-- Datos públicos de contacto de la empresa para el portal: SOLO el
-- nombre comercial y el teléfono público (botón de WhatsApp y
-- cabecera del portal). Ningún otro dato de `companies` (ni correo,
-- ni CNPJ, ni configuración) sale por esta función.
CREATE OR REPLACE FUNCTION public.company_public_contact(p_company_id uuid)
RETURNS TABLE (trade_name text, phone text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.trade_name, c.phone
  FROM public.companies c
  WHERE c.id = p_company_id
    AND c.status = 'active';
$$;

-- ----------------------------------------------------------------------------
-- Sincronización anuncio ↔ estado del inmueble (arquitectura §12.2):
-- al alquilarse o venderse un inmueble, su anuncio publicado pasa al
-- mismo estado y deja de aparecer en el portal de inmediato, sin
-- intervención manual. Volver a 'available' NO republica solo.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_listing_status_on_property()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IN ('rented', 'sold')
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE public.listings
    SET status = NEW.status::public.listing_status,
        updated_at = now()
    WHERE property_id = NEW.id
      AND status = 'published';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_listing_status_on_property ON public.properties;
CREATE TRIGGER trg_sync_listing_status_on_property
  AFTER UPDATE OF status ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.sync_listing_status_on_property();

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS) — aislamiento por tenant, patrón de 001/002
-- ----------------------------------------------------------------------------
ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_inquiries ENABLE ROW LEVEL SECURITY;

-- Aislamiento por empresa para usuarios autenticados.
DROP POLICY IF EXISTS listings_tenant_isolation ON public.listings;
CREATE POLICY listings_tenant_isolation ON public.listings
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS listing_stats_tenant_isolation ON public.listing_stats;
CREATE POLICY listing_stats_tenant_isolation ON public.listing_stats
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS listing_inquiries_tenant_isolation ON public.listing_inquiries;
CREATE POLICY listing_inquiries_tenant_isolation ON public.listing_inquiries
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- ----------------------------------------------------------------------------
-- Políticas públicas (`anon`): solo lo que el portal necesita, nada más.
-- La segunda capa de protección (columnas) vive en el servicio público
-- (lista blanca PUBLIC_*_COLUMNS); ver el encabezado de este archivo.
-- ----------------------------------------------------------------------------

-- Lectura pública de anuncios: SOLO los publicados. Un anuncio en
-- borrador, pausado, vendido, alquilado o archivado NO es legible
-- como `anon`, ni siquiera su existencia.
DROP POLICY IF EXISTS listings_public_read ON public.listings;
CREATE POLICY listings_public_read ON public.listings
  FOR SELECT TO anon
  USING (status = 'published');

-- Lectura pública del inmueble de un anuncio publicado: la fila es
-- legible como `anon` solo mientras su anuncio esté publicado. Las
-- columnas que el portal muestra las decide la lista blanca del
-- servicio (nunca owner_id, dirección exacta, matrícula, IPTU,
-- comisiones ni valores internos).
DROP POLICY IF EXISTS properties_public_read ON public.properties;
CREATE POLICY properties_public_read ON public.properties
  FOR SELECT TO anon
  USING (EXISTS (
    SELECT 1 FROM public.listings l
    WHERE l.property_id = public.properties.id
      AND l.status = 'published'
  ));

-- Lectura pública de las fotos del inmueble de un anuncio publicado.
DROP POLICY IF EXISTS property_media_public_read ON public.property_media;
CREATE POLICY property_media_public_read ON public.property_media
  FOR SELECT TO anon
  USING (EXISTS (
    SELECT 1 FROM public.listings l
    WHERE l.property_id = public.property_media.property_id
      AND l.status = 'published'
  ));

-- El formulario de contacto del portal crea la consulta: solo INSERT,
-- solo sobre un anuncio publicado. No hay SELECT/UPDATE/DELETE para
-- `anon` sobre listing_inquiries.
DROP POLICY IF EXISTS listing_inquiries_public_insert ON public.listing_inquiries;
CREATE POLICY listing_inquiries_public_insert ON public.listing_inquiries
  FOR INSERT TO anon
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.listings l
    WHERE l.id = listing_id
      AND l.status = 'published'
  ));

-- El formulario del portal crea el lead en el CRM (contacto con
-- origin = 'portal'). Solo INSERT como `anon`, y solo con estos
-- valores: persona, prospecto, origen portal. Sin lectura ni
-- modificación de contactos existentes.
DROP POLICY IF EXISTS contacts_portal_insert ON public.contacts;
CREATE POLICY contacts_portal_insert ON public.contacts
  FOR INSERT TO anon
  WITH CHECK (origin = 'portal' AND status = 'prospect' AND type = 'person');

-- La consulta del portal queda registrada en el historial del lead.
-- Solo INSERT como `anon`, solo por el canal 'portal'.
DROP POLICY IF EXISTS contact_interactions_portal_insert ON public.contact_interactions;
CREATE POLICY contact_interactions_portal_insert ON public.contact_interactions
  FOR INSERT TO anon
  WITH CHECK (channel = 'portal');

-- La solicitud de visita del portal crea la visita con estado inicial
-- 'scheduled' (el modelo no tiene 'requested'; ver migración 005).
-- Solo INSERT como `anon`, solo sobre el inmueble de un anuncio
-- publicado de la misma empresa.
DROP POLICY IF EXISTS visits_portal_insert ON public.visits;
CREATE POLICY visits_portal_insert ON public.visits
  FOR INSERT TO anon
  WITH CHECK (
    status = 'scheduled'
    AND EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.property_id = visits.property_id
        AND l.company_id = visits.company_id
        AND l.status = 'published'
    )
  );

-- ============================================================================
-- Permisos (GRANTs) para `anon` — las políticas RLS de arriba no bastan
-- por sí solas: PostgREST actúa como `anon` y necesita permisos de tabla
-- explícitos. Solo lo que el portal necesita: lectura de anuncios
-- publicados (+ inmuebles y fotos vinculadas) e inserción de consultas,
-- leads, interacciones y solicitudes de visita. Sin GRANTs, el portal
-- público fallaría con "permission denied" en un Supabase real.
-- NOTA DEL COORDINADOR (2026-12-08): añadido al cerrar la Etapa 12,
-- tras detectar que ninguna migración concedía permisos de tabla.
-- ============================================================================
GRANT SELECT ON public.listings TO anon;
GRANT SELECT ON public.properties TO anon;
GRANT SELECT ON public.property_media TO anon;
GRANT INSERT ON public.listing_inquiries TO anon;
GRANT INSERT ON public.contacts TO anon;
GRANT INSERT ON public.contact_interactions TO anon;
GRANT INSERT ON public.visits TO anon;
