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
  title: 'Formulario de candidato a alquiler (PRUEBA)',
  description: null,
  secure_token: TOKEN,
  property_id: null,
  contact_id: null,
  expires_at: null,
  status: 'open',
  is_active: true,
  fields_schema: [
    { key: 'full_name', label: 'Nombre completo', type: 'text', required: true },
    { key: 'email', label: 'Correo electrónico', type: 'email', required: true },
    { key: 'phone', label: 'Teléfono', type: 'phone', required: false },
    { key: 'proof_of_income', label: 'Comprobante de ingresos', type: 'file', required: true },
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

  it('devuelve el formulario activo y abierto', async () => {
    mockForm(ACTIVE_FORM);
    const form = await getPublicFormByToken(TOKEN);
    expect(form?.id).toBe(ACTIVE_FORM.id);
    expect(callsTo(mock, 'public_forms', 'eq')).toContainEqual({
      table: 'public_forms',
      method: 'eq',
      args: ['secure_token', TOKEN],
    });
  });

  it('un formulario inactivo NO es accesible en público', async () => {
    mockForm({ ...ACTIVE_FORM, is_active: false });
    const form = await getPublicFormByToken(TOKEN);
    expect(form).toBeNull();
  });

  it('un formulario caducado NO es accesible en público', async () => {
    mockForm({ ...ACTIVE_FORM, expires_at: '2026-01-01T00:00:00Z' });
    const form = await getPublicFormByToken(TOKEN);
    expect(form).toBeNull();
  });

  it('un formulario en otro estado NO es accesible en público', async () => {
    mockForm({ ...ACTIVE_FORM, status: 'expired' });
    const form = await getPublicFormByToken(TOKEN);
    expect(form).toBeNull();
  });

  it('un token inexistente NO es accesible en público', async () => {
    mockForm(null);
    const form = await getPublicFormByToken('token-que-no-existe');
    expect(form).toBeNull();
  });
});

describe('submitPublicForm', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    mockForm(ACTIVE_FORM);
  });

  it('crea un envío con status received y registra los documentos', async () => {
    const result = await submitPublicForm(
      TOKEN,
      { full_name: 'Candidato de Prueba', email: 'candidato@prueba.invalid', phone: '' },
      [{ fieldKey: 'proof_of_income', fileName: 'comprobante.pdf', mimeType: 'application/pdf' }],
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
      full_name: 'Candidato de Prueba',
      email: 'candidato@prueba.invalid',
      phone: null,
    });

    const documentInserts = callsTo(mock, 'form_documents', 'insert');
    expect(documentInserts).toHaveLength(1);
    const documentRow = documentInserts[0].args[0] as Record<string, unknown>;
    expect(documentRow.form_submission_id).toBe(result.submissionId);
    expect(documentRow.document_type).toBe('proof_of_income');
    expect(documentRow.file_name).toBe('comprobante.pdf');
    expect(documentRow.storage_path).toBe(
      `${COMPANY_ID}/formularios/${result.submissionId}/comprobante.pdf`,
    );
  });

  it('la validación de campos obligatorios bloquea el envío', async () => {
    await expect(
      submitPublicForm(TOKEN, { full_name: '', email: '' }, [
        { fieldKey: 'proof_of_income', fileName: 'comprobante.pdf', mimeType: 'application/pdf' },
      ]),
    ).rejects.toThrow(/Revisa el formulario/);
    expect(callsTo(mock, 'form_submissions', 'insert')).toHaveLength(0);
  });

  it('un archivo obligatorio que falta bloquea el envío', async () => {
    await expect(
      submitPublicForm(
        TOKEN,
        { full_name: 'Candidato de Prueba', email: 'candidato@prueba.invalid' },
        [],
      ),
    ).rejects.toThrow(/Falta adjuntar: Comprobante de ingresos/);
    expect(callsTo(mock, 'form_submissions', 'insert')).toHaveLength(0);
  });

  it('un formulario no disponible bloquea el envío', async () => {
    mockForm({ ...ACTIVE_FORM, is_active: false });
    await expect(
      submitPublicForm(TOKEN, { full_name: 'X', email: 'x@prueba.invalid' }, []),
    ).rejects.toThrow(/ya no está disponible/);
    expect(callsTo(mock, 'form_submissions', 'insert')).toHaveLength(0);
  });

  it('el servicio público NUNCA lee envíos ni documentos (anon no puede leerlos)', async () => {
    await submitPublicForm(
      TOKEN,
      { full_name: 'Candidato de Prueba', email: 'candidato@prueba.invalid' },
      [{ fieldKey: 'proof_of_income', fileName: 'comprobante.pdf', mimeType: 'application/pdf' }],
    );
    expect(callsTo(mock, 'form_submissions', 'select')).toHaveLength(0);
    expect(callsTo(mock, 'form_documents', 'select')).toHaveLength(0);
    expect(callsTo(mock, 'form_submissions', 'update')).toHaveLength(0);
    expect(callsTo(mock, 'form_submissions', 'delete')).toHaveLength(0);
  });
});

describe('migración 016 (acceso público)', () => {
  const migrationSql = readFileSync(
    resolve(process.cwd(), 'db/migrations/016_formularios_publicos.sql'),
    'utf8',
  );

  it('activa RLS en las 3 tablas', () => {
    for (const table of ['public_forms', 'form_submissions', 'form_documents']) {
      expect(migrationSql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it('anon solo lee formularios activos y abiertos, y solo inserta envíos y documentos', () => {
    expect(migrationSql).toContain('GRANT SELECT ON public.public_forms TO anon;');
    expect(migrationSql).toContain('GRANT INSERT ON public.form_submissions TO anon;');
    expect(migrationSql).toContain('GRANT INSERT ON public.form_documents TO anon;');
    // Una única política SELECT para anon (la de formularios): anon NO
    // lee envíos ni documentos.
    const anonSelects = migrationSql.match(/FOR SELECT TO anon/g) ?? [];
    expect(anonSelects).toHaveLength(1);
    expect(migrationSql).not.toContain('GRANT SELECT ON public.form_submissions');
    expect(migrationSql).not.toContain('GRANT SELECT ON public.form_documents');
    expect(migrationSql).not.toContain('GRANT UPDATE ON public.form_submissions TO anon');
    expect(migrationSql).not.toContain('GRANT DELETE ON public.form_submissions TO anon');
  });

  it('el envío público solo se permite con status received sobre un formulario activo', () => {
    expect(migrationSql).toContain('form_submissions_public_insert');
    expect(migrationSql).toContain("status = 'received'");
    expect(migrationSql).toContain('public_forms_public_read');
  });

  it('el estado inicial del envío es received (flujo del prompt §6)', () => {
    expect(migrationSql).toContain("status submission_status NOT NULL DEFAULT 'received'");
    expect(migrationSql).toContain(
      "CREATE TYPE submission_status AS ENUM ('pending', 'received', 'in_review', 'incomplete_docs', 'approved', 'rejected', 'cancelled')",
    );
  });
});
