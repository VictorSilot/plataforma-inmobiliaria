-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Migración 001: esquema inicial
-- Etapa 1: diseño + esquema (núcleo). Este archivo crea SOLO el núcleo:
--   companies, profiles, roles, user_roles,
--   contacts, contact_profiles,
--   properties, property_media, captures,
--   audit_log
-- Las 45 tablas restantes del modelo (contratos, visitas, alquileres,
-- inspecciones, reparaciones, corretores/comisiones, tasaciones, judicial,
-- finanzas, portal, formularios, mensajería, respaldos y notificaciones)
-- se crean en migraciones posteriores con los mismos nombres definidos en
-- docs/modelo-de-datos.md. No crear aquí tablas fuera de esta lista.
--
-- Notas:
-- * Idempotente en lo razonable: se usa IF NOT EXISTS en extensiones,
--   tipos, tablas, índices y políticas. Los ALTER TABLE de columnas
--   nuevas en re-ejecuciones futuras deben ir en migraciones nuevas.
-- * Sin secretos: este archivo no contiene contraseñas, claves, tokens
--   ni credenciales de ningún tipo. La autenticación es Supabase Auth.
-- * Ejecutar en Supabase (SQL Editor) o con psql contra PostgreSQL 15+.
--   La referencia a auth.users exige el esquema de Supabase Auth; fuera
--   de Supabase, crear antes un esquema auth con la tabla users o
--   ajustar la FK de profiles.id (ver comentario en profiles).
-- * Row Level Security (RLS): activado en todas las tablas de este
--   archivo, con políticas iniciales de aislamiento por tenant
--   (company_id). Son políticas INICIALES, a endurecer en la Etapa 2
--   (permisos por rol, acceso por corretor responsable, lectura
--   pública del portal, etc.). No considerarlas la seguridad final.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Extensiones
-- ----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS citext;    -- citext (companies.email, etc.)

