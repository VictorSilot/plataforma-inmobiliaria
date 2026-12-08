import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InquiryStatus, PortalFilters } from './types';
import {
  getCompanyPublicContact,
  getPublicListing,
  listPublicListings,
  requestPortalVisit,
  submitPortalInquiry,
  type PortalVisitResult,
  type PortalLeadResult,
} from './services/publicPortal';
import type { PortalInquiryFormValues, PortalVisitFormValues } from './services/schemas';
import {
  getListingStats,
  listListingStats,
  listListings,
  listPublishableProperties,
  publishListing,
  unpublishListing,
  updateListing,
  type PublishListingInput,
  type UpdateListingInput,
} from './services/listings';
import { listInquiries, setInquiryStatus, type InquiryFilters } from './services/inquiries';

/**
 * Hooks de datos del módulo de portal público (Etapa 13).
 *
 * Los hooks públicos (usePublicListings, usePublicListing,
 * useCompanyPublicContact) no exigen sesión: usan el cliente anónimo.
 * Los de administración exigen companyId del usuario actual.
 */

// ---------------------------------------------------------------------------
// Portal público (sin sesión)
// ---------------------------------------------------------------------------

export function usePublicListings(filters: PortalFilters) {
  return useQuery({
    queryKey: ['portal-public', 'listings', filters],
    queryFn: () => listPublicListings(filters),
  });
}

export function usePublicListing(listingId: string | undefined) {
  return useQuery({
    queryKey: ['portal-public', 'listing', listingId],
    queryFn: () => getPublicListing(listingId as string),
    enabled: Boolean(listingId),
  });
}

export function useCompanyPublicContact(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ['portal-public', 'company-contact', companyId],
    queryFn: () => getCompanyPublicContact(companyId as string),
    enabled: Boolean(companyId),
    staleTime: 60_000,
  });
}

export function useSubmitPortalInquiry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ listingId, input }: { listingId: string; input: PortalInquiryFormValues }) =>
      submitPortalInquiry(listingId, input),
    onSuccess: (_result: PortalLeadResult, { listingId }) => {
      void queryClient.invalidateQueries({ queryKey: ['portal-public', 'listing', listingId] });
    },
  });
}

export function useRequestPortalVisit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ listingId, input }: { listingId: string; input: PortalVisitFormValues }) =>
      requestPortalVisit(listingId, input),
    onSuccess: (_result: PortalVisitResult, { listingId }) => {
      void queryClient.invalidateQueries({ queryKey: ['portal-public', 'listing', listingId] });
    },
  });
}

// ---------------------------------------------------------------------------
// Administración (con sesión)
// ---------------------------------------------------------------------------

export function useListings(companyId: string | null) {
  return useQuery({
    queryKey: ['portal', 'listings', companyId],
    queryFn: () => listListings(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function usePublishableProperties(companyId: string | null) {
  return useQuery({
    queryKey: ['portal', 'publishable', companyId],
    queryFn: () => listPublishableProperties(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useListingStats(companyId: string | null, listingId: string | undefined) {
  return useQuery({
    queryKey: ['portal', 'stats', companyId, listingId],
    queryFn: () => getListingStats(companyId as string, listingId as string),
    enabled: Boolean(companyId && listingId),
  });
}

/** Estadísticas de todos los anuncios de la empresa (panel de publicación). */
export function useAllListingStats(companyId: string | null) {
  return useQuery({
    queryKey: ['portal', 'stats', companyId],
    queryFn: () => listListingStats(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function usePublishListing(companyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ propertyId, input }: { propertyId: string; input?: PublishListingInput }) =>
      publishListing(companyId as string, propertyId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['portal'] });
    },
  });
}

export function useUnpublishListing(companyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (listingId: string) => unpublishListing(companyId as string, listingId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['portal'] });
    },
  });
}

export function useUpdateListing(companyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ listingId, input }: { listingId: string; input: UpdateListingInput }) =>
      updateListing(companyId as string, listingId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['portal'] });
    },
  });
}

export function useInquiries(companyId: string | null, filters: InquiryFilters) {
  return useQuery({
    queryKey: ['portal', 'inquiries', companyId, filters],
    queryFn: () => listInquiries(companyId as string, filters),
    enabled: Boolean(companyId),
  });
}

export function useSetInquiryStatus(companyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ inquiryId, status }: { inquiryId: string; status: InquiryStatus }) =>
      setInquiryStatus(companyId as string, inquiryId, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['portal', 'inquiries'] });
    },
  });
}
