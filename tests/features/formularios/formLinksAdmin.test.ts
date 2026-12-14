import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Enlaces únicos por cliente (contrato DB final): criação e
 * revogação só por RPC, token novo a cada geração, expiração
 * 7–90 dias, estados em português e categorias/exportação do admin.
 */

const rpc = vi.fn();
const from = vi.fn();
vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({ rpc, from }),
}));

import {
  clampExpiresDays,
  createFormLink,
  formLinkMailtoUrl,
  formLinkPath,
  formLinkWhatsAppUrl,
  revokeFormLink,
  toFormLink,
} from '@/features/formularios/services/formLinks';
import {
  categoryOfForm,
  flattenPayload,
  formMatchesCategory,
  publicLinkPath,
  submissionsToCsv,
  submissionsToJson,
  systemSlugOf,
} from '@/features/formularios/services/adminForms';
import type { PublicForm, SubmissionListItem } from '@/features/formularios/types';

describe('create_form_link (RPC)', () => {
  beforeEach(() => rpc.mockReset());

  it('gera token novo a cada chamada e devolve a URL pública', async () => {
    let counter = 0;
    rpc.mockImplementation(async () => {
      counter += 1;
      return {
        data: {
          form_link_id: `link-${counter}`,
          token: `${counter}`.repeat(64),
          slug: 'captacao-imoveis',
          status: 'pendente',
          expires_at: '2026-12-21T00:00:00Z',
          contact_id: 'contact-1',
        },
        error: null,
      };
    });
    const first = await createFormLink('company-1', 'user-1', {
      slug: 'captacao-imoveis',
      contactId: 'contact-1',
      recipientName: 'Cliente Teste',
      recipientWhatsapp: '67 99999-0000',
    });
    const second = await createFormLink('company-1', 'user-1', {
      slug: 'captacao-imoveis',
      contactId: 'contact-1',
      recipientName: 'Cliente Teste',
    });
    expect(first.token).not.toBe(second.token);
    expect(first.path).toBe(`/formularios/link/${first.token}`);
    expect(first.link.status).toBe('pending');
    expect(rpc).toHaveBeenCalledWith('create_form_link', {
      p_slug: 'captacao-imoveis',
      p_contact_id: 'contact-1',
      p_recipient_name: 'Cliente Teste',
      p_recipient_email: null,
      p_recipient_whatsapp: '67 99999-0000',
      p_expires_days: 7,
    });
  });

  it('expiração: padrão 7, mínimo 1, máximo 90', () => {
    expect(clampExpiresDays(undefined)).toBe(7);
    expect(clampExpiresDays(0)).toBe(7);
    expect(clampExpiresDays(30)).toBe(30);
    expect(clampExpiresDays(365)).toBe(90);
  });

  it('revogar usa revoke_form_link com o id do enlace', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await revokeFormLink('company-1', 'link-9');
    expect(rpc).toHaveBeenCalledWith('revoke_form_link', { p_form_link_id: 'link-9' });
  });

  it('compartilhar: WhatsApp direto com DDI e mailto com assunto', () => {
    const url = `https://exemplo.invalid${formLinkPath('abc')}`;
    expect(formLinkWhatsAppUrl('Captação', url, 'Ana', '67 99999-0000')).toContain(
      'https://wa.me/5567999990000?text=',
    );
    expect(formLinkWhatsAppUrl('Captação', url)).toContain('https://wa.me/?text=');
    expect(formLinkMailtoUrl('Captação', url, 'Ana', 'ana@teste.invalid')).toContain(
      'mailto:ana@teste.invalid?subject=',
    );
  });
});

describe('toFormLink (linha da DB, status em português)', () => {
  it('normaliza pendente/completado/expirado/revogado e datas', () => {
    const base = {
      id: 'link-1',
      form_slug: 'pre-analise-financiamento',
      contact_id: 'contact-1',
      recipient_name: 'Cliente',
      recipient_email: null,
      recipient_whatsapp: '67999990000',
      created_at: '2026-12-14T12:00:00Z',
      completed_at: null,
      expires_at: '2999-01-01T00:00:00Z',
    };
    expect(toFormLink({ ...base, status: 'pendente' }).status).toBe('pending');
    expect(toFormLink({ ...base, status: 'completado' }).status).toBe('completed');
    expect(toFormLink({ ...base, status: 'revogado' }).status).toBe('revoked');
    expect(
      toFormLink({ ...base, status: 'pendente', expires_at: '2020-01-01T00:00:00Z' }).status,
    ).toBe('expired');
    expect(toFormLink({ ...base, status: 'expirado' }).form_slug).toBe(
      'pre-analise-financiamento',
    );
  });
});

