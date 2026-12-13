import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock, callsTo } from './mockClient';
import {
  getPublicFormByToken,
  submitPublicForm,
} from '@/features/formularios/services/publicForms';
import type { PublicForm } from '@/features/formularios/types';

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';
const TOKEN = 'a1616161-6161-4616-8616-161616161616';

const ACTIVE_FORM: PublicForm = {
  id: '16161616-1616-1616-1616-161616161616',
  company_id: COMPANY_ID,
  type: 'rental_candidate',
  title: 'Formulário de candidato a aluguel (TESTE)',
  description: null,
  secure_token: TOKEN,
  property_id: null,
  contact_id: null,
  expires_at: null,
  status: 'open',
  is_active: true,
  fields_schema: [
    { key: 'full_name', label: 'Nome completo', type: 'text', required: true },
    { key: 'email', label: 'E-mail', type: 'email', required: true },
    { key: 'phone', label: 'Telefone', type: 'phone', required: false },
    { key: 'proof_of_income', label: 'Comprovante de renda', type: 'file', required: true },
  ],
  created_by: null,
  created_at: '2026-12-08T12:00:00Z',
  updated_at: '2026-12-08T12:00:00Z',
};

function mockForm(form: PublicForm | null) {
  mock.results.set('public_forms', { maybeSingle: { data: form, error: null } });
}

describe('getPublicFormByToken', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('retorna o formulário ativo e aberto', async () => {
    mockForm(ACTIVE_FORM);
    const form = await getPublicFormByToken(TOKEN);
    expect(form?.id).toBe(ACTIVE_FORM.id);
    expect(callsTo(mock, 'public_forms', 'eq')).toContainEqual({
      table: 'public_forms',
      method: 'eq',
      args: ['secure_token', TOKEN],
    });
  });

  it('um formulário inativo NÃO é acessível publicamente', async () => {
    mockForm({ ...ACTIVE_FORM, is_active: false });
    const form = await getPublicFormByToken(TOKEN);
    expect(form).toBeNull();
  });

  it('um formulário expirado NÃO é acessível publicamente', async () => {
    mockForm({ ...ACTIVE_FORM, expires_at: '2026-01-01T00:00:00Z' });
    const form = await getPublicFormByToken(TOKEN);
    expect(form).toBeNull();
  });

  it('um formulário em outro estado NÃO é acessível publicamente', async () => {
    mockForm({ ...ACTIVE_FORM, status: 'expired' });
    const form = await getPublicFormByToken(TOKEN);
    expect(form).toBeNull();
  });

  it('um token inexistente NÃO é acessível publicamente', async () => {
    mockForm(null);
    const form = await getPublicFormByToken('token-que-nao-existe');
    expect(form).toBeNull();
  });
});

