import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SubmissionStatus } from './types';
import {
  getPublicFormByToken,
  submitPublicForm,
  type PublicFormFileInput,
} from './services/publicForms';
import {
  createPublicForm,
  getPublicForm,
  listPublicForms,
  setFormActive,
  updatePublicForm,
  type FormFilters,
} from './services/forms';
import {
  createContactFromSubmission,
  getSubmission,
  listSubmissions,
  listSubmissionsForContact,
  recordDecision,
  setSubmissionStatus,
  type SubmissionDecision,
  type SubmissionFilters,
} from './services/submissions';
import type { FormSubmission, PublicForm } from './types';
import type { PublicFormFormValues } from './services/schemas';
import {
  getPublicFormLink,
  getPublicSlugForm,
  submitPublicSlugForm,
  type PublicFormSlug,
} from './services/publicSubmit';
import {
  createFormLink,
  listFormLinks,
  revokeFormLink,
  type CreateFormLinkInput,
} from './services/formLinks';

/**
 * Hooks de dados do módulo de formulários públicos (Etapa 16).
 *
 * Os hooks públicos (usePublicForm, useSubmitPublicForm) não exigem
 * sessão: usam o cliente anônimo. Os de administração exigem o
 * companyId do usuário atual.
 */

// ---------------------------------------------------------------------------
// Formulário público (sem sessão)
// ---------------------------------------------------------------------------

export function usePublicForm(token: string | undefined) {
  return useQuery({
    queryKey: ['formularios-public', 'form', token],
    queryFn: () => getPublicFormByToken(token as string),
    enabled: Boolean(token),
  });
}

export function useSubmitPublicForm() {
  return useMutation({
    mutationFn: ({
      token,
      values,
      files,
    }: {
      token: string;
      values: Record<string, string>;
      files: PublicFormFileInput[];
    }) => submitPublicForm(token, values, files),
  });
}

// ---------------------------------------------------------------------------
// Administração de formulários (com sessão)
// ---------------------------------------------------------------------------

export function usePublicForms(companyId: string | null, filters: FormFilters = {}) {
  return useQuery({
    queryKey: ['formularios', 'forms', companyId, filters],
    queryFn: () => listPublicForms(companyId as string, filters),
    enabled: Boolean(companyId),
  });
}

export function useAdminPublicForm(companyId: string | null, formId: string | undefined) {
  return useQuery({
    queryKey: ['formularios', 'form', companyId, formId],
    queryFn: () => getPublicForm(companyId as string, formId as string),
    enabled: Boolean(companyId && formId),
  });
}

export function useCreatePublicForm(companyId: string | null, userId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PublicFormFormValues) =>
      createPublicForm(companyId as string, userId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['formularios', 'forms'] });
    },
  });
}

export function useUpdatePublicForm(companyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ formId, input }: { formId: string; input: PublicFormFormValues }) =>
      updatePublicForm(companyId as string, formId, input),
    onSuccess: (_data, { formId }) => {
      void queryClient.invalidateQueries({ queryKey: ['formularios', 'forms'] });
      void queryClient.invalidateQueries({ queryKey: ['formularios', 'form', companyId, formId] });
    },
  });
}

export function useSetFormActive(companyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ formId, isActive }: { formId: string; isActive: boolean }) =>
      setFormActive(companyId as string, formId, isActive),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['formularios', 'forms'] });
    },
  });
}

// ---------------------------------------------------------------------------
// Administração de envios (com sessão)
// ---------------------------------------------------------------------------

export function useSubmissions(companyId: string | null, filters: SubmissionFilters = {}) {
  return useQuery({
    queryKey: ['formularios', 'submissions', companyId, filters],
    queryFn: () => listSubmissions(companyId as string, filters),
    enabled: Boolean(companyId),
  });
}

