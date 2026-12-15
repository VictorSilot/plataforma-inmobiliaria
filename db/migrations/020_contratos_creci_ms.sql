-- ============================================================================
-- Migração 020: contratos CRECI-MS (Etapa 21)
-- Apenas aditiva e idempotente. Não remove nem altera colunas existentes.
-- - contracts.guarantor_id: fiador ancorado ao contrato (contacts).
-- - contracts.signature_provider / signed_uploaded_at / signed_uploaded_by:
--   registro da versão assinada externamente (ex.: gov.br). A assinatura
--   NÃO é simulada na plataforma: o PDF assinado é enviado pelo usuário.
--   (signed_pdf_storage_path e signed_at já existem desde a 006.)
-- - contract_templates.source / catalog_id / review_status: origem CRECI-MS
--   e estado de revisão do modelo importado.
-- RLS das tabelas já existe (006, *_tenant_isolation); nenhuma tabela nova.
-- ============================================================================

ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS guarantor_id uuid REFERENCES public.contacts(id);
ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS signature_provider text;
ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS signed_uploaded_at timestamptz;
ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS signed_uploaded_by uuid REFERENCES public.profiles(id);

CREATE INDEX IF NOT EXISTS idx_contracts_guarantor_id
  ON public.contracts (guarantor_id) WHERE guarantor_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contracts_client_id
  ON public.contracts (client_id) WHERE client_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contracts_owner_id
  ON public.contracts (owner_id) WHERE owner_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contracts_property_id
  ON public.contracts (property_id) WHERE property_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contracts_broker_id
  ON public.contracts (broker_id) WHERE broker_id IS NOT NULL;

ALTER TABLE public.contract_templates
  ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE public.contract_templates
  ADD COLUMN IF NOT EXISTS catalog_id text;
ALTER TABLE public.contract_templates
  ADD COLUMN IF NOT EXISTS review_status text
  CHECK (review_status IS NULL OR review_status IN
    ('referencia_para_revisao', 'em_revisao', 'aprovado'));

CREATE INDEX IF NOT EXISTS idx_contract_templates_company_catalog
  ON public.contract_templates (company_id, catalog_id) WHERE catalog_id IS NOT NULL;
