-- ============================================================================
-- Migração 019: formulários públicos por slug — captação de imóveis e
-- pré-análise de financiamento (complemento §28-39, camada de dados)
-- Apenas aditiva: nenhuma tabela/coluna existente é removida ou alterada
-- de tipo; nenhum GRANT existente é revogado (ver "pendente honesto" no
-- fim sobre os GRANTs diretos de `anon` da migração 016).
--
-- CONTRATO COM A UI (fixo):
--   supabase.rpc('get_public_form', { p_slug })
--     -> jsonb { slug, name, description, is_active } ou NULL se o
--        formulário não existe, está inativo, fechado ou vencido.
--   supabase.rpc('submit_public_form', { p_slug, p_payload, p_honeypot })
--     -> jsonb { ok, submission_id?, error?, contact_id?, property_id?,
--                capture_intake_id?, financing_preanalysis_id? }
--   Slugs base: 'captacao-imoveis' e 'pre-analise-financiamento'.
--   Enlaces únicos por cliente (token opaco, un solo uso):
--   supabase.rpc('create_form_link', { p_slug, p_contact_id?,
--     p_recipient_name?, p_recipient_email?, p_recipient_whatsapp?,
--     p_expires_days? })  [solo authenticated]
--     -> jsonb { form_link_id, token, slug, expires_at, status }
--        El token en claro se devuelve UNA sola vez (en la tabla solo
--        queda su hash SHA-256, patrón convites 017); la UI arma la URL
--        con el token como único dato (sin datos sensibles en la URL).
--   supabase.rpc('get_public_form_link', { p_token })
--     -> jsonb { slug, name, description, status, expires_at,
--                recipient_name? } o NULL si el token no existe.
--        recipient_name (prefill mínimo, no sensible) solo si el enlace
--        está pendiente y vigente.
--   submit_public_form acepta p_token opcional: con token válido el
--   envío queda vinculado a ese enlace y a su contacto pre-vinculado, y
--   el enlace pasa a completado (un solo uso). Sin token, el enlace
--   genérico por slug solo funciona si public_forms.allow_generic_link.
--   supabase.rpc('revoke_form_link', { p_form_link_id }) [authenticated]
--   Reenvío controlado = crear un enlace nuevo (y revocar el anterior).
--
-- PAYLOAD (jsonb; chaves pt-BR ou en, planas ou aninhadas em
-- contact/contato, property/imovel, spouse/conjuge, consent/consentimento):
--   full_name|nome (obrigatório), email, whatsapp|telefone|celular
--   (email ou whatsapp obrigatório), cpf (opcional; se vier, é validado
--   pelos dígitos verificadores), source|origem|utm_source,
--   consent: { accepted|aceito: true, version|versao, accepted_at }
--   (obrigatório: consentimento LGPD explícito com versão).
--   Captação: property_type|tipo_imovel, purpose|finalidade
--   (venda|locacao|venda_e_locacao|administracao|avaliacao), title|titulo,
--   address_street|endereco_rua, address_number|numero,
--   address_neighborhood|bairro, address_city|cidade, address_state|uf,
--   address_zip_code|cep, bedrooms|quartos, suites, bathrooms|banheiros,
--   garages|vagas, total_area_m2|area_total, built_area_m2|area_construida,
--   sale_price|preco_venda|valor_pretendido, rent_price|preco_locacao,
--   condo_fee|condominio, iptu_value|iptu, minimum_price|valor_minimo
--   (interno, nunca público), description|descricao, features|caracteristicas,
--   exclusivity_interest|interesse_exclusividade, commission_percent.
--   Pré-análise: spouse|conjuge { full_name|nome, cpf, email, whatsapp },
--   declared_income|renda_declarada|renda_mensal, spouse_income|renda_conjuge,
--   commitments|compromissos_mensais|dividas_mensais, down_payment|entrada,
--   property_value|valor_imovel, desired_installment|parcela_desejada,
--   term_months|prazo_meses, simulation|simulacao (opcional, da UI).
--   Valores monetários aceitam número ou texto pt-BR ("R$ 350.000,00").
--
-- DECISÕES DE DESENHO (após ler o esquema real 001-018):
--   * `captures.broker_id` é NOT NULL com FK para brokers (005): uma
--     captação pública ainda não tem corretor, por isso nasce em
--     `capture_intakes` (pendente de análise) + imóvel preliminar em
--     `properties` com status 'capture' e SEM listing (nunca publicado).
--     Ao aprovar, a equipe cria a linha em `captures` com o corretor.
--   * O valor mínimo aceito pelo proprietário fica em
--     capture_intakes.internal_min_price, NÃO em properties: `anon` tem
--     SELECT de tabela em properties (013, anúncios publicados) e uma
--     coluna ali vazaria quando o imóvel fosse publicado.
--   * Não há tabela de oportunidades: a "oportunidade" da pré-análise é o
--     contato no funil de venda (contacts.funnel_operation/stage, 018) +
--     funnel_history + a linha em financing_preanalyses.
--   * slug é único por empresa (company_id, slug) e os 2 formulários base
--     são semeados para cada empresa existente e para empresas futuras
--     (trigger). Como a RPC recebe só o slug, se houver mais de um
--     formulário ativo com o mesmo slug (várias empresas), vale o mais
--     antigo; desative os duplicados se isso não for o desejado.
--   * O envio é SEMPRE gravado em form_submissions quando o formulário
--     existe e está ativo (inclusive CPF inválido, sem consentimento ou
--     rate-limit: processing_error registra o motivo e nada mais é
--     criado). Honeypot preenchido, payload não-objeto ou > 64 KiB e
--     formulário inativo/inexistente são rejeitados sem gravar.
--   * Nenhuma decisão é automática: imóvel preliminar não publica,
--     pré-análise é estimativa sobre dados DECLARADOS e não comprovados
--     (is_declared_not_verified), nunca aprovação de financiamento.
--   * Anexos: form_documents (016) continua como está; o bucket
--     form-documents segue pendente (não se expõe bucket público).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. public_forms: slug público, categoria e aviso interno
-- ----------------------------------------------------------------------------
ALTER TABLE public.public_forms ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE public.public_forms ADD COLUMN IF NOT EXISTS category text
  CHECK (category IS NULL OR category IN
    ('captacao','preanalise','compra','locacao','avaliacao','regularizacao','personalizado'));
ALTER TABLE public.public_forms ADD COLUMN IF NOT EXISTS notify_on_submit boolean NOT NULL DEFAULT true;
-- Si es false, el slug genérico no acepta envíos: solo enlaces únicos.
ALTER TABLE public.public_forms ADD COLUMN IF NOT EXISTS allow_generic_link boolean NOT NULL DEFAULT true;

CREATE UNIQUE INDEX IF NOT EXISTS uq_public_forms_company_slug
  ON public.public_forms (company_id, slug) WHERE slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_public_forms_slug_active
  ON public.public_forms (slug, created_at) WHERE slug IS NOT NULL AND is_active;

-- ----------------------------------------------------------------------------
-- 2. form_submissions: origem, consentimento LGPD, processamento e vínculos
--    (contact_id já existe desde a 016)
-- ----------------------------------------------------------------------------
ALTER TABLE public.form_submissions ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE public.form_submissions ADD COLUMN IF NOT EXISTS consent_version text;
ALTER TABLE public.form_submissions ADD COLUMN IF NOT EXISTS consent_at timestamptz;
ALTER TABLE public.form_submissions ADD COLUMN IF NOT EXISTS processed_at timestamptz;
ALTER TABLE public.form_submissions ADD COLUMN IF NOT EXISTS processing_error text;
ALTER TABLE public.form_submissions ADD COLUMN IF NOT EXISTS property_id uuid REFERENCES public.properties(id);
ALTER TABLE public.form_submissions ADD COLUMN IF NOT EXISTS submitter_email text;
ALTER TABLE public.form_submissions ADD COLUMN IF NOT EXISTS submitter_whatsapp text;

