-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 014: IA y WhatsApp
-- Etapa 14: Inteligencia artificial y WhatsApp.
--
-- Crea, exactamente según docs/modelo-de-datos.md:
--   §17.1 public.messages           (mensajes de WhatsApp/email, entrantes
--                                     y salientes; el contenido de WhatsApp
--                                     se envía vía proveedor — aquí solo se
--                                     registra)
--   §17.2 public.message_templates  (plantillas de mensajes con variables
--                                     {{nombre}}, {{inmueble}}…)
--   §17.3 public.reminders          (recordatorios: vencimiento de
--                                     alquiler, renovación, visita, plazo…)
--
-- Enums del modelo §2 usados aquí: message_direction
-- (inbound | outbound), message_channel (whatsapp | email | sms),
-- message_status (queued | sent | delivered | read | failed | received)
-- y reminder_status (pending | sent | done | cancelled | snoozed).
--
-- EXTENSIÓN DOCUMENTADA respecto al modelo §2 (exigida por la ficha de
-- la Etapa 14 y por la regla de honestidad de esta etapa):
--   * message_status incluye el valor 'simulated': un mensaje compuesto
--     y guardado en la cola en MODO SIMULACIÓN. No se envió a ningún
--     proveedor ni a ningún número real. Existe porque en esta etapa NO
--     hay cuenta de WhatsApp Business ni credenciales de Meta: hasta
--     que Victor complete la verificación de Meta (decisión 4 del plan)
--     y se configuren las variables de entorno, TODO envío real está
--     desactivado y los mensajes se guardan como 'simulated'. La
--     interfaz los muestra siempre con la etiqueta SIMULADO y nunca
--     como enviados. Precedente: extensiones documentadas en las
--     Etapas 8, 9, 11 y 13.
--
-- SIN TABLA DE USO DE IA (decisión documentada, no omisión):
-- el modelo de datos (§19, inventario de 55 tablas) NO define ninguna
-- tabla de registro de uso de IA (la arquitectura §11.1 menciona un
-- `ai_audit` conceptual, pero no existe en el modelo canónico ni en
-- ninguna migración). Siguiendo la regla de la Etapa 14 — "log AI usage
-- in the existing audit_log pattern via the app layer" — cada
-- interacción relevante del asistente se registra en la tabla existente
-- `audit_log` (migración 001, §18.1) desde la capa de aplicación
-- (src/features/ia/services/audit.ts): action = 'view',
-- table_name = 'ai_assistant', new_data = { question, mode, sources,
-- suggested_action, approved }. LIMITACIÓN: las políticas de 001/002
-- conceden a `authenticated` solo SELECT sobre audit_log (la escritura
-- es vía service_role), así que el registro desde el frontend es de
-- mejor esfuerzo y el registro durable queda pendiente de la Edge
-- Function `ai-assistant` (Etapa 15). No se crea una tabla `ai_interactions`
-- ni `ai_audit` en esta migración para no desviarse del modelo
-- canónico; si una etapa posterior decide crearla, será una migración
-- nueva con su propia ficha. La Etapa 15 (auditoría) revisa estos
-- registros como el resto de audit_log.
--
-- CONSENTIMIENTO (registro de opt-in): el modelo NO define una tabla
-- `whatsapp_optins` separada; el consentimiento vive en el contacto
-- (modelo §1.3 y §4.1: contacts.consent_lgpd_at y
-- contacts.consent_lgpd_source). La capa de servicio
-- (src/features/whatsapp/services/consent.ts) NO encola ningún mensaje
-- para un contacto sin consent_lgpd_at registrado, y cada alta o
-- revocación de consentimiento deja además una nota en
-- contact_interactions (patrón de la Etapa 3). Los mensajes
-- transaccionales (confirmación de una visita que el cliente pidió,
-- recibo de pago) tampoco se encolan sin que exista una relación
-- activa y un número de WhatsApp del propio contacto.
--
-- WEBHOOK DE ENTRADA: esta migración no crea infraestructura de
-- webhook. La recepción de mensajes de WhatsApp necesita un backend
-- desplegado (Edge Function) que Meta pueda llamar; el receptor está
-- documentado como stub en
-- src/features/whatsapp/services/webhook.ts y su despliegue real es
-- trabajo de la Etapa 15 (o de una Edge Function posterior). Los
-- mensajes entrantes que ya existan se registran en `messages` con
-- direction = 'inbound' y status = 'received'.
--
-- Sin secretos: este archivo no contiene claves, tokens, números de
-- teléfono reales ni credenciales. La configuración de WhatsApp y del
-- LLM se lee SOLO de variables de entorno (ver .env.example: solo
-- marcadores, sin valores). Ningún mensaje se envía desde SQL.
-- Idempotente en lo razonable: tablas con IF NOT EXISTS, políticas con
-- DROP POLICY IF EXISTS, triggers con DROP TRIGGER IF EXISTS.
-- Ejecutar después de 001–013 (depende de companies, contacts,
-- profiles y audit_log).
-- Row Level Security (RLS): activado en las 3 tablas nuevas, con
-- políticas de aislamiento por tenant (company_id) siguiendo el patrón
-- de 001/002. El endurecimiento por rol se revisa en la Etapa 15.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums (modelo §2; solo los usados por las tablas de esta migración)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE message_direction AS ENUM ('inbound', 'outbound');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE message_channel AS ENUM ('whatsapp', 'email', 'sms');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  -- 'simulated' es la extensión documentada en el encabezado: mensaje
  -- guardado en modo simulación, nunca enviado a un proveedor.
  CREATE TYPE message_status AS ENUM (
    'queued', 'sent', 'delivered', 'read', 'failed', 'received', 'simulated'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE reminder_status AS ENUM ('pending', 'sent', 'done', 'cancelled', 'snoozed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 17.2 message_templates — plantillas de mensajes con variables
-- (se crea ANTES que messages: messages.template_id referencia esta
--  tabla y PostgreSQL exige que exista al crear la FK).
-- {{nombre}}, {{inmueble}}… Solo plantillas aprobadas por Meta se usan
-- para mensajes iniciados por la empresa fuera de la ventana de 24 h;
-- la aprobación de Meta se registra en metadata de la app (no en esta
-- tabla: el modelo §17.2 no la prevé). Mientras no haya cuenta de
-- WhatsApp Business, las plantillas solo se usan en modo simulación.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.message_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  name text NOT NULL,
  channel message_channel NOT NULL,
  subject text,
  body text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT message_templates_unique_name_channel UNIQUE (company_id, name, channel)
);

DROP TRIGGER IF EXISTS trg_message_templates_updated_at ON public.message_templates;
CREATE TRIGGER trg_message_templates_updated_at
  BEFORE UPDATE ON public.message_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_message_templates_company_id ON public.message_templates (company_id);
CREATE INDEX IF NOT EXISTS idx_message_templates_company_active
  ON public.message_templates (company_id, is_active);

-- ----------------------------------------------------------------------------
-- 17.1 messages — WhatsApp y email, entrantes y salientes. El contenido
-- de WhatsApp se envía vía proveedor (API); aquí solo se registra.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  contact_id uuid REFERENCES public.contacts (id),
  template_id uuid REFERENCES public.message_templates (id),
  channel message_channel NOT NULL,
  direction message_direction NOT NULL,
  status message_status NOT NULL DEFAULT 'queued',
  subject text,
  body text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}',
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  created_by uuid REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_messages_updated_at ON public.messages;
CREATE TRIGGER trg_messages_updated_at
  BEFORE UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_messages_company_id ON public.messages (company_id);