describe('submitPublicForm', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    mockForm(ACTIVE_FORM);
  });

  it('cria um envio com status received e registra os documentos', async () => {
    const result = await submitPublicForm(
      TOKEN,
      { full_name: 'Candidato de Teste', email: 'candidato@teste.invalid', phone: '' },
      [{ fieldKey: 'proof_of_income', fileName: 'comprovante.pdf', mimeType: 'application/pdf' }],
    );
    expect(result.submissionId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );

    const submissionInserts = callsTo(mock, 'form_submissions', 'insert');
    expect(submissionInserts).toHaveLength(1);
    const submissionRow = submissionInserts[0].args[0] as Record<string, unknown>;
    expect(submissionRow.id).toBe(result.submissionId);
    expect(submissionRow.company_id).toBe(COMPANY_ID);
    expect(submissionRow.public_form_id).toBe(ACTIVE_FORM.id);
    expect(submissionRow.status).toBe('received');
    expect(submissionRow.payload).toEqual({
      full_name: 'Candidato de Teste',
      email: 'candidato@teste.invalid',
      phone: null,
    });

    const documentInserts = callsTo(mock, 'form_documents', 'insert');
    expect(documentInserts).toHaveLength(1);
    const documentRow = documentInserts[0].args[0] as Record<string, unknown>;
    expect(documentRow.form_submission_id).toBe(result.submissionId);
    expect(documentRow.document_type).toBe('proof_of_income');
    expect(documentRow.file_name).toBe('comprovante.pdf');
    expect(documentRow.storage_path).toBe(
      `${COMPANY_ID}/formularios/${result.submissionId}/comprovante.pdf`,
    );
  });

  it('a validação de campos obrigatórios bloqueia o envio', async () => {
    await expect(
      submitPublicForm(TOKEN, { full_name: '', email: '' }, [
        { fieldKey: 'proof_of_income', fileName: 'comprovante.pdf', mimeType: 'application/pdf' },
      ]),
    ).rejects.toThrow(/Revise o formulário/);
    expect(callsTo(mock, 'form_submissions', 'insert')).toHaveLength(0);
  });

  it('um arquivo obrigatório que falta bloqueia o envio', async () => {
    await expect(
      submitPublicForm(
        TOKEN,
        { full_name: 'Candidato de Teste', email: 'candidato@teste.invalid' },
        [],
      ),
    ).rejects.toThrow(/Falta anexar: Comprovante de renda/);
    expect(callsTo(mock, 'form_submissions', 'insert')).toHaveLength(0);
  });

  it('um formulário indisponível bloqueia o envio', async () => {
    mockForm({ ...ACTIVE_FORM, is_active: false });
    await expect(
      submitPublicForm(TOKEN, { full_name: 'X', email: 'x@teste.invalid' }, []),
    ).rejects.toThrow(/não está mais disponível/);
    expect(callsTo(mock, 'form_submissions', 'insert')).toHaveLength(0);
  });

  it('o serviço público NUNCA lê envios nem documentos (anon não pode lê-los)', async () => {
    await submitPublicForm(
      TOKEN,
      { full_name: 'Candidato de Teste', email: 'candidato@teste.invalid' },
      [{ fieldKey: 'proof_of_income', fileName: 'comprovante.pdf', mimeType: 'application/pdf' }],
    );
    expect(callsTo(mock, 'form_submissions', 'select')).toHaveLength(0);
    expect(callsTo(mock, 'form_documents', 'select')).toHaveLength(0);
    expect(callsTo(mock, 'form_submissions', 'update')).toHaveLength(0);
    expect(callsTo(mock, 'form_submissions', 'delete')).toHaveLength(0);
  });
});

describe('migração 016 (acesso público)', () => {
  const migrationSql = readFileSync(
    resolve(process.cwd(), 'db/migrations/016_formularios_publicos.sql'),
    'utf8',
  );

  it('ativa RLS nas 3 tabelas', () => {
    for (const table of ['public_forms', 'form_submissions', 'form_documents']) {
      expect(migrationSql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it('anon só lê formulários ativos e abertos, e só insere envios e documentos', () => {
    expect(migrationSql).toContain('GRANT SELECT ON public.public_forms TO anon;');
    expect(migrationSql).toContain('GRANT INSERT ON public.form_submissions TO anon;');
    expect(migrationSql).toContain('GRANT INSERT ON public.form_documents TO anon;');
    // Uma única política SELECT para anon (a de formulários): anon NÃO
    // lê envios nem documentos.
    const anonSelects = migrationSql.match(/FOR SELECT TO anon/g) ?? [];
    expect(anonSelects).toHaveLength(1);
    expect(migrationSql).not.toContain('GRANT SELECT ON public.form_submissions');
    expect(migrationSql).not.toContain('GRANT SELECT ON public.form_documents');
    expect(migrationSql).not.toContain('GRANT UPDATE ON public.form_submissions TO anon');
    expect(migrationSql).not.toContain('GRANT DELETE ON public.form_submissions TO anon');
  });

  it('o envio público só é permitido com status received sobre um formulário ativo', () => {
    expect(migrationSql).toContain('form_submissions_public_insert');
    expect(migrationSql).toContain("status = 'received'");
    expect(migrationSql).toContain('public_forms_public_read');
  });

  it('o estado inicial do envio é received (fluxo do prompt §6)', () => {
    expect(migrationSql).toContain("status submission_status NOT NULL DEFAULT 'received'");
    expect(migrationSql).toContain(
      "CREATE TYPE submission_status AS ENUM ('pending', 'received', 'in_review', 'incomplete_docs', 'approved', 'rejected', 'cancelled')",
    );
  });
});