function makeForm(partial: Partial<PublicForm>): PublicForm {
  return {
    id: 'form-1',
    company_id: 'company-1',
    type: 'buyer',
    title: 'Formulário',
    description: null,
    secure_token: 'token-1',
    property_id: null,
    contact_id: null,
    expires_at: null,
    status: 'open',
    is_active: true,
    fields_schema: [],
    created_by: null,
    created_at: '2026-12-14T12:00:00Z',
    updated_at: '2026-12-14T12:00:00Z',
    ...partial,
  };
}

describe('categorias do admin (§30)', () => {
  it('mapeia tipos e slugs para as categorias', () => {
    expect(categoryOfForm(makeForm({ type: 'capture', title: 'Captação de imóveis' }))).toBe(
      'captacao',
    );
    expect(categoryOfForm(makeForm({ slug: 'pre-analise-financiamento' }))).toBe('pre-analise');
    expect(categoryOfForm(makeForm({ type: 'buyer' }))).toBe('compra');
    expect(categoryOfForm(makeForm({ type: 'rental_candidate' }))).toBe('locacao');
    expect(categoryOfForm(makeForm({ type: 'valuation_request' }))).toBe('avaliacao');
  });

  it('personalizados são os sem slug fixo; arquivados, inativos/expirados', () => {
    const custom = makeForm({ type: 'buyer' });
    expect(systemSlugOf(custom)).toBeNull();
    expect(formMatchesCategory(custom, 'personalizados')).toBe(true);
    expect(formMatchesCategory(makeForm({ is_active: false }), 'arquivados')).toBe(true);
    expect(formMatchesCategory(makeForm({ status: 'expired' }), 'arquivados')).toBe(true);
    expect(formMatchesCategory(custom, 'regularizacao')).toBe(false);
    expect(formMatchesCategory(custom, 'todos')).toBe(true);
  });

  it('enlace público: slug para os fixos, token para personalizados', () => {
    expect(publicLinkPath(makeForm({ slug: 'captacao-imoveis' }))).toBe(
      '/formularios/captacao-imoveis',
    );
    expect(publicLinkPath(makeForm({}))).toBe('/formularios/token-1');
  });
});

describe('exportação de respostas (CSV/JSON)', () => {
  const items: SubmissionListItem[] = [
    {
      submission: {
        id: 'sub-1',
        company_id: 'company-1',
        public_form_id: 'form-1',
        contact_id: null,
        payload: {
          proprietario: { nome: 'Ana "Teste"', email: 'ana@teste.invalid' },
          comercial: { valor_pretendido: 450000, aceita_fgts: true },
          anexos: [{ nome: 'frente.jpg' }],
        },
        status: 'received',
        reviewed_by: null,
        reviewed_at: null,
        decision_reason: null,
        created_at: '2026-12-14T12:00:00Z',
        updated_at: '2026-12-14T12:00:00Z',
      },
      form_title: 'Captação de imóveis',
      form_type: 'capture',
      documents_count: 0,
    },
  ];

  it('achata payload aninhado com chaves de ponto', () => {
    const flat = flattenPayload(items[0].submission.payload);
    expect(flat['proprietario.nome']).toBe('Ana "Teste"');
    expect(flat['comercial.valor_pretendido']).toBe('450000');
    expect(flat['comercial.aceita_fgts']).toBe('sim');
  });

  it('CSV escapa aspas e traz colunas de controle', () => {
    const csv = submissionsToCsv(items);
    expect(csv).toContain('"recebido_em"');
    expect(csv).toContain('"proprietario.nome"');
    expect(csv).toContain('"Ana ""Teste"""');
  });

  it('JSON preserva as respostas aninhadas', () => {
    const parsed = JSON.parse(submissionsToJson(items)) as Array<Record<string, unknown>>;
    expect(parsed[0].formulario).toBe('Captação de imóveis');
    expect(
      (parsed[0].respostas as Record<string, Record<string, unknown>>).comercial
        .valor_pretendido,
    ).toBe(450000);
  });
});
