import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock, callsTo } from './mockClient';
import {
  createContactFromSubmission,
  getSubmission,
  listSubmissions,
  recordDecision,
  setSubmissionStatus,
} from '@/features/formularios/services/submissions';
import {
  extractContactCandidate,
  missingDocuments,
  type FormDocument,
  type FormSubmission,
  type PublicForm,
} from '@/features/formularios/types';

const mockCreateContact = vi.hoisted(() =>
  vi.fn(async () => ({
    id: 'contact-1',
    full_name: 'Candidato de Teste',
    roles: ['future_tenant'],
    contact_profiles: [],
  })),
);

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

vi.mock('@/features/clientes/services/contacts', () => ({
  createContact: mockCreateContact,
}));

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';
const USER_ID = '22222222-2222-2222-2222-222222222222';

const RENTAL_FORM: PublicForm = {
  id: '16161616-1616-1616-1616-161616161616',
  company_id: COMPANY_ID,
  type: 'rental_candidate',
  title: 'Formulário de candidato a aluguel (TESTE)',
  description: null,
  secure_token: 'a1616161-6161-4616-8616-161616161616',
  property_id: null,
  contact_id: null,
  expires_at: null,
  status: 'open',
  is_active: true,
  fields_schema: [
    { key: 'full_name', label: 'Nome completo', type: 'text', required: true },
    { key: 'email', label: 'E-mail', type: 'email', required: true },
    { key: 'proof_of_income', label: 'Comprovante de renda', type: 'file', required: true },
    { key: 'rg', label: 'RG', type: 'file', required: true },
  ],
  created_by: null,
  created_at: '2026-12-08T12:00:00Z',
  updated_at: '2026-12-08T12:00:00Z',
};

function makeSubmission(overrides: Partial<FormSubmission> = {}): FormSubmission {
  return {
    id: '38383838-3838-3838-3838-383838383838',
    company_id: COMPANY_ID,
    public_form_id: RENTAL_FORM.id,
    contact_id: null,
    payload: {
      full_name: 'Candidato de Teste',
      email: 'candidato@teste.invalid',
      phone: '+55 67 99999-0016',
    },
    status: 'received',
    reviewed_by: null,
    reviewed_at: null,
    decision_reason: null,
    created_at: '2026-12-08T12:00:00Z',
    updated_at: '2026-12-08T12:00:00Z',
    ...overrides,
  };
}

describe('listSubmissions', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('une cada envio ao título do seu formulário e ao nº de documentos', async () => {
    const submission = makeSubmission();
    mock.results.set('form_submissions', { default: { data: [submission], error: null } });
    mock.results.set('public_forms', {
      default: {
        data: [{ id: RENTAL_FORM.id, type: 'rental_candidate', title: RENTAL_FORM.title }],
        error: null,
      },
    });
    mock.results.set('form_documents', {
      default: { data: [{ form_submission_id: submission.id }], error: null },
    });
    const items = await listSubmissions(COMPANY_ID);
    expect(items).toHaveLength(1);
    expect(items[0].form_title).toBe(RENTAL_FORM.title);
    expect(items[0].form_type).toBe('rental_candidate');
    expect(items[0].documents_count).toBe(1);
  });

  it('filtra por estado quando solicitado', async () => {
    mock.results.set('form_submissions', { default: { data: [], error: null } });
    await listSubmissions(COMPANY_ID, { status: 'received' });
    expect(callsTo(mock, 'form_submissions', 'eq')).toContainEqual({
      table: 'form_submissions',
      method: 'eq',
      args: ['status', 'received'],
    });
  });
});

describe('getSubmission', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('retorna o envio com seu formulário e seus documentos', async () => {
    const submission = makeSubmission();
    mock.results.set('form_submissions', { single: { data: submission, error: null } });
    mock.results.set('public_forms', {
      single: { data: { ...RENTAL_FORM, fields_schema: RENTAL_FORM.fields_schema }, error: null },
    });
    mock.results.set('form_documents', { default: { data: [], error: null } });
    const detail = await getSubmission(COMPANY_ID, submission.id);
    expect(detail.submission.id).toBe(submission.id);
    expect(detail.form.title).toBe(RENTAL_FORM.title);
    expect(detail.documents).toEqual([]);
  });
});

describe('setSubmissionStatus', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('move o envio para um estado de triagem', async () => {
    const updated = makeSubmission({ status: 'in_review' });
    mock.results.set('form_submissions', { single: { data: updated, error: null } });
    const result = await setSubmissionStatus(COMPANY_ID, updated.id, 'in_review');
    expect(result.status).toBe('in_review');
    const updates = callsTo(mock, 'form_submissions', 'update');
    expect((updates[0].args[0] as Record<string, unknown>).status).toBe('in_review');
  });

  it('NUNCA aprova nem rejeita a partir da mudança de estado', async () => {
    await expect(setSubmissionStatus(COMPANY_ID, 'x', 'approved')).rejects.toThrow(
      /é uma decisão/,
    );
    await expect(setSubmissionStatus(COMPANY_ID, 'x', 'rejected')).rejects.toThrow(
      /é uma decisão/,
    );
    expect(callsTo(mock, 'form_submissions', 'update')).toHaveLength(0);
  });
});