-- ----------------------------------------------------------------------------
-- Enums (solo los usados por las tablas de esta migración)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE company_status AS ENUM ('active', 'suspended', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE profile_status AS ENUM ('active', 'invited', 'suspended', 'inactive');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE contact_type AS ENUM ('person', 'company');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE contact_status AS ENUM ('active', 'prospect', 'inactive', 'archived', 'blocked');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE contact_origin AS ENUM ('referral', 'portal', 'whatsapp', 'instagram', 'walk_in', 'advertisement', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE marital_status AS ENUM ('single', 'married', 'divorced', 'widowed', 'stable_union', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE contact_role AS ENUM ('owner', 'buyer', 'seller', 'tenant', 'future_tenant', 'investor', 'lawyer', 'supplier', 'worker', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE property_type AS ENUM ('house', 'apartment', 'land', 'commercial', 'rural', 'studio', 'townhouse', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE property_purpose AS ENUM ('sale', 'rent', 'sale_and_rent', 'administration', 'appraisal', 'capture');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE property_status AS ENUM ('available', 'reserved', 'rented', 'sold', 'under_negotiation', 'capture', 'inactive', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE property_condition AS ENUM ('new', 'excellent', 'good', 'regular', 'needs_renovation');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE capture_status AS ENUM ('active', 'expired', 'cancelled', 'converted', 'pending_signature');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE capture_exclusivity AS ENUM ('exclusive', 'non_exclusive');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE audit_action AS ENUM ('insert', 'update', 'delete', 'login', 'export', 'view');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- Funciones de apoyo
-- ----------------------------------------------------------------------------

-- Mantiene updated_at en cada UPDATE. Se aplica con trigger por tabla.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. Tenencia: companies
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name text NOT NULL,
  trade_name text,
  cnpj varchar(18) UNIQUE,
  email citext NOT NULL,
  phone varchar(20),
  address_street text,
  address_number text,
  address_complement text,
  address_neighborhood text,
  address_city text,
  address_state varchar(2),
  address_zip_code varchar(10),
  creci_juridico varchar(20),
  logo_storage_path text,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  status company_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_companies_updated_at ON public.companies;
CREATE TRIGGER trg_companies_updated_at
  BEFORE UPDATE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_companies_status ON public.companies (status);
CREATE INDEX IF NOT EXISTS idx_companies_cnpj ON public.companies (cnpj) WHERE cnpj IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Tenencia: profiles (usuarios vinculados a Supabase Auth)
-- ----------------------------------------------------------------------------
-- profiles.id referencia auth.users(id). En Supabase el esquema auth ya
-- existe. Fuera de Supabase, quitar o adaptar esta FK.
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies (id),
  full_name text NOT NULL,
  email citext NOT NULL,
  phone varchar(20),
  avatar_storage_path text,
  job_title text,
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  status profile_status NOT NULL DEFAULT 'invited',
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_profiles_company_id ON public.profiles (company_id);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles (email);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles (company_id, status);

-- ----------------------------------------------------------------------------
-- 3. Tenencia: roles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  name text NOT NULL,
  description text,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_roles_company_name UNIQUE (company_id, name)
);

DROP TRIGGER IF EXISTS trg_roles_updated_at ON public.roles;
CREATE TRIGGER trg_roles_updated_at
  BEFORE UPDATE ON public.roles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_roles_company_id ON public.roles (company_id);

-- ----------------------------------------------------------------------------
-- 4. Tenencia: user_roles (N—M perfiles ↔ roles)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.roles (id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_user_roles_company_user_role UNIQUE (company_id, user_id, role_id)
);

DROP TRIGGER IF EXISTS trg_user_roles_updated_at ON public.user_roles;
CREATE TRIGGER trg_user_roles_updated_at
  BEFORE UPDATE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_user_roles_company_id ON public.user_roles (company_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles (user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role_id ON public.user_roles (role_id);

-- ----------------------------------------------------------------------------
-- 5. CRM: contacts
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  type contact_type NOT NULL DEFAULT 'person',
  full_name text NOT NULL,
  cpf varchar(14),
  cnpj varchar(18),
  rg varchar(20),
  birth_date date,
  marital_status marital_status,
  profession text,
  phone varchar(20),
  whatsapp varchar(20),
  email citext,
  address_street text,
  address_number text,
  address_complement text,
  address_neighborhood text,
  address_city text,
  address_state varchar(2),
  address_zip_code varchar(10),
  origin contact_origin,
  -- Corretor responsable. La FK a brokers(id) se añade en la migración
  -- que cree la tabla brokers (módulo corretores), para no adelantar
  -- tablas fuera del núcleo. Hasta entonces, el responsable se guarda
  -- como referencia a profiles (usuario) o se deja nulo.
  responsible_broker_id uuid,
  status contact_status NOT NULL DEFAULT 'prospect',
  consent_lgpd_at timestamptz,
  consent_lgpd_source text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_contacts_cpf_or_cnpj CHECK (
    (type = 'person' AND cnpj IS NULL) OR (type = 'company' AND cpf IS NULL) OR (type NOT IN ('person', 'company'))
  )
);

DROP TRIGGER IF EXISTS trg_contacts_updated_at ON public.contacts;
CREATE TRIGGER trg_contacts_updated_at
  BEFORE UPDATE ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- CPF/CNPJ únicos por empresa (solo cuando están informados).
CREATE UNIQUE INDEX IF NOT EXISTS uq_contacts_company_cpf
  ON public.contacts (company_id, cpf) WHERE cpf IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_contacts_company_cnpj
  ON public.contacts (company_id, cnpj) WHERE cnpj IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_company_id ON public.contacts (company_id);
CREATE INDEX IF NOT EXISTS idx_contacts_company_status ON public.contacts (company_id, status);
CREATE INDEX IF NOT EXISTS idx_contacts_company_name ON public.contacts (company_id, full_name);
CREATE INDEX IF NOT EXISTS idx_contacts_company_email ON public.contacts (company_id, email);
CREATE INDEX IF NOT EXISTS idx_contacts_responsible_broker ON public.contacts (responsible_broker_id) WHERE responsible_broker_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 6. CRM: contact_profiles (papeles: owner, buyer, seller, tenant, ...)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contact_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  contact_id uuid NOT NULL REFERENCES public.contacts (id) ON DELETE CASCADE,
  role contact_role NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_contact_profiles_company_contact_role UNIQUE (company_id, contact_id, role)
);

DROP TRIGGER IF EXISTS trg_contact_profiles_updated_at ON public.contact_profiles;
CREATE TRIGGER trg_contact_profiles_updated_at
  BEFORE UPDATE ON public.contact_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_contact_profiles_company_id ON public.contact_profiles (company_id);
CREATE INDEX IF NOT EXISTS idx_contact_profiles_contact_id ON public.contact_profiles (contact_id);
CREATE INDEX IF NOT EXISTS idx_contact_profiles_role ON public.contact_profiles (company_id, role);

-- ----------------------------------------------------------------------------
-- 7. Inmuebles: properties
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  code varchar(20) NOT NULL,
  title text NOT NULL,
  description text,
  type property_type NOT NULL,
  purpose property_purpose NOT NULL,
  status property_status NOT NULL DEFAULT 'capture',
  condition property_condition,
  owner_id uuid REFERENCES public.contacts (id),
  address_street text,
  address_number text,
  address_complement text,
  address_neighborhood text,
  address_city text DEFAULT 'Campo Grande',
  address_state varchar(2) DEFAULT 'MS',
  address_zip_code varchar(10),
  latitude numeric(10, 7),
  longitude numeric(10, 7),
  registration_number varchar(50),
  iptu_number varchar(50),
  iptu_value numeric(14, 2),
  total_area_m2 numeric(10, 2),
  built_area_m2 numeric(10, 2),
  bedrooms smallint NOT NULL DEFAULT 0 CHECK (bedrooms >= 0),
  suites smallint NOT NULL DEFAULT 0 CHECK (suites >= 0),
  bathrooms smallint NOT NULL DEFAULT 0 CHECK (bathrooms >= 0),
  garages smallint NOT NULL DEFAULT 0 CHECK (garages >= 0),
  features jsonb NOT NULL DEFAULT '{}'::jsonb,
  sale_price numeric(14, 2),
  rent_price numeric(14, 2),
  condo_fee numeric(14, 2),
  negotiation_terms jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_properties_company_code UNIQUE (company_id, code),
  CONSTRAINT chk_properties_prices CHECK (
    (sale_price IS NULL OR sale_price >= 0)
    AND (rent_price IS NULL OR rent_price >= 0)
    AND (condo_fee IS NULL OR condo_fee >= 0)
    AND (iptu_value IS NULL OR iptu_value >= 0)
  )
);

DROP TRIGGER IF EXISTS trg_properties_updated_at ON public.properties;
CREATE TRIGGER trg_properties_updated_at
  BEFORE UPDATE ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_properties_company_id ON public.properties (company_id);
CREATE INDEX IF NOT EXISTS idx_properties_company_status ON public.properties (company_id, status);
CREATE INDEX IF NOT EXISTS idx_properties_company_type ON public.properties (company_id, type);
CREATE INDEX IF NOT EXISTS idx_properties_company_purpose ON public.properties (company_id, purpose);
CREATE INDEX IF NOT EXISTS idx_properties_company_neighborhood ON public.properties (company_id, address_neighborhood);
CREATE INDEX IF NOT EXISTS idx_properties_owner_id ON public.properties (owner_id) WHERE owner_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_properties_features_gin ON public.properties USING gin (features);

-- ----------------------------------------------------------------------------
-- 8. Inmuebles: property_media
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.property_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  property_id uuid NOT NULL REFERENCES public.properties (id) ON DELETE CASCADE,
  media_type text NOT NULL CHECK (media_type IN ('photo', 'video', 'floor_plan', 'document')),
  storage_path text NOT NULL,
  file_name text,
  mime_type text,
  sort_order integer NOT NULL DEFAULT 0,
  is_cover boolean NOT NULL DEFAULT false,
  caption text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_property_media_updated_at ON public.property_media;
CREATE TRIGGER trg_property_media_updated_at
  BEFORE UPDATE ON public.property_media
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_property_media_company_id ON public.property_media (company_id);
CREATE INDEX IF NOT EXISTS idx_property_media_property_id ON public.property_media (property_id);
CREATE INDEX IF NOT EXISTS idx_property_media_property_order ON public.property_media (property_id, sort_order);

-- ----------------------------------------------------------------------------
-- 9. Inmuebles: captures
-- ----------------------------------------------------------------------------
-- Las FK a brokers(id) (broker_id) se añaden en la migración que cree
-- la tabla brokers, para no adelantar tablas fuera del núcleo. Hasta
-- entonces broker_id queda como uuid sin FK (se valida en la aplicación).
-- owner_id sí referencia contacts, que ya existe en esta migración.
CREATE TABLE IF NOT EXISTS public.captures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies (id),
  property_id uuid NOT NULL REFERENCES public.properties (id),
  broker_id uuid NOT NULL,
  owner_id uuid NOT NULL REFERENCES public.contacts (id),
  capture_date date NOT NULL,
  start_date date,
  end_date date,
  exclusivity capture_exclusivity NOT NULL DEFAULT 'non_exclusive',
  commission_percent numeric(5, 2) CHECK (commission_percent IS NULL OR (commission_percent >= 0 AND commission_percent <= 100)),
  authorization_storage_path text,
  terms text,
  status capture_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_captures_dates CHECK (start_date IS NULL OR end_date IS NULL OR start_date <= end_date)
);

DROP TRIGGER IF EXISTS trg_captures_updated_at ON public.captures;
CREATE TRIGGER trg_captures_updated_at
  BEFORE UPDATE ON public.captures
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_captures_company_id ON public.captures (company_id);
CREATE INDEX IF NOT EXISTS idx_captures_property_id ON public.captures (property_id);
CREATE INDEX IF NOT EXISTS idx_captures_broker_id ON public.captures (broker_id);
CREATE INDEX IF NOT EXISTS idx_captures_owner_id ON public.captures (owner_id);
CREATE INDEX IF NOT EXISTS idx_captures_company_status ON public.captures (company_id, status);

-- ----------------------------------------------------------------------------
-- 10. Auditoría: audit_log
-- ----------------------------------------------------------------------------
-- Tabla de solo inserción en la aplicación: sin trigger updated_at.
-- company_id admite NULL solo para eventos sin empresa (p. ej. login
-- fallido antes de identificar el tenant).
CREATE TABLE IF NOT EXISTS public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies (id),
  actor_id uuid REFERENCES public.profiles (id),
  action audit_action NOT NULL,
  table_name text NOT NULL,
  record_id uuid,
  old_data jsonb,
  new_data jsonb,
  ip_address inet,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_company_created ON public.audit_log (company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_table_record ON public.audit_log (table_name, record_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_actor ON public.audit_log (actor_id) WHERE actor_id IS NOT NULL;

-- Empresa del usuario autenticado, leída desde profiles.
-- Devuelve NULL si no hay sesión o el usuario no tiene perfil todavía
-- (caso del primer registro / invitación). Las políticas RLS usan esta
-- función para el aislamiento por tenant.
-- SECURITY DEFINER para poder leer profiles aunque RLS esté activo;
-- solo devuelve el company_id del llamante, nunca datos de otros.
-- NOTA: se define aquí, DESPUÉS de la tabla profiles, porque una función
-- LANGUAGE sql se valida al crearla y referencia public.profiles.
CREATE OR REPLACE FUNCTION public.current_company_id()
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT company_id FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

-- ============================================================================
-- Row Level Security (RLS) — políticas INICIALES, a endurecer en la Etapa 2
-- Aislamiento por tenant: cada fila pertenece a una empresa y solo la ven
-- los usuarios de esa empresa (company_id = public.current_company_id()).
-- Excepción: companies se filtra por su propio id; profiles permite al
-- usuario ver su propio perfil además del de su empresa.
-- El rol service_role de Supabase no está sujeto a RLS (bypass por diseño).
-- ============================================================================

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.captures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- companies: solo la propia empresa (por id).
DROP POLICY IF EXISTS companies_tenant_isolation ON public.companies;
CREATE POLICY companies_tenant_isolation ON public.companies
  FOR ALL TO authenticated
  USING (id = public.current_company_id())
  WITH CHECK (id = public.current_company_id());

-- profiles: miembros de la misma empresa, o el propio perfil.
DROP POLICY IF EXISTS profiles_tenant_isolation ON public.profiles;
CREATE POLICY profiles_tenant_isolation ON public.profiles
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id() OR id = auth.uid())
  WITH CHECK (company_id = public.current_company_id() OR id = auth.uid());

-- roles: solo roles de la propia empresa.
DROP POLICY IF EXISTS roles_tenant_isolation ON public.roles;
CREATE POLICY roles_tenant_isolation ON public.roles
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- user_roles: solo asignaciones de la propia empresa.
DROP POLICY IF EXISTS user_roles_tenant_isolation ON public.user_roles;
CREATE POLICY user_roles_tenant_isolation ON public.user_roles
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- contacts: solo contactos de la propia empresa.
DROP POLICY IF EXISTS contacts_tenant_isolation ON public.contacts;
CREATE POLICY contacts_tenant_isolation ON public.contacts
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- contact_profiles: solo perfiles de contacto de la propia empresa.
DROP POLICY IF EXISTS contact_profiles_tenant_isolation ON public.contact_profiles;
CREATE POLICY contact_profiles_tenant_isolation ON public.contact_profiles
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- properties: solo inmuebles de la propia empresa.
DROP POLICY IF EXISTS properties_tenant_isolation ON public.properties;
CREATE POLICY properties_tenant_isolation ON public.properties
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- property_media: solo medios de la propia empresa.
DROP POLICY IF EXISTS property_media_tenant_isolation ON public.property_media;
CREATE POLICY property_media_tenant_isolation ON public.property_media
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- captures: solo captaciones de la propia empresa.
DROP POLICY IF EXISTS captures_tenant_isolation ON public.captures;
CREATE POLICY captures_tenant_isolation ON public.captures
  FOR ALL TO authenticated
  USING (company_id = public.current_company_id())
  WITH CHECK (company_id = public.current_company_id());

-- audit_log: lectura de la propia empresa; escritura solo vía service_role
-- (la app no inserta directamente: lo hace un trigger/job o el backend).
-- Política inicial: SELECT para la propia empresa; sin INSERT/UPDATE/DELETE
-- para authenticated (se endurece en Etapa 2 con trigger de auditoría).
DROP POLICY IF EXISTS audit_log_tenant_read ON public.audit_log;
CREATE POLICY audit_log_tenant_read ON public.audit_log
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());

-- ============================================================================
-- Fin de la migración 001.
-- Próximas migraciones: brokers (+ FK de contacts.responsible_broker_id y
-- captures.broker_id), contratos, visitas, alquileres, inspecciones,
-- reparaciones, comisiones, tasaciones, judicial, finanzas, portal,
-- formularios, mensajería, respaldos y notificaciones, según
-- docs/modelo-de-datos.md.
-- ============================================================================
