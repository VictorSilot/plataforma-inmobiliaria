import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock, callsTo } from './mockClient';
import { listInquiries, setInquiryStatus } from '@/features/portal/services/inquiries';
import {
  portalInquirySchema,
  portalVisitSchema,
} from '@/features/portal/services/schemas';

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';

describe('listInquiries', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('junta cada consulta ao título de seu anúncio', async () => {
    mock.results.set('listing_inquiries', {
      default: {
        data: [
          {
            id: 'inquiry-1',
            company_id: COMPANY_ID,
            listing_id: 'listing-1',
            contact_id: 'contact-1',
            visitor_name: 'Interessada de Teste',
            visitor_email: 'interessada@teste.invalid',
            visitor_phone: null,
            message: 'Tenho interesse.',
            status: 'new',
            created_at: '2026-12-08T12:00:00Z',
            updated_at: '2026-12-08T12:00:00Z',
          },
        ],
        error: null,
      },
    });
    mock.results.set('listings', {
      default: {
        data: [{ id: 'listing-1', public_title: 'Apartamento de teste', status: 'published' }],
        error: null,
      },
    });
    const result = await listInquiries(COMPANY_ID);
    expect(result).toHaveLength(1);
    expect(result[0].listing_title).toBe('Apartamento de teste');
    expect(result[0].listing_status).toBe('published');
  });

  it('filtra por status quando solicitado', async () => {
    mock.results.set('listing_inquiries', { default: { data: [], error: null } });
    await listInquiries(COMPANY_ID, { status: 'new' });
    expect(callsTo(mock, 'listing_inquiries', 'eq')).toContainEqual({
      table: 'listing_inquiries',
      method: 'eq',
      args: ['status', 'new'],
    });
  });
});

describe('setInquiryStatus', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('altera o status da consulta', async () => {
    mock.results.set('listing_inquiries', {
      single: {
        data: {
          id: 'inquiry-1',
          company_id: COMPANY_ID,
          listing_id: 'listing-1',
          contact_id: 'contact-1',
          visitor_name: 'Interessada de Teste',
          visitor_email: null,
          visitor_phone: null,
          message: null,
          status: 'contacted',
          created_at: '2026-12-08T12:00:00Z',
          updated_at: '2026-12-08T12:00:00Z',
        },
        error: null,
      },
    });
    const result = await setInquiryStatus(COMPANY_ID, 'inquiry-1', 'contacted');
    expect(result.status).toBe('contacted');
    const updates = callsTo(mock, 'listing_inquiries', 'update');
    expect((updates[0].args[0] as Record<string, unknown>).status).toBe('contacted');
  });
});

describe('portalInquirySchema', () => {
  it('aceita nome + e-mail, ou nome + telefone', () => {
    expect(
      portalInquirySchema.safeParse({
        visitorName: 'Interessada',
        visitorEmail: 'a@b.invalid',
        visitorPhone: '',
      }).success,
    ).toBe(true);
    expect(
      portalInquirySchema.safeParse({
        visitorName: 'Interessada',
        visitorEmail: '',
        visitorPhone: '+55 67 99999-0000',
      }).success,
    ).toBe(true);
  });

  it('exige nome e pelo menos um meio de contato', () => {
    expect(
      portalInquirySchema.safeParse({ visitorName: '', visitorEmail: '', visitorPhone: '' })
        .success,
    ).toBe(false);
    expect(
      portalInquirySchema.safeParse({
        visitorName: 'Interessada',
        visitorEmail: '',
        visitorPhone: '',
      }).success,
    ).toBe(false);
  });

  it('rejeita um e-mail inválido', () => {
    expect(
      portalInquirySchema.safeParse({
        visitorName: 'Interessada',
        visitorEmail: 'nao-e-um-email',
        visitorPhone: '',
      }).success,
    ).toBe(false);
  });
});

describe('portalVisitSchema', () => {
  it('aceita uma visita futura', () => {
    expect(
      portalVisitSchema.safeParse({
        visitorName: 'Interessada',
        visitorEmail: 'a@b.invalid',
        visitorPhone: '',
        date: '2999-01-01',
        time: '10:00',
      }).success,
    ).toBe(true);
  });

  it('rejeita uma visita no passado', () => {
    expect(
      portalVisitSchema.safeParse({
        visitorName: 'Interessada',
        visitorEmail: 'a@b.invalid',
        visitorPhone: '',
        date: '2000-01-01',
        time: '10:00',
      }).success,
    ).toBe(false);
  });
});