CREATE INDEX IF NOT EXISTS idx_form_submissions_form_created
  ON public.form_submissions (public_form_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_form_submissions_company_email_created
  ON public.form_submissions (company_id, submitter_email, created_at DESC)
  WHERE submitter_email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_form_submissions_company_whatsapp_created
  ON public.form_submissions (company_id, submitter_whatsapp, created_at DESC)
  WHERE submitter_whatsapp IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_form_submissions_property_id
  ON public.form_submissions (property_id) WHERE property_id IS NOT NULL;

-- Busca/dedupe de contatos (cpf já tem índice único por empresa na 001;
-- email já tem idx_contacts_company_email). Falta whatsapp/telefone.
CREATE INDEX IF NOT EXISTS idx_contacts_company_whatsapp
  ON public.contacts (company_id, whatsapp) WHERE whatsapp IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_properties_company_commercial_code
  ON public.properties (company_id, commercial_code) WHERE commercial_code IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. capture_intakes — captação recebida pelo formulário, pendente de
--    análise humana (antes de virar `captures` com corretor).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.capture_intakes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  form_submission_id uuid REFERENCES public.form_submissions(id),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  property_id uuid REFERENCES public.properties(id),
  status text NOT NULL DEFAULT 'pendente_analise' CHECK (status IN
    ('pendente_analise','em_analise','aprovada','recusada','convertida','cancelada')),
  desired_price numeric(14,2) CHECK (desired_price IS NULL OR desired_price >= 0),
  -- Valor mínimo interno do proprietário: NUNCA público (ver cabeçalho).
  internal_min_price numeric(14,2) CHECK (internal_min_price IS NULL OR internal_min_price >= 0),
  exclusivity_interest boolean,
  commission_percent numeric(5,2) CHECK (commission_percent IS NULL OR (commission_percent >= 0 AND commission_percent <= 100)),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text,
  reviewed_by uuid REFERENCES public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_capture_intakes_company_status
  ON public.capture_intakes (company_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_capture_intakes_contact_id ON public.capture_intakes (contact_id);
CREATE INDEX IF NOT EXISTS idx_capture_intakes_property_id ON public.capture_intakes (property_id);
CREATE INDEX IF NOT EXISTS idx_capture_intakes_submission_id ON public.capture_intakes (form_submission_id);

-- ----------------------------------------------------------------------------
-- 4. financing_preanalyses — pré-análise com dados declarados (não
--    comprovados); simulação é estimativa, nunca aprovação.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.financing_preanalyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  form_submission_id uuid REFERENCES public.form_submissions(id),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  spouse_contact_id uuid REFERENCES public.contacts(id),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  declared_income numeric(14,2) CHECK (declared_income IS NULL OR declared_income >= 0),
  spouse_declared_income numeric(14,2) CHECK (spouse_declared_income IS NULL OR spouse_declared_income >= 0),
  total_declared_income numeric(14,2) CHECK (total_declared_income IS NULL OR total_declared_income >= 0),
  commitments numeric(14,2) CHECK (commitments IS NULL OR commitments >= 0),
  down_payment numeric(14,2) CHECK (down_payment IS NULL OR down_payment >= 0),
  property_value numeric(14,2) CHECK (property_value IS NULL OR property_value >= 0),
  desired_installment numeric(14,2) CHECK (desired_installment IS NULL OR desired_installment >= 0),
  term_months integer CHECK (term_months IS NULL OR (term_months > 0 AND term_months <= 600)),
  estimated_max_installment numeric(14,2) CHECK (estimated_max_installment IS NULL OR estimated_max_installment >= 0),
  simulation jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_declared_not_verified boolean NOT NULL DEFAULT true CHECK (is_declared_not_verified),
  status text NOT NULL DEFAULT 'recebida' CHECK (status IN
    ('recebida','em_analise','aguardando_documentos','enviada_banco','aprovada','recusada','cancelada')),
  consent_version text,
  consent_at timestamptz,
  notes text,
  reviewed_by uuid REFERENCES public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_financing_preanalyses_company_status
  ON public.financing_preanalyses (company_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_financing_preanalyses_contact_id ON public.financing_preanalyses (contact_id);
CREATE INDEX IF NOT EXISTS idx_financing_preanalyses_spouse_id ON public.financing_preanalyses (spouse_contact_id);
CREATE INDEX IF NOT EXISTS idx_financing_preanalyses_submission_id ON public.financing_preanalyses (form_submission_id);

-- ----------------------------------------------------------------------------
-- 4b. form_links — enlace único por cliente (token opaco de un solo uso).
--     Solo se guarda el hash SHA-256 del token (patrón convites 017);
--     el token en claro lo devuelve create_form_link() una única vez.
--     Trazabilidad: destinatario/contacto, quién lo generó y cuándo,
--     cuándo se completó y con qué envío, revocación.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.form_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  form_id uuid NOT NULL REFERENCES public.public_forms(id),
  contact_id uuid REFERENCES public.contacts(id),
  token_hash text NOT NULL,
  recipient_name text,
  recipient_email text,
  recipient_whatsapp text,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN
    ('pendente','completado','expirado','revogado')),
  expires_at timestamptz NOT NULL,
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  submission_id uuid REFERENCES public.form_submissions(id),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES public.profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_form_links_token_hash UNIQUE (token_hash),
  CONSTRAINT ck_form_links_completed_pair CHECK (
    status <> 'completado'
    OR (completed_at IS NOT NULL AND submission_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_form_links_company_status
  ON public.form_links (company_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_form_links_contact_id ON public.form_links (contact_id);
CREATE INDEX IF NOT EXISTS idx_form_links_form_id ON public.form_links (form_id);

-- Vínculos do envio com o que foi criado (depois das tabelas existirem).
ALTER TABLE public.form_submissions ADD COLUMN IF NOT EXISTS capture_intake_id uuid REFERENCES public.capture_intakes(id);
ALTER TABLE public.form_submissions ADD COLUMN IF NOT EXISTS financing_preanalysis_id uuid REFERENCES public.financing_preanalyses(id);
ALTER TABLE public.form_submissions ADD COLUMN IF NOT EXISTS form_link_id uuid REFERENCES public.form_links(id);
CREATE INDEX IF NOT EXISTS idx_form_submissions_form_link_id
  ON public.form_submissions (form_link_id) WHERE form_link_id IS NOT NULL;

-- RLS por empresa + grants só para authenticated (anon: nada nas tabelas).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['capture_intakes','financing_preanalyses','form_links']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_tenant_isolation', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (company_id = public.current_company_id()) WITH CHECK (company_id = public.current_company_id())', t || '_tenant_isolation', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'trg_' || t || '_updated_at', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', 'trg_' || t || '_updated_at', t);
  END LOOP;
END $$;
-- form_links: la app lee y revoca (UPDATE); crear es solo por
-- create_form_link() (SECURITY DEFINER) y no se borra el historial.
REVOKE INSERT, DELETE ON public.form_links FROM authenticated;

-- ----------------------------------------------------------------------------
-- 5. Helpers internos (sem EXECUTE para anon/authenticated/PUBLIC)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.public_form_digits(p_text text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT regexp_replace(COALESCE(p_text, ''), '\D', '', 'g');
$$;

CREATE OR REPLACE FUNCTION public.public_form_valid_cpf(p_cpf text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  v text := public.public_form_digits(p_cpf);
  v_sum int; v_digit int; i int;
BEGIN
  IF length(v) <> 11 OR v ~ '^(\d)\1{10}$' THEN RETURN false; END IF;
  v_sum := 0;
  FOR i IN 1..9 LOOP v_sum := v_sum + substr(v, i, 1)::int * (11 - i); END LOOP;
  v_digit := (v_sum * 10) % 11; IF v_digit = 10 THEN v_digit := 0; END IF;
  IF v_digit <> substr(v, 10, 1)::int THEN RETURN false; END IF;
  v_sum := 0;
  FOR i IN 1..10 LOOP v_sum := v_sum + substr(v, i, 1)::int * (12 - i); END LOOP;
  v_digit := (v_sum * 10) % 11; IF v_digit = 10 THEN v_digit := 0; END IF;
  RETURN v_digit = substr(v, 11, 1)::int;
END;
$$;

-- Primeiro valor escalar não-vazio entre as chaves, nos objetos dados.
CREATE OR REPLACE FUNCTION public.public_form_text(p_objs jsonb[], p_keys text[])
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE o jsonb; k text; v text;
BEGIN
  FOREACH k IN ARRAY p_keys LOOP
    FOREACH o IN ARRAY p_objs LOOP
      IF o IS NOT NULL AND jsonb_typeof(o) = 'object' AND o ? k
         AND jsonb_typeof(o -> k) IN ('string','number','boolean') THEN
        v := NULLIF(btrim(o ->> k), '');
        IF v IS NOT NULL THEN RETURN v; END IF;
      END IF;
    END LOOP;
  END LOOP;
  RETURN NULL;
END;
$$;

-- Número a partir de número JSON ou texto pt-BR ("R$ 350.000,00", "1.500").
CREATE OR REPLACE FUNCTION public.public_form_numeric(p_objs jsonb[], p_keys text[])
RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE v text := public.public_form_text(p_objs, p_keys);
BEGIN
  IF v IS NULL THEN RETURN NULL; END IF;
  v := regexp_replace(v, '[^0-9,.\-]', '', 'g');
  IF v ~ '^-?\d{1,3}(\.\d{3})+(,\d+)?$' THEN
    v := replace(replace(v, '.', ''), ',', '.');
  ELSIF v LIKE '%,%' THEN
    v := replace(replace(v, '.', ''), ',', '.');
  END IF;
  BEGIN
    RETURN NULLIF(v, '')::numeric;
  EXCEPTION WHEN others THEN RETURN NULL;
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.public_form_bool(p_objs jsonb[], p_keys text[])
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE lower(COALESCE(public.public_form_text(p_objs, p_keys), ''))
    WHEN 'true' THEN true WHEN 'sim' THEN true WHEN 'yes' THEN true WHEN '1' THEN true
    WHEN 'false' THEN false WHEN 'nao' THEN false WHEN 'não' THEN false WHEN 'no' THEN false WHEN '0' THEN false
    ELSE NULL END;
$$;

-- Dedupe + cria/atualiza contato dentro da empresa (CPF > email > whatsapp).
-- Só preenche campos vazios; acrescenta client_kind e perfil (role).
CREATE OR REPLACE FUNCTION public.public_form_upsert_contact(
  p_company_id uuid, p_full_name text, p_cpf text, p_email text,
  p_whatsapp text, p_kind text, p_role contact_role,
  p_consent_at timestamptz, p_consent_source text,
  p_contact_id uuid DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  -- Contacto pre-vinculado por el enlace único: manda él, sin dedupe.
  IF p_contact_id IS NOT NULL THEN
    SELECT id INTO v_id FROM public.contacts
    WHERE id = p_contact_id AND company_id = p_company_id;
  END IF;
  IF v_id IS NULL AND p_cpf IS NOT NULL THEN
    SELECT id INTO v_id FROM public.contacts
    WHERE company_id = p_company_id AND cpf IS NOT NULL
      AND public.public_form_digits(cpf) = p_cpf LIMIT 1;
  END IF;
  IF v_id IS NULL AND p_email IS NOT NULL THEN
    SELECT id INTO v_id FROM public.contacts
    WHERE company_id = p_company_id AND email IS NOT NULL
      AND lower(email::text) = lower(p_email) LIMIT 1;
  END IF;
  IF v_id IS NULL AND p_whatsapp IS NOT NULL THEN
    SELECT id INTO v_id FROM public.contacts
    WHERE company_id = p_company_id
      AND (public.public_form_digits(whatsapp) = p_whatsapp
           OR public.public_form_digits(phone) = p_whatsapp) LIMIT 1;
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.contacts (company_id, type, full_name, cpf, email,
      whatsapp, phone, origin, status, client_kinds,
      consent_lgpd_at, consent_lgpd_source, last_contact_at)
    VALUES (p_company_id, 'person', p_full_name, p_cpf, p_email,
      p_whatsapp, p_whatsapp, 'other', 'prospect',
      CASE WHEN p_kind IS NULL THEN '{}'::text[] ELSE ARRAY[p_kind] END,
      p_consent_at, p_consent_source, now())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.contacts SET
      cpf = COALESCE(cpf, p_cpf),
      email = COALESCE(email, p_email),
      whatsapp = COALESCE(whatsapp, p_whatsapp),
      phone = COALESCE(phone, p_whatsapp),
      client_kinds = CASE WHEN p_kind IS NULL OR p_kind = ANY(client_kinds)
                          THEN client_kinds ELSE client_kinds || p_kind END,
      consent_lgpd_at = COALESCE(p_consent_at, consent_lgpd_at),
      consent_lgpd_source = COALESCE(p_consent_source, consent_lgpd_source),
      last_contact_at = now()
    WHERE id = v_id;
  END IF;

  IF p_role IS NOT NULL THEN
    INSERT INTO public.contact_profiles (company_id, contact_id, role)
    VALUES (p_company_id, v_id, p_role)
    ON CONFLICT (company_id, contact_id, role) DO NOTHING;
  END IF;
  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.public_form_digits(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.public_form_valid_cpf(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.public_form_text(jsonb[], text[]) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.public_form_numeric(jsonb[], text[]) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.public_form_bool(jsonb[], text[]) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.public_form_upsert_contact(uuid, text, text, text, text, text, contact_role, timestamptz, text, uuid) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. Seed dos 2 formulários base (idempotente, por empresa)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.seed_default_public_forms(p_company_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.public_forms (company_id, type, title, description,
    secure_token, status, is_active, fields_schema, slug, category, notify_on_submit)
  VALUES
    (p_company_id, 'capture', 'Captação de imóveis',
     'Quer vender ou alugar seu imóvel? Envie os dados e nossa equipe entra em contato.',
     gen_random_uuid()::text, 'open', true, '[]'::jsonb,
     'captacao-imoveis', 'captacao', true),
    (p_company_id, 'buyer', 'Pré-análise de financiamento',
     'Envie seus dados para uma pré-análise de financiamento. É uma estimativa com dados declarados, não uma aprovação.',
     gen_random_uuid()::text, 'open', true, '[]'::jsonb,
     'pre-analise-financiamento', 'preanalise', true)
  ON CONFLICT (company_id, slug) WHERE slug IS NOT NULL DO NOTHING;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.seed_default_public_forms(uuid) FROM PUBLIC, anon, authenticated;

-- Empresas futuras já nascem com os 2 formulários base.
CREATE OR REPLACE FUNCTION public.trg_seed_default_public_forms()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.seed_default_public_forms(NEW.id);
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.trg_seed_default_public_forms() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_companies_seed_public_forms ON public.companies;
CREATE TRIGGER trg_companies_seed_public_forms
  AFTER INSERT ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.trg_seed_default_public_forms();

-- Empresas já existentes.
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT id FROM public.companies LOOP
    PERFORM public.seed_default_public_forms(c.id);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 7. RPC get_public_form — só campos públicos, só se ativo/aberto/vigente
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_form(p_slug text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT jsonb_build_object('slug', slug, 'name', title,
           'description', description, 'is_active', is_active)
  FROM public.public_forms
  WHERE slug = lower(btrim(COALESCE(p_slug, '')))
    AND is_active AND status = 'open' AND allow_generic_link
    AND (expires_at IS NULL OR expires_at > now())
  ORDER BY created_at, id
  LIMIT 1;
$$;
REVOKE EXECUTE ON FUNCTION public.get_public_form(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_form(text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 8. RPC submit_public_form — valida, grava o envio e processa
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_public_form(
  p_slug text, p_payload jsonb, p_honeypot text DEFAULT NULL,
  p_token text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_form public.public_forms%ROWTYPE;
  v_link public.form_links%ROWTYPE;
  v_prelinked_contact_id uuid;
  v_submission_id uuid;
  v_contact_id uuid; v_spouse_id uuid;
  v_property_id uuid; v_intake_id uuid; v_preanalysis_id uuid;
  v_contact_obj jsonb; v_property_obj jsonb; v_spouse_obj jsonb; v_consent_obj jsonb;
  v_name text; v_email text; v_whatsapp text; v_cpf text;
  v_source text; v_consent_version text; v_consent_at timestamptz; v_consent_ok boolean;
  v_recent int; v_err text; v_code text;
  -- captação
  v_type property_type; v_purpose property_purpose; v_title text;
  v_street text; v_number text; v_neighborhood text; v_city text;
  v_sale numeric; v_rent numeric; v_desired numeric; v_min_price numeric;
  v_features jsonb; v_prop_code text; v_attempt int;
  -- pré-análise
  v_spouse_name text; v_spouse_cpf text; v_spouse_email text; v_spouse_whats text;
  v_income numeric; v_spouse_income numeric; v_total_income numeric;
  v_commitments numeric; v_down numeric; v_prop_value numeric;
  v_desired_inst numeric; v_term int; v_max_inst numeric; v_simulation jsonb;
  v_old_stage text; v_admin_id uuid;
BEGIN
  -- Honeypot preenchido = robô: bloqueia em silêncio, sem gravar nada.
  IF NULLIF(btrim(COALESCE(p_honeypot, '')), '') IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false);
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_payload');
  END IF;
  IF octet_length(p_payload::text) > 65536 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'payload_too_large');
  END IF;

  IF NULLIF(btrim(COALESCE(p_token, '')), '') IS NOT NULL THEN
    -- Enlace único: fila bloqueada para que dos envíos simultáneos con
    -- el mismo token no puedan completar los dos (un solo uso).
    SELECT * INTO v_link FROM public.form_links
    WHERE token_hash = encode(sha256(convert_to(btrim(p_token), 'UTF8')), 'hex')
    FOR UPDATE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'invalid_link');
    END IF;
    IF v_link.status = 'completado' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'link_completed');
    END IF;
    IF v_link.status = 'revogado' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'link_revoked');
    END IF;
    IF v_link.status = 'expirado' OR v_link.expires_at <= now() THEN
      UPDATE public.form_links SET status = 'expirado'
      WHERE id = v_link.id AND status = 'pendente';
      RETURN jsonb_build_object('ok', false, 'error', 'link_expired');
    END IF;
    SELECT * INTO v_form FROM public.public_forms WHERE id = v_link.form_id;
    IF NOT FOUND OR NOT v_form.is_active OR v_form.status <> 'open'
       OR (v_form.expires_at IS NOT NULL AND v_form.expires_at <= now()) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'form_inactive');
    END IF;
    IF NULLIF(btrim(COALESCE(p_slug, '')), '') IS NOT NULL
       AND lower(btrim(p_slug)) IS DISTINCT FROM v_form.slug THEN
      RETURN jsonb_build_object('ok', false, 'error', 'invalid_link');
    END IF;
    v_prelinked_contact_id := v_link.contact_id;
  ELSE
    SELECT * INTO v_form FROM public.public_forms
    WHERE slug = lower(btrim(COALESCE(p_slug, '')))
      AND is_active AND status = 'open'
      AND (expires_at IS NULL OR expires_at > now())
    ORDER BY created_at, id LIMIT 1;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'form_inactive');
    END IF;
    IF NOT v_form.allow_generic_link THEN
      RETURN jsonb_build_object('ok', false, 'error', 'link_required');
    END IF;
  END IF;

  v_contact_obj := COALESCE(p_payload -> 'contact', p_payload -> 'contato',
                     p_payload -> 'proprietario', p_payload -> 'comprador', '{}'::jsonb);
  v_property_obj := COALESCE(p_payload -> 'property', p_payload -> 'imovel',
                      p_payload -> 'dados_imovel', '{}'::jsonb);
  v_spouse_obj := COALESCE(p_payload -> 'spouse', p_payload -> 'conjuge', '{}'::jsonb);
  v_consent_obj := COALESCE(p_payload -> 'consent', p_payload -> 'consentimento',
                     p_payload -> 'lgpd', '{}'::jsonb);
  IF jsonb_typeof(v_contact_obj) <> 'object' THEN v_contact_obj := '{}'::jsonb; END IF;
  IF jsonb_typeof(v_property_obj) <> 'object' THEN v_property_obj := '{}'::jsonb; END IF;
  IF jsonb_typeof(v_spouse_obj) <> 'object' THEN v_spouse_obj := '{}'::jsonb; END IF;
  IF jsonb_typeof(v_consent_obj) <> 'object' THEN v_consent_obj := '{}'::jsonb; END IF;

  v_name := public.public_form_text(ARRAY[p_payload, v_contact_obj],
              ARRAY['full_name','nome_completo','nome','name']);
  v_email := lower(public.public_form_text(ARRAY[p_payload, v_contact_obj],
              ARRAY['email','e_mail']));
  v_whatsapp := NULLIF(public.public_form_digits(
              public.public_form_text(ARRAY[p_payload, v_contact_obj],
                ARRAY['whatsapp','telefone','celular','phone'])), '');
  v_cpf := NULLIF(public.public_form_digits(
              public.public_form_text(ARRAY[p_payload, v_contact_obj], ARRAY['cpf'])), '');
  v_source := COALESCE(public.public_form_text(ARRAY[p_payload],
                ARRAY['source','origem','utm_source']), v_form.slug);
  v_consent_ok := public.public_form_bool(ARRAY[v_consent_obj, p_payload],
                ARRAY['accepted','aceito','consent_accepted','lgpd_accepted','aceite_lgpd']);
  v_consent_version := public.public_form_text(ARRAY[v_consent_obj, p_payload],
                ARRAY['version','versao','consent_version','versao_consentimento']);
  BEGIN
    v_consent_at := public.public_form_text(ARRAY[v_consent_obj, p_payload],
                ARRAY['accepted_at','consent_at','data_consentimento'])::timestamptz;
  EXCEPTION WHEN others THEN v_consent_at := NULL;
  END;
  v_consent_at := COALESCE(v_consent_at, now());

  -- Rate-limit simples: 5 envios/hora por email ou whatsapp na empresa
  -- (envios já barrados por rate-limit não contam, para a janela andar).
  SELECT count(*) INTO v_recent FROM public.form_submissions
  WHERE company_id = v_form.company_id
    AND created_at > now() - interval '1 hour'
    AND processing_error IS DISTINCT FROM 'rate_limited'
    AND ((v_email IS NOT NULL AND submitter_email = v_email)
      OR (v_whatsapp IS NOT NULL AND submitter_whatsapp = v_whatsapp));

  -- O envio é gravado sempre (formulário ativo), mesmo se o
  -- processamento abaixo falhar: processing_error conta o motivo.
  INSERT INTO public.form_submissions (company_id, public_form_id, payload,
    status, source, consent_version, consent_at, submitter_email, submitter_whatsapp,
    processing_error, form_link_id)
  VALUES (v_form.company_id, v_form.id, p_payload, 'received', v_source,
    v_consent_version, CASE WHEN v_consent_ok THEN v_consent_at END,
    v_email, v_whatsapp,
    CASE WHEN v_recent >= 5 THEN 'rate_limited' END, v_link.id)
  RETURNING id INTO v_submission_id;

  IF v_recent >= 5 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'rate_limited',
             'submission_id', v_submission_id);
  END IF;

  BEGIN
    -- Validações de conteúdo (o envio já está gravado).
    IF v_name IS NULL OR length(v_name) < 2 THEN RAISE EXCEPTION 'invalid_payload: nome obrigatório'; END IF;
    IF v_email IS NULL AND v_whatsapp IS NULL THEN RAISE EXCEPTION 'invalid_payload: email ou whatsapp obrigatório'; END IF;
    IF v_email IS NOT NULL AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'invalid_email'; END IF;
    IF v_whatsapp IS NOT NULL AND length(v_whatsapp) NOT BETWEEN 10 AND 15 THEN RAISE EXCEPTION 'invalid_whatsapp'; END IF;
    IF v_cpf IS NOT NULL AND NOT public.public_form_valid_cpf(v_cpf) THEN RAISE EXCEPTION 'invalid_cpf'; END IF;
    IF v_consent_ok IS DISTINCT FROM true OR v_consent_version IS NULL THEN
      RAISE EXCEPTION 'invalid_consent: consentimento LGPD com versão é obrigatório';
    END IF;

    IF v_form.category = 'captacao' THEN
      v_contact_id := public.public_form_upsert_contact(v_form.company_id,
        v_name, v_cpf, v_email, v_whatsapp, 'proprietario', 'owner',
        v_consent_at, 'formulario_publico:' || v_form.slug, v_prelinked_contact_id);

      v_type := CASE lower(COALESCE(public.public_form_text(
          ARRAY[p_payload, v_property_obj], ARRAY['property_type','tipo_imovel','tipo']), ''))
        WHEN 'house' THEN 'house' WHEN 'casa' THEN 'house'
        WHEN 'apartment' THEN 'apartment' WHEN 'apartamento' THEN 'apartment'
        WHEN 'land' THEN 'land' WHEN 'terreno' THEN 'land' WHEN 'lote' THEN 'land'
        WHEN 'commercial' THEN 'commercial' WHEN 'comercial' THEN 'commercial'
        WHEN 'rural' THEN 'rural' WHEN 'studio' THEN 'studio'
        WHEN 'townhouse' THEN 'townhouse' WHEN 'sobrado' THEN 'townhouse'
        ELSE 'other' END;
      v_purpose := CASE lower(COALESCE(public.public_form_text(
          ARRAY[p_payload, v_property_obj], ARRAY['purpose','finalidade']), ''))
        WHEN 'rent' THEN 'rent' WHEN 'locacao' THEN 'rent' WHEN 'locação' THEN 'rent'
        WHEN 'aluguel' THEN 'rent'
        WHEN 'sale_and_rent' THEN 'sale_and_rent' WHEN 'venda_e_locacao' THEN 'sale_and_rent'
        WHEN 'administration' THEN 'administration' WHEN 'administracao' THEN 'administration'
        WHEN 'appraisal' THEN 'appraisal' WHEN 'avaliacao' THEN 'appraisal'
        ELSE 'sale' END;
      v_street := public.public_form_text(ARRAY[p_payload, v_property_obj],
                    ARRAY['address_street','endereco_rua','rua','logradouro','endereco']);
      v_number := public.public_form_text(ARRAY[p_payload, v_property_obj],
                    ARRAY['address_number','numero']);
      v_neighborhood := public.public_form_text(ARRAY[p_payload, v_property_obj],
                    ARRAY['address_neighborhood','bairro']);
      v_city := public.public_form_text(ARRAY[p_payload, v_property_obj],
                    ARRAY['address_city','cidade']);
      v_title := COALESCE(public.public_form_text(ARRAY[p_payload, v_property_obj],
                    ARRAY['title','titulo']),
                  'Imóvel em captação' || COALESCE(' — ' || v_neighborhood, '')
                    || COALESCE(', ' || v_city, ''));
      v_sale := public.public_form_numeric(ARRAY[p_payload, v_property_obj],
                  ARRAY['sale_price','preco_venda','valor_venda']);
      v_rent := public.public_form_numeric(ARRAY[p_payload, v_property_obj],
                  ARRAY['rent_price','preco_locacao','valor_aluguel']);
      v_desired := COALESCE(public.public_form_numeric(ARRAY[p_payload, v_property_obj],
                  ARRAY['desired_price','valor_pretendido','preco_pretendido']),
                  v_sale, v_rent);
      v_min_price := public.public_form_numeric(ARRAY[p_payload, v_property_obj],
                  ARRAY['minimum_price','valor_minimo','preco_minimo']);
      IF v_sale IS NULL AND v_purpose IN ('sale','sale_and_rent') THEN v_sale := v_desired; END IF;
      IF v_rent IS NULL AND v_purpose IN ('rent','sale_and_rent') THEN v_rent := v_desired; END IF;
      v_features := CASE WHEN jsonb_typeof(COALESCE(p_payload -> 'features',
                      p_payload -> 'caracteristicas', v_property_obj -> 'features',
                      v_property_obj -> 'caracteristicas')) = 'object'
                    THEN COALESCE(p_payload -> 'features', p_payload -> 'caracteristicas',
                           v_property_obj -> 'features', v_property_obj -> 'caracteristicas')
                    ELSE '{}'::jsonb END
                  || jsonb_build_object('origem_formulario', v_form.slug,
                       'preliminar', true, 'dados_declarados', true);

      -- Reenvio do mesmo imóvel (mesmo contato + endereço/título) reusa a
      -- captação pendente em vez de duplicar imóvel preliminar.
      SELECT ci.id, ci.property_id INTO v_intake_id, v_property_id
      FROM public.capture_intakes ci
      JOIN public.properties pr ON pr.id = ci.property_id
      WHERE ci.company_id = v_form.company_id AND ci.contact_id = v_contact_id
        AND ci.status IN ('pendente_analise','em_analise')
        AND ((v_street IS NOT NULL AND v_number IS NOT NULL
              AND lower(COALESCE(pr.address_street,'')) = lower(v_street)
              AND COALESCE(pr.address_number,'') = v_number)
             OR (v_street IS NULL AND lower(pr.title) = lower(v_title)))
      ORDER BY ci.created_at DESC LIMIT 1;

      IF v_property_id IS NULL THEN
        v_attempt := 0;
        LOOP
          v_attempt := v_attempt + 1;
          v_prop_code := 'CAP-' || upper(substr(md5(gen_random_uuid()::text), 1, 8));
          BEGIN
            INSERT INTO public.properties (company_id, code, title, description,
              type, purpose, status, owner_id,
              address_street, address_number, address_complement,
              address_neighborhood, address_city, address_state, address_zip_code,
              total_area_m2, built_area_m2, bedrooms, suites, bathrooms, garages,
              features, sale_price, rent_price, condo_fee, iptu_value)
            VALUES (v_form.company_id, v_prop_code, v_title,
              public.public_form_text(ARRAY[p_payload, v_property_obj],
                ARRAY['description','descricao']),
              v_type, v_purpose, 'capture', v_contact_id,
              v_street, v_number,
              public.public_form_text(ARRAY[p_payload, v_property_obj],
                ARRAY['address_complement','complemento']),
              v_neighborhood, COALESCE(v_city, 'Campo Grande'),
              COALESCE(upper(public.public_form_text(ARRAY[p_payload, v_property_obj],
                ARRAY['address_state','uf','estado'])), 'MS'),
              public.public_form_text(ARRAY[p_payload, v_property_obj],
                ARRAY['address_zip_code','cep']),
              public.public_form_numeric(ARRAY[p_payload, v_property_obj],
                ARRAY['total_area_m2','area_total','area_terreno']),
              public.public_form_numeric(ARRAY[p_payload, v_property_obj],
                ARRAY['built_area_m2','area_construida']),
              LEAST(GREATEST(COALESCE(public.public_form_numeric(
                ARRAY[p_payload, v_property_obj], ARRAY['bedrooms','quartos']), 0)::int, 0), 50),
              LEAST(GREATEST(COALESCE(public.public_form_numeric(
                ARRAY[p_payload, v_property_obj], ARRAY['suites']), 0)::int, 0), 50),
              LEAST(GREATEST(COALESCE(public.public_form_numeric(
                ARRAY[p_payload, v_property_obj], ARRAY['bathrooms','banheiros']), 0)::int, 0), 50),
              LEAST(GREATEST(COALESCE(public.public_form_numeric(
                ARRAY[p_payload, v_property_obj], ARRAY['garages','vagas']), 0)::int, 0), 50),
              v_features, v_sale, v_rent,
              public.public_form_numeric(ARRAY[p_payload, v_property_obj],
                ARRAY['condo_fee','condominio','taxa_condominio']),
              public.public_form_numeric(ARRAY[p_payload, v_property_obj],
                ARRAY['iptu_value','iptu']))
            RETURNING id INTO v_property_id;
            EXIT;
          EXCEPTION WHEN unique_violation THEN
            IF v_attempt >= 5 THEN RAISE; END IF;
          END;
        END LOOP;

        INSERT INTO public.capture_intakes (company_id, form_submission_id,
          contact_id, property_id, desired_price, internal_min_price,
          exclusivity_interest, commission_percent, payload)
        VALUES (v_form.company_id, v_submission_id, v_contact_id, v_property_id,
          v_desired, v_min_price,
          public.public_form_bool(ARRAY[p_payload, v_property_obj],
            ARRAY['exclusivity_interest','interesse_exclusividade','exclusividade']),
          public.public_form_numeric(ARRAY[p_payload, v_property_obj],
            ARRAY['commission_percent','comissao_percentual']),
          p_payload)
        RETURNING id INTO v_intake_id;
      ELSE
        UPDATE public.capture_intakes SET
          desired_price = COALESCE(v_desired, desired_price),
          internal_min_price = COALESCE(v_min_price, internal_min_price),
          payload = p_payload
        WHERE id = v_intake_id;
        UPDATE public.properties SET
          sale_price = COALESCE(v_sale, sale_price),
          rent_price = COALESCE(v_rent, rent_price)
        WHERE id = v_property_id;
      END IF;

    ELSIF v_form.category = 'preanalise' THEN
      v_contact_id := public.public_form_upsert_contact(v_form.company_id,
        v_name, v_cpf, v_email, v_whatsapp, 'comprador', 'buyer',
        v_consent_at, 'formulario_publico:' || v_form.slug, v_prelinked_contact_id);

      v_spouse_name := public.public_form_text(ARRAY[v_spouse_obj, p_payload],
        ARRAY['full_name','nome_completo','nome','spouse_name','nome_conjuge','conjuge_nome']);
      -- Nome do cônjuge só vale se veio do objeto spouse/conjuge ou de
      -- chave explícita spouse_*/conjuge_* (não reusar o nome principal).
      IF public.public_form_text(ARRAY[v_spouse_obj], ARRAY['full_name','nome_completo','nome']) IS NULL
         AND public.public_form_text(ARRAY[p_payload],
               ARRAY['spouse_name','nome_conjuge','conjuge_nome']) IS NULL THEN
        v_spouse_name := NULL;
      END IF;
      IF v_spouse_name IS NOT NULL THEN
        -- Datos del cónyuge: solo del objeto spouse/conjuge o de claves
        -- explícitas spouse_*/ *_conjuge (nunca los del titular).
        v_spouse_cpf := NULLIF(public.public_form_digits(COALESCE(
          public.public_form_text(ARRAY[v_spouse_obj], ARRAY['cpf']),
          public.public_form_text(ARRAY[p_payload], ARRAY['spouse_cpf','cpf_conjuge']))), '');
        IF v_spouse_cpf IS NOT NULL AND NOT public.public_form_valid_cpf(v_spouse_cpf) THEN
          RAISE EXCEPTION 'invalid_spouse_cpf';
        END IF;
        IF v_spouse_cpf IS DISTINCT FROM v_cpf THEN
          v_spouse_email := lower(COALESCE(
            public.public_form_text(ARRAY[v_spouse_obj], ARRAY['email']),
            public.public_form_text(ARRAY[p_payload], ARRAY['spouse_email','email_conjuge'])));
          v_spouse_whats := NULLIF(public.public_form_digits(COALESCE(
            public.public_form_text(ARRAY[v_spouse_obj], ARRAY['whatsapp','telefone','celular']),
            public.public_form_text(ARRAY[p_payload], ARRAY['spouse_whatsapp','whatsapp_conjuge']))), '');
          v_spouse_id := public.public_form_upsert_contact(v_form.company_id,
            v_spouse_name, v_spouse_cpf, v_spouse_email, v_spouse_whats,
            'comprador', 'buyer', v_consent_at,
            'formulario_publico:' || v_form.slug || ':conjuge');
          IF v_spouse_id = v_contact_id THEN v_spouse_id := NULL; END IF;
        END IF;
      END IF;

      v_income := public.public_form_numeric(ARRAY[p_payload],
        ARRAY['declared_income','renda_declarada','renda_mensal','renda','income']);
      v_spouse_income := COALESCE(
        public.public_form_numeric(ARRAY[p_payload], ARRAY['spouse_income','renda_conjuge']),
        public.public_form_numeric(ARRAY[v_spouse_obj],
          ARRAY['declared_income','renda_declarada','renda_mensal','renda','income']));
      -- Sem objeto cônjuge, não duplicar a renda principal como do cônjuge.
      IF v_spouse_id IS NULL THEN v_spouse_income := NULL; END IF;
      v_total_income := NULLIF(COALESCE(v_income, 0) + COALESCE(v_spouse_income, 0), 0);
      v_commitments := public.public_form_numeric(ARRAY[p_payload],
        ARRAY['commitments','compromissos_mensais','dividas_mensais','compromissos']);
      v_down := public.public_form_numeric(ARRAY[p_payload],
        ARRAY['down_payment','entrada','valor_entrada']);
      v_prop_value := public.public_form_numeric(ARRAY[p_payload, v_property_obj],
        ARRAY['property_value','valor_imovel','preco_imovel','budget_max','orcamento_maximo']);
      v_desired_inst := public.public_form_numeric(ARRAY[p_payload],
        ARRAY['desired_installment','parcela_desejada']);
      v_term := NULLIF(LEAST(GREATEST(COALESCE(public.public_form_numeric(
        ARRAY[p_payload], ARRAY['term_months','prazo_meses']), 0)::int, 0), 600), 0);
      -- Estimativa simples e transparente: parcela máxima ≈ 30% da renda
      -- declarada total menos compromissos mensais declarados.
      v_max_inst := CASE WHEN v_total_income IS NOT NULL
        THEN round(GREATEST(0, v_total_income * 0.30 - COALESCE(v_commitments, 0)), 2)
        ELSE public.public_form_numeric(ARRAY[p_payload],
               ARRAY['estimated_max_installment','parcela_maxima_estimada']) END;
      v_simulation := jsonb_build_object(
        'base', 'dados_declarados_nao_comprovados',
        'percentual_comprometimento_renda', 30,
        'renda_total_declarada', v_total_income,
        'compromissos_mensais_declarados', v_commitments,
        'parcela_maxima_estimada', v_max_inst,
        'valor_imovel', v_prop_value,
        'entrada_declarada', v_down,
        'valor_a_financiar_estimado',
          CASE WHEN v_prop_value IS NOT NULL
               THEN GREATEST(0, v_prop_value - COALESCE(v_down, 0)) END,
        'prazo_meses', v_term,
        'aviso', 'Pré-análise com dados declarados e não comprovados. Não é aprovação de financiamento; a decisão é do banco.')
        || CASE WHEN jsonb_typeof(COALESCE(p_payload -> 'simulation',
                    p_payload -> 'simulacao')) = 'object'
                THEN jsonb_build_object('simulacao_informada',
                       COALESCE(p_payload -> 'simulation', p_payload -> 'simulacao'))
                ELSE '{}'::jsonb END;

      INSERT INTO public.financing_preanalyses (company_id, form_submission_id,
        contact_id, spouse_contact_id, payload, declared_income,
        spouse_declared_income, total_declared_income, commitments,
        down_payment, property_value, desired_installment, term_months,
        estimated_max_installment, simulation, consent_version, consent_at)
      VALUES (v_form.company_id, v_submission_id, v_contact_id, v_spouse_id,
        p_payload, v_income, v_spouse_income, v_total_income, v_commitments,
        v_down, v_prop_value, v_desired_inst, v_term, v_max_inst, v_simulation,
        v_consent_version, v_consent_at)
      RETURNING id INTO v_preanalysis_id;

      -- Oportunidade no funil de venda (sem regredir quem já avançou).
      SELECT funnel_stage INTO v_old_stage FROM public.contacts WHERE id = v_contact_id;
      UPDATE public.contacts SET
        funnel_operation = COALESCE(funnel_operation, 'venda'),
        funnel_stage = COALESCE(funnel_stage, 'novo_contato'),
        needs_financing = true,
        payment_method = COALESCE(payment_method, 'financiamento'),
        budget_max = COALESCE(v_prop_value, budget_max),
        next_activity_at = now() + interval '1 day'
      WHERE id = v_contact_id;
      IF v_old_stage IS NULL THEN
        INSERT INTO public.funnel_history (company_id, contact_id,
          operation_type, from_stage, to_stage, reason)
        VALUES (v_form.company_id, v_contact_id, 'venda', NULL, 'novo_contato',
          'Pré-análise de financiamento pelo formulário público');
      END IF;

    ELSE
      -- Categorias futuras/personalizadas: só contato + envio gravado.
      v_contact_id := public.public_form_upsert_contact(v_form.company_id,
        v_name, v_cpf, v_email, v_whatsapp, NULL, NULL,
        v_consent_at, 'formulario_publico:' || v_form.slug, v_prelinked_contact_id);
    END IF;

    UPDATE public.form_submissions SET
      contact_id = v_contact_id, property_id = v_property_id,
      capture_intake_id = v_intake_id,
      financing_preanalysis_id = v_preanalysis_id,
      processed_at = now(), processing_error = NULL
    WHERE id = v_submission_id;

    -- Enlace único: se completa solo con el envío procesado (si la
    -- validación falló, sigue pendiente y el cliente puede reintentar).
    IF v_link.id IS NOT NULL THEN
      UPDATE public.form_links SET status = 'completado',
        completed_at = now(), submission_id = v_submission_id,
        contact_id = COALESCE(contact_id, v_contact_id)
      WHERE id = v_link.id AND status = 'pendente';
      IF NOT FOUND THEN RAISE EXCEPTION 'link_completed'; END IF;
    END IF;

    -- Aviso interno + tarefa de acompanhamento (se as tabelas existem —
    -- notifications 015, contact_tasks 003 — e o formulário pede aviso).
    SELECT p.id INTO v_admin_id
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.id AND ur.company_id = p.company_id
    JOIN public.roles r ON r.id = ur.role_id AND r.name = 'administrador'
    WHERE p.company_id = v_form.company_id AND p.status = 'active'
    ORDER BY p.created_at LIMIT 1;
    IF v_admin_id IS NULL THEN
      SELECT id INTO v_admin_id FROM public.profiles
      WHERE company_id = v_form.company_id AND status = 'active'
      ORDER BY created_at LIMIT 1;
    END IF;

    IF v_form.notify_on_submit THEN
      INSERT INTO public.notifications (company_id, user_id, type, title,
        message, payload, related_entity_type, related_entity_id)
      SELECT v_form.company_id, p.id, 'other',
        CASE v_form.category
          WHEN 'captacao' THEN 'Nova captação pelo formulário público'
          WHEN 'preanalise' THEN 'Nova pré-análise de financiamento'
          ELSE 'Novo envio de formulário público' END,
        v_name || ' enviou o formulário "' || v_form.title || '".',
        jsonb_build_object('submission_id', v_submission_id, 'slug', v_form.slug,
          'category', v_form.category, 'contact_id', v_contact_id),
        'form_submission', v_submission_id
      FROM public.profiles p
      WHERE p.company_id = v_form.company_id AND p.status = 'active'
        AND (v_admin_id IS NULL OR p.id IN (
              SELECT ur.user_id FROM public.user_roles ur
              JOIN public.roles r ON r.id = ur.role_id AND r.name = 'administrador'
              WHERE ur.company_id = v_form.company_id)
             OR NOT EXISTS (SELECT 1 FROM public.user_roles ur
              JOIN public.roles r ON r.id = ur.role_id AND r.name = 'administrador'
              WHERE ur.company_id = v_form.company_id))
        AND NOT EXISTS (SELECT 1 FROM public.notification_preferences np
              WHERE np.company_id = v_form.company_id AND np.user_id = p.id
                AND np.channel = 'interno'
                AND np.category IN ('formularios', v_form.category, v_form.slug)
                AND NOT np.is_enabled);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.contact_tasks
                   WHERE company_id = v_form.company_id AND contact_id = v_contact_id
                     AND status IN ('pending','in_progress')
                     AND title LIKE 'Acompanhar envio do formulário%'
                     AND created_at > now() - interval '1 day') THEN
      INSERT INTO public.contact_tasks (company_id, contact_id, assigned_to,
        title, description, due_at, priority, status)
      VALUES (v_form.company_id, v_contact_id, v_admin_id,
        'Acompanhar envio do formulário: ' || v_form.title,
        'Contato ' || v_name || ' (' || COALESCE(v_whatsapp, v_email, 'sem canal') ||
          ') enviou o formulário público ' || v_form.slug || '.',
        now() + interval '1 day', 'high', 'pending');
    END IF;

  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
    v_code := split_part(v_err, ':', 1);
    IF v_code NOT IN ('invalid_payload','invalid_email','invalid_whatsapp',
                      'invalid_cpf','invalid_spouse_cpf','invalid_consent','link_completed') THEN
      v_code := 'processing_failed';
    END IF;
    UPDATE public.form_submissions
    SET processing_error = left(v_err, 500), processed_at = now()
    WHERE id = v_submission_id;
    RETURN jsonb_build_object('ok', false, 'error', v_code,
             'submission_id', v_submission_id);
  END;

  RETURN jsonb_build_object('ok', true, 'submission_id', v_submission_id,
    'contact_id', v_contact_id, 'property_id', v_property_id,
    'capture_intake_id', v_intake_id,
    'financing_preanalysis_id', v_preanalysis_id);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.submit_public_form(text, jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_public_form(text, jsonb, text, text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 9. Enlaces únicos: crear (authenticated), consultar (anon), revocar
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_form_link(
  p_slug text,
  p_contact_id uuid DEFAULT NULL,
  p_recipient_name text DEFAULT NULL,
  p_recipient_email text DEFAULT NULL,
  p_recipient_whatsapp text DEFAULT NULL,
  p_expires_days int DEFAULT 7
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_company_id uuid := public.current_company_id();
  v_form public.public_forms%ROWTYPE;
  v_contact public.contacts%ROWTYPE;
  v_days int := LEAST(GREATEST(COALESCE(p_expires_days, 7), 1), 90);
  v_token text; v_link_id uuid; v_expires timestamptz; v_attempt int := 0;
BEGIN
  IF v_user_id IS NULL OR v_company_id IS NULL THEN
    RAISE EXCEPTION 'form_link_no_session: se requiere sesión de la empresa';
  END IF;
  SELECT * INTO v_form FROM public.public_forms
  WHERE company_id = v_company_id AND slug = lower(btrim(COALESCE(p_slug, '')))
  ORDER BY created_at, id LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'form_link_unknown_form: no hay formulario con ese slug en tu empresa';
  END IF;
  IF p_contact_id IS NOT NULL THEN
    SELECT * INTO v_contact FROM public.contacts
    WHERE id = p_contact_id AND company_id = v_company_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'form_link_unknown_contact: el contacto no es de tu empresa';
    END IF;
  END IF;
  v_expires := now() + make_interval(days => v_days);
  LOOP
    v_attempt := v_attempt + 1;
    -- Token opaco de 64 hex (entropía de dos UUID + reloj); en la
    -- tabla solo queda su SHA-256.
    v_token := encode(sha256(convert_to(
      gen_random_uuid()::text || gen_random_uuid()::text || clock_timestamp()::text,
      'UTF8')), 'hex');
    BEGIN
      INSERT INTO public.form_links (company_id, form_id, contact_id,
        token_hash, recipient_name, recipient_email, recipient_whatsapp,
        expires_at, created_by)
      VALUES (v_company_id, v_form.id, p_contact_id,
        encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
        COALESCE(NULLIF(btrim(COALESCE(p_recipient_name, '')), ''), v_contact.full_name),
        COALESCE(NULLIF(lower(btrim(COALESCE(p_recipient_email, ''))), ''), v_contact.email::text),
        COALESCE(NULLIF(public.public_form_digits(p_recipient_whatsapp), ''), v_contact.whatsapp),
        v_expires, v_user_id)
      RETURNING id INTO v_link_id;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt >= 5 THEN RAISE; END IF;
    END;
  END LOOP;
  RETURN jsonb_build_object('form_link_id', v_link_id, 'token', v_token,
    'slug', v_form.slug, 'status', 'pendente', 'expires_at', v_expires,
    'contact_id', p_contact_id);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.create_form_link(text, uuid, text, text, text, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_form_link(text, uuid, text, text, text, int) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_public_form_link(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public AS $$
DECLARE v_link public.form_links%ROWTYPE; v_form public.public_forms%ROWTYPE;
  v_status text;
BEGIN
  IF NULLIF(btrim(COALESCE(p_token, '')), '') IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_link FROM public.form_links
  WHERE token_hash = encode(sha256(convert_to(btrim(p_token), 'UTF8')), 'hex');
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO v_form FROM public.public_forms WHERE id = v_link.form_id;
  v_status := CASE WHEN v_link.status = 'pendente' AND v_link.expires_at <= now()
                   THEN 'expirado' ELSE v_link.status END;
  RETURN jsonb_build_object('slug', v_form.slug, 'name', v_form.title,
    'description', v_form.description, 'status', v_status,
    'expires_at', v_link.expires_at,
    'is_active', v_form.is_active AND v_form.status = 'open',
    -- Prefill mínimo y no sensible, solo con el enlace vigente.
    'recipient_name', CASE WHEN v_status = 'pendente'
                           THEN v_link.recipient_name END);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_public_form_link(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_form_link(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.revoke_form_link(p_form_link_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user_id uuid := auth.uid(); v_company_id uuid := public.current_company_id();
  v_status text;
BEGIN
  IF v_user_id IS NULL OR v_company_id IS NULL THEN
    RAISE EXCEPTION 'form_link_no_session: se requiere sesión de la empresa';
  END IF;
  UPDATE public.form_links SET status = 'revogado',
    revoked_at = now(), revoked_by = v_user_id
  WHERE id = p_form_link_id AND company_id = v_company_id AND status = 'pendente'
  RETURNING status INTO v_status;
  IF NOT FOUND THEN
    SELECT status INTO v_status FROM public.form_links
    WHERE id = p_form_link_id AND company_id = v_company_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'form_link_unknown: enlace no encontrado en tu empresa';
    END IF;
  END IF;
  RETURN jsonb_build_object('form_link_id', p_form_link_id, 'status', v_status);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.revoke_form_link(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_form_link(uuid) TO authenticated;

-- ============================================================================
-- Fim da migração 019.
-- PENDENTE HONESTO (fora do escopo aditivo): `anon` ainda tem os GRANTs
-- diretos da migração 016 (SELECT public_forms, INSERT form_submissions/
-- form_documents) usados pela página antiga por token. Quando a UI migrar
-- 100% para estas RPCs, revogar esses GRANTs e as políticas *_public_*
-- numa migração própria. As tabelas novas (capture_intakes,
-- financing_preanalyses, form_links) já nascem sem nenhum acesso de
-- anon: só EXECUTE nas RPCs públicas.
-- ============================================================================

-- ============================================================================
-- §28 UNA SOLA INMOBILIARIA: cerrar la creación de empresas también en BD.
-- La UI ya no ofrece crear empresa (acceso solo por convite, migración 017);
-- se retira la política que permitía a cualquier autenticado insertar en
-- companies (migración 002). La empresa existente y sus datos no se tocan;
-- select/update/delete de la propia empresa siguen como estaban.
-- ============================================================================
DROP POLICY IF EXISTS companies_insert_authenticated ON public.companies;
