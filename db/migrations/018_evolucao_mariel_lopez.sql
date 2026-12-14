-- ============================================================================
-- Migração 018: Evolução Mariel López — CRM ampliado, funil/rodízio,
-- vendas/comissões, associadas, regularização, DIMOB, boletos (estrutura),
-- notificações (preferências), biblioteca jurídica (favoritos/notas/checklists)
-- Apenas aditiva. RLS por company_id em toda tabela nova. Sem defaults
-- financeiros inventados: percentuais/valores sempre definidos pela empresa.
-- Aplicar no Supabase real ANTES de publicar o frontend desta evolução.
-- ============================================================================

-- CRM ampliado (seção 4)
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS client_kinds text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS budget_min numeric(14,2);
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS budget_max numeric(14,2);
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS payment_method text;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS needs_financing boolean NOT NULL DEFAULT false;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS last_contact_at timestamptz;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS next_activity_at timestamptz;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS funnel_operation text;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS funnel_stage text;

-- Imóvel vinculado a associada + código comercial (seções 9/10)
CREATE TABLE IF NOT EXISTS public.partner_companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'construtora' CHECK (kind IN ('construtora','imobiliaria','outro')),
  name text NOT NULL, cnpj text, address text, contact_name text,
  phone text, whatsapp text, email text, website text, logo_path text,
  partnership_terms text, commission_percent numeric(5,2),
  documents jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS partner_company_id uuid REFERENCES public.partner_companies(id);
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS commercial_code text;
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS partner_commission_percent numeric(5,2);

-- Operações de venda/locação/regularização e comissões (seção 6)
CREATE TABLE IF NOT EXISTS public.sales_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  operation_type text NOT NULL CHECK (operation_type IN ('venda','locacao','regularizacao')),
  property_id uuid REFERENCES public.properties(id),
  buyer_id uuid REFERENCES public.contacts(id),
  seller_id uuid REFERENCES public.contacts(id),
  broker_id uuid REFERENCES public.brokers(id),
  partner_company_id uuid REFERENCES public.partner_companies(id),
  property_value numeric(14,2), commission_percent numeric(5,2),
  commission_total numeric(14,2), commission_net numeric(14,2),
  commission_status text NOT NULL DEFAULT 'estimada' CHECK (commission_status IN
    ('estimada','contratada','devengada','parcialmente_recebida','recebida','pendente','cancelada')),
  participants jsonb NOT NULL DEFAULT '[]'::jsonb,
  expenses numeric(14,2) NOT NULL DEFAULT 0,
  amount_received numeric(14,2) NOT NULL DEFAULT 0,
  monthly_rent numeric(14,2), admin_percent numeric(5,2),
  closed_at date, expected_payment_at date, notes text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

-- Rodízio (seção 7)
CREATE TABLE IF NOT EXISTS public.rodizio_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  broker_ids uuid[] NOT NULL DEFAULT '{}', is_active boolean NOT NULL DEFAULT false,
  next_index integer NOT NULL DEFAULT 0, alert_hours integer,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_rodizio_company UNIQUE (company_id)
);
CREATE TABLE IF NOT EXISTS public.rodizio_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  broker_id uuid REFERENCES public.brokers(id),
  assigned_by uuid REFERENCES public.profiles(id),
  reason text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.funnel_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  operation_type text NOT NULL, from_stage text, to_stage text NOT NULL,
  reason text, created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Regularização (seção 11)
CREATE TABLE IF NOT EXISTS public.regularization_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id),
  property_id uuid REFERENCES public.properties(id),
  procedure_type text NOT NULL DEFAULT 'geral',
  matricula text, registry_office text, escritura text, iptu text,
  documents_available jsonb NOT NULL DEFAULT '[]'::jsonb,
  pendencies jsonb NOT NULL DEFAULT '[]'::jsonb,
  agencies text, professionals text,
  costs numeric(14,2), fees numeric(14,2), amount_paid numeric(14,2) NOT NULL DEFAULT 0,
  deadline date, stage text NOT NULL DEFAULT 'recepcao',
  next_actions text, history jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

-- DIMOB (seção 17) — consolidação; transmissão é externa, nunca afirmada aqui
CREATE TABLE IF NOT EXISTS public.dimob_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  year integer NOT NULL, month integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  record_type text NOT NULL CHECK (record_type IN ('locacao','intermediacao')),
  owner_id uuid REFERENCES public.contacts(id),
  tenant_id uuid REFERENCES public.contacts(id),
  property_id uuid REFERENCES public.properties(id),
  rental_contract_id uuid REFERENCES public.rental_contracts(id),
  rent_value numeric(14,2), commission_value numeric(14,2),
  validation_notes text, transmitted_at timestamptz, receipt_note text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

-- Boletos (seção 14) — estrutura preparada; emissão real exige banco/API
CREATE TABLE IF NOT EXISTS public.boletos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  rental_contract_id uuid REFERENCES public.rental_contracts(id),
  rent_charge_id uuid REFERENCES public.rent_charges(id),
  tenant_id uuid REFERENCES public.contacts(id),
  property_id uuid REFERENCES public.properties(id),
  amount numeric(14,2) NOT NULL, due_date date NOT NULL,
  bank_provider text, external_id text, barcode text, pdf_path text,
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN
    ('rascunho','aguardando_banco','emitido','pago','cancelado','vencido')),
  paid_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Portais (seção 8) — configuração/feed; publicação exige credenciais do portal
CREATE TABLE IF NOT EXISTS public.portal_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES public.properties(id),
  portal text NOT NULL CHECK (portal IN ('olx','vivareal','zap','imovelweb','outro')),
  external_id text, status text NOT NULL DEFAULT 'preparado' CHECK (status IN
    ('preparado','aguardando_credenciais','publicado','pausado','erro')),
  last_sync_at timestamptz, notes text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_portal_property UNIQUE (company_id, property_id, portal)
);

-- Notificações: preferências por usuário (seção 18)
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  channel text NOT NULL CHECK (channel IN ('interno','email','whatsapp')),
  category text NOT NULL, is_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_notif_pref UNIQUE (company_id, user_id, channel, category)
);

-- Biblioteca jurídica: favoritos/notas e execuções de checklist (seções 24/25)
CREATE TABLE IF NOT EXISTS public.legal_bookmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  item_id text NOT NULL, note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_legal_bookmark UNIQUE (company_id, user_id, item_id)
);
CREATE TABLE IF NOT EXISTS public.procedure_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  procedure_id text NOT NULL, title text NOT NULL,
  contact_id uuid REFERENCES public.contacts(id),
  property_id uuid REFERENCES public.properties(id),
  responsible_id uuid REFERENCES public.profiles(id),
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'em_andamento',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

-- RLS + grants + updated_at para todas as tabelas novas
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['partner_companies','sales_operations','rodizio_config',
    'rodizio_assignments','funnel_history','regularization_cases','dimob_records',
    'boletos','portal_publications','notification_preferences','legal_bookmarks',
    'procedure_runs']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_tenant', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (company_id = public.current_company_id()) WITH CHECK (company_id = public.current_company_id())', t || '_tenant', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (company_id)', 'idx_' || t || '_company', t);
  END LOOP;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['partner_companies','sales_operations','rodizio_config',
    'regularization_cases','dimob_records','boletos','portal_publications',
    'notification_preferences','procedure_runs']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'trg_' || t || '_updated_at', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', 'trg_' || t || '_updated_at', t);
  END LOOP;
END $$;
