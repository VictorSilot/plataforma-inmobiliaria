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

  it('une cada consulta con el título de su anuncio', async () => {
    mock.results.set('listing_inquiries', {
      default: {
        data: [
          {
            id: 'inquiry-1',
            company_id: COMPANY_ID,
            listing_id: 'listing-1',
            contact_id: 'contact-1',
            visitor_name: 'Interesada de Prueba',
            visitor_email: 'interesada@prueba.invalid',
            visitor_phone: null,
            message: 'Me interesa.',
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
        data: [{ id: 'listing-1', public_title: 'Apartamento de prueba', status: 'published' }],
        error: null,
      },
    });
    const result = await listInquiries(COMPANY_ID);
    expect(result).toHaveLength(1);
    expect(result[0].listing_title).toBe('Apartamento de prueba');
    expect(result[0].listing_status).toBe('published');
  });

  it('filtra por estado cuando se pide', async () => {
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

  it('cambia el estado de la consulta', async () => {
    mock.results.set('listing_inquiries', {
      single: {
        data: {
          id: 'inquiry-1',
          company_id: COMPANY_ID,
          listing_id: 'listing-1',
          contact_id: 'contact-1',
          visitor_name: 'Interesada de Prueba',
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
  it('acepta nombre + correo, o nombre + teléfono', () => {
    expect(
      portalInquirySchema.safeParse({
        visitorName: 'Interesada',
        visitorEmail: 'a@b.invalid',
        visitorPhone: '',
      }).success,
    ).toBe(true);
    expect(
      portalInquirySchema.safeParse({
        visitorName: 'Interesada',
        visitorEmail: '',
        visitorPhone: '+55 67 99999-0000',
      }).success,
    ).toBe(true);
  });

  it('exige nombre y al menos un medio de contacto', () => {
    expect(
      portalInquirySchema.safeParse({ visitorName: '', visitorEmail: '', visitorPhone: '' })
        .success,
    ).toBe(false);
    expect(
      portalInquirySchema.safeParse({
        visitorName: 'Interesada',
        visitorEmail: '',
        visitorPhone: '',
      }).success,
    ).toBe(false);
  });

  it('rechaza un correo inválido', () => {
    expect(
      portalInquirySchema.safeParse({
        visitorName: 'Interesada',
        visitorEmail: 'no-es-un-correo',
        visitorPhone: '',
      }).success,
    ).toBe(false);
  });
});

describe('portalVisitSchema', () => {
  it('acepta una visita futura', () => {
    expect(
      portalVisitSchema.safeParse({
        visitorName: 'Interesada',
        visitorEmail: 'a@b.invalid',
        visitorPhone: '',
        date: '2999-01-01',
        time: '10:00',
      }).success,
    ).toBe(true);
  });

  it('rechaza una visita en el pasado', () => {
    expect(
      portalVisitSchema.safeParse({
        visitorName: 'Interesada',
        visitorEmail: 'a@b.invalid',
        visitorPhone: '',
        date: '2000-01-01',
        time: '10:00',
      }).success,
    ).toBe(false);
  });
});