CREATE INDEX IF NOT EXISTS idx_messages_contact_id ON public.messages (contact_id) WHERE contact_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_messages_template_id ON public.messages (template_id) WHERE template_id IS NOT NULL;
-- Índices §21 del modelo: (company_id, status) para la bandeja y
-- (company_id, created_at) para el orden cronológico.
CREATE INDEX IF NOT EXISTS idx_messages_company_status ON public.messages (company_id, status);
CREATE INDEX IF NOT EXISTS idx_messages_company_created_at ON public.messages (company_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 17.3 reminders — recordatorios (vencimiento de alquiler, renovación,
-- plazo judicial, seguimiento de contacto, visita…). related_entity_type
-- + related_entity_id es una referencia polimórfica deliberada
-- (rent_charge, visit, rental_contract, judicial_case, contact…);
-- la integridad se garantiza en la aplicación.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  user_id uuid REFERENCES public.profiles (id),
  related_entity_type text,
  related_entity_id uuid,
  title text NOT NULL,
  message text,
  remind_at timestamptz NOT NULL,
  status reminder_status NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_reminders_updated_at ON public.reminders;
CREATE TRIGGER trg_reminders_updated_at
  BEFORE UPDATE ON public.reminders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_reminders_company_id ON public.reminders (company_id);
CREATE INDEX IF NOT EXISTS idx_reminders_user_id ON public.reminders (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_reminders_company_remind_at ON public.reminders (company_id, remind_at);
CREATE INDEX IF NOT EXISTS idx_reminders_company_status ON public.reminders (company_id, status);
CREATE INDEX IF NOT EXISTS idx_reminders_related_entity
  ON public.reminders (related_entity_type, related_entity_id)
  WHERE related_entity_type IS NOT NULL AND related_entity_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS) — aislamiento por tenant, patrón de 001/002
-- ----------------------------------------------------------------------------
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;

-- Aislamiento por empresa para usuarios autenticados.
DROP POLICY IF EXISTS messages_tenant_isolation ON public.messages;
CREATE POLICY messages_tenant_isolation ON public.messages
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS message_templates_tenant_isolation ON public.message_templates;
CREATE POLICY message_templates_tenant_isolation ON public.message_templates
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

DROP POLICY IF EXISTS reminders_tenant_isolation ON public.reminders;
CREATE POLICY reminders_tenant_isolation ON public.reminders
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- ----------------------------------------------------------------------------
-- Permisos (GRANTs) — sin ellos, las políticas RLS no bastan: en un
-- Supabase real PostgREST fallaría con "permission denied" (ver la
-- corrección del coordinador en la puerta de etapa de la Ola 6).
-- La migración 002 ya concede con ALTER DEFAULT PRIVILEGES a las
-- tablas futuras, pero se conceden explícitamente aquí para que esta
-- migración sea autocontenida y aplicable en limpio.
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.message_templates TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reminders TO authenticated;
