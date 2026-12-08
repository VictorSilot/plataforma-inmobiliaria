import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { InquiryStatus, ListingInquiry } from '../types';

/**
 * Servicio de leads del portal (Etapa 13): consultas recibidas desde
 * el portal público. Solo lo usa el equipo con sesión (políticas
 * `*_tenant_isolation` de la migración 013).
 *
 * El lead ya existe en el CRM: cada consulta tiene su contacto
 * (origin = 'portal') y su interacción en el historial (ver
 * services/publicPortal.ts). Aquí solo se gestiona el estado de la
 * consulta (nueva → contactado → cualificado/convertido/descartado).
 * Cambiar el estado no crea ni borra nada en el CRM.
 */

export interface ListingInquiryWithListing extends ListingInquiry {
  listing_title: string | null;
  listing_status: string | null;
}

export interface InquiryFilters {
  status?: InquiryStatus | '';
}

/** Consultas del portal de la empresa, más recientes primero. */
export async function listInquiries(
  companyId: string,
  filters: InquiryFilters = {},
): Promise<ListingInquiryWithListing[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('listing_inquiries')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (filters.status) query = query.eq('status', filters.status);
  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  const inquiries = (data ?? []) as ListingInquiry[];

  const listingIds = [...new Set(inquiries.map((i) => i.listing_id))];
  const listingTitles = new Map<string, { title: string | null; status: string | null }>();
  if (listingIds.length > 0) {
    const { data: listingRows, error: listingsError } = await supabase
      .from('listings')
      .select('id, public_title, status')
      .eq('company_id', companyId)
      .in('id', listingIds);
    if (listingsError) throw new Error(errorMessage(listingsError));
    for (const row of (listingRows ?? []) as Array<{
      id: string;
      public_title: string | null;
      status: string;
    }>) {
      listingTitles.set(row.id, { title: row.public_title, status: row.status });
    }
  }

  return inquiries.map((inquiry) => {
    const listing = listingTitles.get(inquiry.listing_id);
    return {
      ...inquiry,
      listing_title: listing?.title ?? null,
      listing_status: listing?.status ?? null,
    };
  });
}

/** Cambia el estado de una consulta (nueva, contactado, cualificado, descartado, convertido). */
export async function setInquiryStatus(
  companyId: string,
  inquiryId: string,
  status: InquiryStatus,
): Promise<ListingInquiry> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('listing_inquiries')
    .update({ status })
    .eq('company_id', companyId)
    .eq('id', inquiryId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as ListingInquiry;
}
