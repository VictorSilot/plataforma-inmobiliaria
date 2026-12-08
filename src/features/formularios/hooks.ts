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
  recordDecision,
  setSubmissionStatus,
  type SubmissionDecision,
  type SubmissionFilters,
} from './services/submissions';
import type { FormSubmission, PublicForm } from './types';
import type { PublicFormFormValues } from './services/schemas';

/**
 * Hooks de datos del módulo de formularios públicos (Etapa 16).
 *
 * Los hooks públicos (usePublicForm, useSubmitPublicForm) no exigen
 * sesión: usan el cliente anónimo. Los de administración exigen
 * companyId del usuario actual.
 */

// ---------------------------------------------------------------------------
// Formulario público (sin sesión)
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
// Administración de formularios (con sesión)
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
// Administración de envíos (con sesión)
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
