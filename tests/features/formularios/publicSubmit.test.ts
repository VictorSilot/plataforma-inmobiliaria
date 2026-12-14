import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Contrato DB final (019): RPCs get_public_form, get_public_form_link
 * e submit_public_form com p_token; CPF com dígitos verificadores;
 * anexos só metadados; rascunho local sem CPF/RG.
 */

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({ rpc }),
}));

import {
  attachmentError,
  clearDraft,
  draftScopeForLink,
  effectiveFormLinkStatus,
  getPublicFormLink,
  getPublicSlugForm,
  isValidCpf,
  loadDraft,
  normalizeFormLinkStatus,
  parseMoneyBR,
  saveDraft,
  submitErrorMessage,
  submitPublicSlugForm,
} from '@/features/formularios/services/publicSubmit';

describe('isValidCpf', () => {
  it('aceita CPF válido formatado e sem formatação', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('52998224725')).toBe(true);
  });

  it('rejeita dígito verificador errado', () => {
    expect(isValidCpf('529.982.247-24')).toBe(false);
    expect(isValidCpf('529.982.247-15')).toBe(false);
  });

  it('rejeita sequências repetidas e tamanhos errados', () => {
    expect(isValidCpf('111.111.111-11')).toBe(false);
    expect(isValidCpf('00000000000')).toBe(false);
    expect(isValidCpf('12345')).toBe(false);
    expect(isValidCpf('')).toBe(false);
  });
});

describe('parseMoneyBR', () => {
  it('converte formatos pt-BR e simples', () => {
    expect(parseMoneyBR('R$ 320.000,00')).toBe(320000);
    expect(parseMoneyBR('1.234,56')).toBe(1234.56);
    expect(parseMoneyBR('6500')).toBe(6500);
    expect(parseMoneyBR('6500.50')).toBe(6500.5);
    expect(parseMoneyBR('')).toBeNull();
    expect(parseMoneyBR('abc')).toBeNull();
  });
});

describe('attachmentError', () => {
  it('aceita imagem/PDF até 10 MB e rejeita o resto', () => {
    expect(attachmentError({ name: 'foto.jpg', size: 1024, type: 'image/jpeg' })).toBeNull();
    expect(attachmentError({ name: 'doc.pdf', size: 1024, type: 'application/pdf' })).toBeNull();
    expect(attachmentError({ name: 'x.exe', size: 1024, type: 'application/octet-stream' })).toContain(
      'tipo não aceito',
    );
    expect(
      attachmentError({ name: 'grande.jpg', size: 11 * 1024 * 1024, type: 'image/jpeg' }),
    ).toContain('10 MB');
  });
});

describe('estados do enlace único', () => {
  it('normaliza estados em português e inglês', () => {
    expect(normalizeFormLinkStatus('pendente')).toBe('pending');
    expect(normalizeFormLinkStatus('completado')).toBe('completed');
    expect(normalizeFormLinkStatus('expirado')).toBe('expired');
    expect(normalizeFormLinkStatus('revogado')).toBe('revoked');
    expect(normalizeFormLinkStatus('pending')).toBe('pending');
  });

  it('pendente vencido conta como expirado', () => {
    const now = new Date('2026-12-20T12:00:00Z');
    expect(effectiveFormLinkStatus('pending', '2026-12-19T12:00:00Z', now)).toBe('expired');
    expect(effectiveFormLinkStatus('pending', '2026-12-21T12:00:00Z', now)).toBe('pending');
    expect(effectiveFormLinkStatus('completed', '2026-12-19T12:00:00Z', now)).toBe('completed');
    expect(effectiveFormLinkStatus('pending', null, now)).toBe('pending');
  });
});

describe('RPCs do contrato', () => {
  beforeEach(() => rpc.mockReset());

  it('get_public_form devolve null quando o genérico está desativado', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(getPublicSlugForm('captacao-imoveis')).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledWith('get_public_form', { p_slug: 'captacao-imoveis' });
  });

  it('get_public_form_link traz recipient_name e is_active', async () => {
    rpc.mockResolvedValue({
      data: {
        slug: 'pre-analise-financiamento',
        name: 'Pré-análise de financiamento',
        description: null,
        status: 'pendente',
        expires_at: '2999-01-01T00:00:00Z',
        is_active: true,
        recipient_name: 'Cliente Teste',
      },
      error: null,
    });
    const info = await getPublicFormLink('token-abc');
    expect(rpc).toHaveBeenCalledWith('get_public_form_link', { p_token: 'token-abc' });
    expect(info?.status).toBe('pending');
    expect(info?.recipient_name).toBe('Cliente Teste');
    expect(info?.is_active).toBe(true);
  });

  it('submit_public_form envia p_token e devolve os ids vinculados', async () => {
    rpc.mockResolvedValue({
      data: {
        ok: true,
        submission_id: 'sub-1',
        contact_id: 'contact-1',
        financing_preanalysis_id: 'fin-1',
      },
      error: null,
    });
    const result = await submitPublicSlugForm(
      'pre-analise-financiamento',
      { consent: { accepted: true, version: 'v1', accepted_at: '2026-12-14T00:00:00Z' } },
      '',
      'token-abc',
    );
    expect(rpc).toHaveBeenCalledWith('submit_public_form', {
      p_slug: 'pre-analise-financiamento',
      p_payload: expect.objectContaining({ consent: expect.anything() }),
      p_honeypot: '',
      p_token: 'token-abc',
    });
    expect(result.submissionId).toBe('sub-1');
    expect(result.contactId).toBe('contact-1');
    expect(result.financingPreanalysisId).toBe('fin-1');
  });

  it('submit genérico envia p_token null', async () => {
    rpc.mockResolvedValue({ data: { ok: true, submission_id: 'sub-2' }, error: null });
    await submitPublicSlugForm('captacao-imoveis', {}, '');
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_token: null, p_honeypot: '' });
  });

  it('erros da DB viram mensagens pt-BR claras', async () => {
    for (const code of [
      'invalid_link',
      'link_completed',
      'link_revoked',
      'link_expired',
      'link_required',
      'form_inactive',
      'invalid_consent',
      'invalid_cpf',
      'rate_limited',
    ]) {
      rpc.mockResolvedValue({ data: { ok: false, error: code }, error: null });
      await expect(submitPublicSlugForm('captacao-imoveis', {}, '', 't')).rejects.toThrow(
        submitErrorMessage(code),
      );
      expect(submitErrorMessage(code)).not.toBe(code);
    }
  });
});

describe('rascunho local', () => {
  it('guarda progresso sem CPF/RG e apaga após o envio', () => {
    const scope = 'captacao-imoveis';
    saveDraft(scope, { nome: 'Teste', cpf: '52998224725', rg: '123' }, 3, ['cpf', 'rg']);
    const draft = loadDraft<Record<string, string>>(scope);
    expect(draft?.step).toBe(3);
    expect(draft?.values.nome).toBe('Teste');
    expect(draft?.values.cpf).toBeUndefined();
    expect(draft?.values.rg).toBeUndefined();
    clearDraft(scope);
    expect(loadDraft(scope)).toBeNull();
  });

  it('cada enlace tem seu âmbito de rascunho, sem guardar o token', () => {
    const a = draftScopeForLink('captacao-imoveis', 'token-aaa');
    const b = draftScopeForLink('captacao-imoveis', 'token-bbb');
    expect(a).not.toBe(b);
    expect(a).not.toContain('token-aaa');
  });
});