export function useSubmission(companyId: string | null, submissionId: string | undefined) {
  return useQuery({
    queryKey: ['formularios', 'submission', companyId, submissionId],
    queryFn: () => getSubmission(companyId as string, submissionId as string),
    enabled: Boolean(companyId && submissionId),
  });
}

export function useSetSubmissionStatus(companyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ submissionId, status }: { submissionId: string; status: SubmissionStatus }) =>
      setSubmissionStatus(companyId as string, submissionId, status),
    onSuccess: (_data, { submissionId }) => {
      void queryClient.invalidateQueries({ queryKey: ['formularios', 'submissions'] });
      void queryClient.invalidateQueries({
        queryKey: ['formularios', 'submission', companyId, submissionId],
      });
    },
  });
}

export function useRecordDecision(companyId: string | null, userId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      submissionId,
      decision,
      reason,
    }: {
      submissionId: string;
      decision: SubmissionDecision;
      reason: string;
    }) => recordDecision(companyId as string, submissionId, userId as string, decision, reason),
    onSuccess: (_data, { submissionId }) => {
      void queryClient.invalidateQueries({ queryKey: ['formularios', 'submissions'] });
      void queryClient.invalidateQueries({
        queryKey: ['formularios', 'submission', companyId, submissionId],
      });
    },
  });
}

export function useCreateContactFromSubmission(companyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ submission, form }: { submission: FormSubmission; form: PublicForm }) =>
      createContactFromSubmission(companyId as string, submission, form),
    onSuccess: (_data, { submission }) => {
      void queryClient.invalidateQueries({ queryKey: ['formularios', 'submissions'] });
      void queryClient.invalidateQueries({
        queryKey: ['formularios', 'submission', companyId, submission.id],
      });
    },
  });
}

// ---------------------------------------------------------------------------
// Formulários fixos por slug (§31/§33, sem sessão) e ficha do cliente (§35)
// ---------------------------------------------------------------------------

export function usePublicSlugForm(slug: PublicFormSlug) {
  return useQuery({
    queryKey: ['formularios-public', 'slug-form', slug],
    queryFn: () => getPublicSlugForm(slug),
    retry: 1,
  });
}

export function useSubmitPublicSlugForm(slug: PublicFormSlug) {
  return useMutation({
    mutationFn: ({
      payload,
      honeypot,
      linkToken,
    }: {
      payload: Record<string, unknown>;
      honeypot: string;
      linkToken?: string | null;
    }) => submitPublicSlugForm(slug, payload, honeypot, linkToken),
  });
}

/** Enlace único por cliente, pelo token da URL (sem sessão). */
export function usePublicFormLink(token: string | undefined) {
  return useQuery({
    queryKey: ['formularios-public', 'form-link', token],
    queryFn: () => getPublicFormLink(token as string),
    enabled: Boolean(token),
    retry: 1,
  });
}

// ---------------------------------------------------------------------------
// Enlaces únicos por cliente — administração (com sessão)
// ---------------------------------------------------------------------------

export function useFormLinks(companyId: string | null, slug?: PublicFormSlug) {
  return useQuery({
    queryKey: ['formularios', 'form-links', companyId, slug ?? 'all'],
    queryFn: () => listFormLinks(companyId as string, slug),
    enabled: Boolean(companyId),
  });
}

export function useCreateFormLink(companyId: string | null, userId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateFormLinkInput) =>
      createFormLink(companyId as string, userId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['formularios', 'form-links'] });
    },
  });
}

export function useRevokeFormLink(companyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (linkId: string) => revokeFormLink(companyId as string, linkId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['formularios', 'form-links'] });
    },
  });
}

/** Envios vinculados a um contato (seção de pré-análise da ficha, §35). */
export function useSubmissionsForContact(companyId: string | null, contactId: string | undefined) {
  return useQuery({
    queryKey: ['formularios', 'submissions-for-contact', companyId, contactId],
    queryFn: () => listSubmissionsForContact(companyId as string, contactId as string),
    enabled: Boolean(companyId && contactId),
  });
}
