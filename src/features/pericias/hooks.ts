import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type {
  CaseDiligence,
  CaseProceeding,
  CaseQuestion,
  JudicialCase,
  LaudoDraftSections,
} from './types';
import type { CaseStatus, FinancialStatus } from './types';
import type { CreateJudicialCaseInput, JudicialCaseFilters, UpdateJudicialCaseInput } from './services/cases';
import {
  approveLaudo,
  changeCaseStatus,
  createJudicialCase,
  getJudicialCase,
  listJudicialCases,
  markLaudoDelivered,
  markLaudoUnderReview,
  setCaseReportPath,
  updateCaseFees,
  updateJudicialCase,
  updateLaudoDraft,
} from './services/cases';
import type { AddCaseQuestionInput } from './services/questions';
import {
  addCaseQuestion,
  answerCaseQuestion,
  cancelCaseQuestion,
  listCaseQuestions,
} from './services/questions';
import type { AddCaseProceedingInput, CaseDeadline } from './services/proceedings';
import {
  addCaseProceeding,
  listAllDeadlines,
  listCaseDeadlines,
  listCaseProceedings,
  resolveDeadline,
} from './services/proceedings';
import type { AddCaseDiligenceInput } from './services/diligences';
import {
  addCaseDiligence,
  cancelDiligence,
  completeDiligence,
  listCaseDiligences,
} from './services/diligences';
import type { CaseContact, CaseExpert, CaseProperty } from './types';
import {
  getCaseContactName,
  getCaseExpertName,
  getCaseProfileName,
  listCaseContacts,
  listCaseExperts,
  listCaseProperties,
} from './services/lookups';
import { buildCaseHistory } from './services/proceedings';

/**
 * Hooks de datos del módulo de pericias judiciales (Etapa 11).
 *
 * Las claves de caché separan por empresa; cada mutación invalida lo
 * que cambia. `useCurrentUserId` es el usuario que crea expedientes,
 * registra andamientos y aprueba laudos (trazabilidad).
 */

export function useCurrentUserId(): string | null {
  const { user } = useCurrentUser();
  return user?.id ?? null;
}

function invalidateCaseQueries(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['pericias'] });
  void queryClient.invalidateQueries({ queryKey: ['pericia'] });
  void queryClient.invalidateQueries({ queryKey: ['pericia-preguntas'] });
  void queryClient.invalidateQueries({ queryKey: ['pericia-andamientos'] });
  void queryClient.invalidateQueries({ queryKey: ['pericia-plazos'] });
  void queryClient.invalidateQueries({ queryKey: ['pericia-plazos-todos'] });
  void queryClient.invalidateQueries({ queryKey: ['pericia-diligencias'] });
  void queryClient.invalidateQueries({ queryKey: ['pericia-historial'] });
}

// ---------------------------------------------------------------------------
// Expedientes
// ---------------------------------------------------------------------------

export function useJudicialCases(companyId: string | null, filters: JudicialCaseFilters) {
  return useQuery({
    queryKey: ['pericias', companyId, filters],
    queryFn: () => listJudicialCases(companyId as string, filters),
    enabled: Boolean(companyId),
  });
}

export function useJudicialCase(companyId: string | null, caseId: string | undefined) {
  return useQuery({
    queryKey: ['pericia', companyId, caseId],
    queryFn: () => getJudicialCase(companyId as string, caseId as string),
    enabled: Boolean(companyId && caseId),
  });
}

export function useCreateJudicialCase(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateJudicialCaseInput) => createJudicialCase(companyId, input),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

export function useUpdateJudicialCase(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateJudicialCaseInput) => updateJudicialCase(companyId, caseId, input),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