describe('recordDecision', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('a decisão fica registrada com aprovador, data e motivo', async () => {
    const decided = makeSubmission({
      status: 'approved',
      reviewed_by: USER_ID,
      reviewed_at: '2026-12-08T15:00:00Z',
      decision_reason: 'Documentação completa e comprovante válido.',
    });
    mock.results.set('form_submissions', { single: { data: decided, error: null } });
    const result = await recordDecision(
      COMPANY_ID,
      decided.id,
      USER_ID,
      'approved',
      'Documentação completa e comprovante válido.',
    );
    expect(result.status).toBe('approved');
    expect(result.reviewed_by).toBe(USER_ID);
    expect(result.decision_reason).toBe('Documentação completa e comprovante válido.');
    const updates = callsTo(mock, 'form_submissions', 'update');
    expect(updates).toHaveLength(1);
    const row = updates[0].args[0] as Record<string, unknown>;
    expect(row.status).toBe('approved');
    expect(row.reviewed_by).toBe(USER_ID);
    expect(typeof row.reviewed_at).toBe('string');
    expect(row.decision_reason).toBe('Documentação completa e comprovante válido.');
  });

  it('sem motivo não há decisão', async () => {
    await expect(recordDecision(COMPANY_ID, 'x', USER_ID, 'approved', '  ')).rejects.toThrow(
      /motivo/,
    );
    expect(callsTo(mock, 'form_submissions', 'update')).toHaveLength(0);
  });
});

describe('createContactFromSubmission', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    mockCreateContact.mockClear();
  });

  it('um envio aprovado de candidato a aluguel pode criar o contato no CRM', async () => {
    const submission = makeSubmission({ status: 'approved' });
    const result = await createContactFromSubmission(COMPANY_ID, submission, RENTAL_FORM);
    expect(result.contactId).toBe('contact-1');
    expect(mockCreateContact).toHaveBeenCalledTimes(1);
    expect(mockCreateContact).toHaveBeenCalledWith(
      COMPANY_ID,
      expect.objectContaining({
        type: 'person',
        fullName: 'Candidato de Teste',
        email: 'candidato@teste.invalid',
        origin: 'portal',
        status: 'prospect',
        roles: ['future_tenant'],
      }),
    );
    // O envio fica vinculado ao contato criado.
    const updates = callsTo(mock, 'form_submissions', 'update');
    expect(updates).toHaveLength(1);
    expect((updates[0].args[0] as Record<string, unknown>).contact_id).toBe('contact-1');
  });

  it('um envio de comprador cria o contato com o papel buyer', async () => {
    const buyerForm: PublicForm = { ...RENTAL_FORM, type: 'buyer', title: 'Comprador' };
    const submission = makeSubmission({ status: 'approved' });
    await createContactFromSubmission(COMPANY_ID, submission, buyerForm);
    expect(mockCreateContact).toHaveBeenCalledWith(
      COMPANY_ID,
      expect.objectContaining({ roles: ['buyer'] }),
    );
  });

  it('um envio não aprovado NÃO cria contato', async () => {
    await expect(
      createContactFromSubmission(COMPANY_ID, makeSubmission({ status: 'received' }), RENTAL_FORM),
    ).rejects.toThrow(/aprovado/);
    expect(mockCreateContact).not.toHaveBeenCalled();
  });

  it('um envio que já tem contato NÃO cria outro', async () => {
    await expect(
      createContactFromSubmission(
        COMPANY_ID,
        makeSubmission({ status: 'approved', contact_id: 'contact-9' }),
        RENTAL_FORM,
      ),
    ).rejects.toThrow(/já tem um contato/);
    expect(mockCreateContact).not.toHaveBeenCalled();
  });

  it('um formulário de proprietário/captação cria o contato com o papel owner (§30)', async () => {
    const ownerForm: PublicForm = { ...RENTAL_FORM, type: 'owner' };
    await createContactFromSubmission(
      COMPANY_ID,
      makeSubmission({ status: 'approved' }),
      ownerForm,
    );
    expect(mockCreateContact).toHaveBeenCalledWith(
      COMPANY_ID,
      expect.objectContaining({ roles: ['owner'] }),
    );
  });
});

describe('missingDocuments e extractContactCandidate', () => {
  it('aponta os campos file obrigatórios sem documento anexado', () => {
    const documents: FormDocument[] = [
      {
        id: 'd1',
        company_id: COMPANY_ID,
        form_submission_id: 's1',
        document_type: 'proof_of_income',
        file_name: 'comprovante.pdf',
        storage_path: 'x/comprovante.pdf',
        mime_type: 'application/pdf',
        created_at: '2026-12-08T12:00:00Z',
        updated_at: '2026-12-08T12:00:00Z',
      },
    ];
    const missing = missingDocuments(RENTAL_FORM, documents);
    expect(missing.map((f) => f.key)).toEqual(['rg']);
  });

  it('extrai nome, e-mail e telefone do payload', () => {
    expect(
      extractContactCandidate({ full_name: 'Ana', email: 'ana@teste.invalid', phone: '123' }),
    ).toEqual({ fullName: 'Ana', email: 'ana@teste.invalid', phone: '123' });
    expect(extractContactCandidate({ email: 'sem-nome@teste.invalid' })).toBeNull();
  });
});