export function useChangeCaseStatus(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (to: CaseStatus) => changeCaseStatus(companyId, caseId, to),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

export function useUpdateCaseFees(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fees: { fees_value?: number | null; fees_status?: FinancialStatus | null }) =>
      updateCaseFees(companyId, caseId, fees),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

// ---------------------------------------------------------------------------
// Laudo
// ---------------------------------------------------------------------------

export function useUpdateLaudoDraft(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sections: LaudoDraftSections) => updateLaudoDraft(companyId, caseId, sections),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

export function useApproveLaudo(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: () => approveLaudo(companyId, caseId, userId, { confirmed: true }),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

export function useMarkLaudoUnderReview(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => markLaudoUnderReview(companyId, caseId),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

export function useMarkLaudoDelivered(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => markLaudoDelivered(companyId, caseId),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

export function useSetCaseReportPath(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (storagePath: string | null) => setCaseReportPath(companyId, caseId, storagePath),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

// ---------------------------------------------------------------------------
// Quesitos
// ---------------------------------------------------------------------------

export function useCaseQuestions(companyId: string | null, caseId: string | undefined) {
  return useQuery({
    queryKey: ['pericia-preguntas', companyId, caseId],
    queryFn: () => listCaseQuestions(companyId as string, caseId as string),
    enabled: Boolean(companyId && caseId),
  });
}

export function useAddCaseQuestion(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AddCaseQuestionInput) => addCaseQuestion(companyId, caseId, input),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

export function useAnswerCaseQuestion(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ questionId, answerText }: { questionId: string; answerText: string }) =>
      answerCaseQuestion(companyId, caseId, questionId, answerText),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

export function useCancelCaseQuestion(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (questionId: string) => cancelCaseQuestion(companyId, caseId, questionId),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

// ---------------------------------------------------------------------------
// Andamientos y plazos
// ---------------------------------------------------------------------------

export function useCaseProceedings(companyId: string | null, caseId: string | undefined) {
  return useQuery({
    queryKey: ['pericia-andamientos', companyId, caseId],
    queryFn: () => listCaseProceedings(companyId as string, caseId as string),
    enabled: Boolean(companyId && caseId),
  });
}

export function useCaseDeadlines(companyId: string | null, caseId: string | undefined) {
  return useQuery({
    queryKey: ['pericia-plazos', companyId, caseId],
    queryFn: () => listCaseDeadlines(companyId as string, caseId as string),
    enabled: Boolean(companyId && caseId),
  });
}

export function useAllDeadlines(companyId: string | null) {
  return useQuery({
    queryKey: ['pericia-plazos-todos', companyId],
    queryFn: () => listAllDeadlines(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useAddCaseProceeding(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: (input: AddCaseProceedingInput) =>
      addCaseProceeding(companyId, caseId, input, userId),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

export function useResolveDeadline(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: (proceedingId: string) => resolveDeadline(companyId, caseId, proceedingId, userId),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

// ---------------------------------------------------------------------------
// Diligencias
// ---------------------------------------------------------------------------

export function useCaseDiligences(companyId: string | null, caseId: string | undefined) {
  return useQuery({
    queryKey: ['pericia-diligencias', companyId, caseId],
    queryFn: () => listCaseDiligences(companyId as string, caseId as string),
    enabled: Boolean(companyId && caseId),
  });
}

export function useAddCaseDiligence(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AddCaseDiligenceInput) => addCaseDiligence(companyId, caseId, input),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

export function useCompleteDiligence(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (diligenceId: string) => completeDiligence(companyId, caseId, diligenceId),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

export function useCancelDiligence(companyId: string, caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (diligenceId: string) => cancelDiligence(companyId, caseId, diligenceId),
    onSuccess: () => invalidateCaseQueries(queryClient),
  });
}

/** Historial del expediente: andamientos + diligencias en una línea de tiempo. */
export function useCaseHistory(companyId: string | null, caseId: string | undefined) {
  const proceedingsQuery = useCaseProceedings(companyId, caseId);
  const diligencesQuery = useCaseDiligences(companyId, caseId);
  const proceedings: CaseProceeding[] = proceedingsQuery.data ?? [];
  const diligences: CaseDiligence[] = diligencesQuery.data ?? [];
  return {
    data: buildCaseHistory(proceedings, diligences),
    isLoading: proceedingsQuery.isLoading || diligencesQuery.isLoading,
    isError: proceedingsQuery.isError || diligencesQuery.isError,
    error: proceedingsQuery.error ?? diligencesQuery.error,
  };
}

// ---------------------------------------------------------------------------
// Datos de apoyo (contactos, peritos, inmuebles, nombres)
// ---------------------------------------------------------------------------

export function useCaseContacts(companyId: string | null) {
  return useQuery<CaseContact[]>({
    queryKey: ['pericias-contactos', companyId],
    queryFn: () => listCaseContacts(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useCaseExperts(companyId: string | null) {
  return useQuery<CaseExpert[]>({
    queryKey: ['pericias-peritos', companyId],
    queryFn: () => listCaseExperts(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useCaseProperties(companyId: string | null) {
  return useQuery<CaseProperty[]>({
    queryKey: ['pericias-inmuebles', companyId],
    queryFn: () => listCaseProperties(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useCaseContactName(companyId: string | null, contactId: string | null | undefined) {
  return useQuery({
    queryKey: ['pericias-contacto-nombre', companyId, contactId],
    queryFn: () => getCaseContactName(companyId as string, contactId),
    enabled: Boolean(companyId && contactId),
  });
}

export function useCaseExpertName(companyId: string | null, expertId: string | null | undefined) {
  return useQuery({
    queryKey: ['pericias-perito-nombre', companyId, expertId],
    queryFn: () => getCaseExpertName(companyId as string, expertId),
    enabled: Boolean(companyId && expertId),
  });
}

export function useCaseApproverName(
  companyId: string | null,
  profileId: string | null | undefined,
) {
  return useQuery({
    queryKey: ['pericias-aprobador', companyId, profileId],
    queryFn: () => getCaseProfileName(companyId as string, profileId),
    enabled: Boolean(companyId && profileId),
  });
}

export type { CaseDeadline, JudicialCaseFilters };
export type { CaseQuestion, CaseProceeding, CaseDiligence, JudicialCase };
