import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { Contract, ContractData, ContractTemplate } from './types';
import type { ContractFilters, CreateContractInput } from './services/contracts';
import {
  activateContract,
  cancelContract,
  createContract,
  getContract,
  getContractVersion,
  listContracts,
  listContractVersions,
  markPendingSignature,
  registerSignedContract,
  terminateContract,
} from './services/contracts';
import type { CreateTemplateInput, TemplateFilters, UpdateTemplateInput } from './services/templates';
import {
  archiveTemplate,
  createTemplate,
  getTemplate,
  importCreciTemplates,
  listTemplates,
  updateTemplate,
} from './services/templates';
import { generateContractDocument } from './services/generate';
import type { GenerateContractDocumentResult } from './services/generate';
import type { ContractBroker, ContractCompany, ContractParty, ContractProperty } from './types';
import {
  getContractCompany,
  getContractParty,
  getContractProperty,
  getProfileName,
  listContractBrokers,
  listContractParties,
  listContractProperties,
} from './services/lookups';

/**
 * Hooks de dados do módulo de contratos (Etapa 6).
 *
 * As chaves de cache separam por empresa; cada mutação invalida o
 * que muda. `useCurrentUserId` é o usuário que cria contratos,
 * gera versões e aprova ativações (rastreabilidade).
 */

export function useCurrentUserId(): string | null {
  const { user } = useCurrentUser();
  return user?.id ?? null;
}

function invalidateContractQueries(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['contratos'] });
  void queryClient.invalidateQueries({ queryKey: ['contrato'] });
  void queryClient.invalidateQueries({ queryKey: ['plantillas'] });
  void queryClient.invalidateQueries({ queryKey: ['plantilla'] });
  void queryClient.invalidateQueries({ queryKey: ['versiones-contrato'] });
}

// ---------------------------------------------------------------------------
// Modelos
// ---------------------------------------------------------------------------

export function useTemplates(companyId: string | null, filters: TemplateFilters) {
  return useQuery({
    queryKey: ['plantillas', companyId, filters],
    queryFn: () => listTemplates(companyId as string, filters),
    enabled: Boolean(companyId),
  });
}

export function useTemplate(companyId: string | null, templateId: string | undefined) {
  return useQuery({
    queryKey: ['plantilla', companyId, templateId],
    queryFn: () => getTemplate(companyId as string, templateId as string),
    enabled: Boolean(companyId && templateId),
  });
}

export function useCreateTemplate(companyId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: (input: CreateTemplateInput) => createTemplate(companyId, input, userId),
    onSuccess: () => invalidateContractQueries(queryClient),
  });
}

export function useUpdateTemplate(companyId: string, templateId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: (input: UpdateTemplateInput) => updateTemplate(companyId, templateId, input, userId),
    onSuccess: () => invalidateContractQueries(queryClient),
  });
}

export function useArchiveTemplate(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (templateId: string) => archiveTemplate(companyId, templateId),
    onSuccess: () => invalidateContractQueries(queryClient),
  });
}

// ---------------------------------------------------------------------------
// Contratos
// ---------------------------------------------------------------------------

export function useContracts(companyId: string | null, filters: ContractFilters) {
  return useQuery({
    queryKey: ['contratos', companyId, filters],
    queryFn: () => listContracts(companyId as string, filters),
    enabled: Boolean(companyId),
  });
}

export function useContract(companyId: string | null, contractId: string | undefined) {
  return useQuery({
    queryKey: ['contrato', companyId, contractId],
    queryFn: () => getContract(companyId as string, contractId as string),
    enabled: Boolean(companyId && contractId),
  });
}

export function useContractVersions(companyId: string | null, contractId: string | undefined) {
  return useQuery({
    queryKey: ['versiones-contrato', companyId, contractId],
    queryFn: () => listContractVersions(companyId as string, contractId as string),
    enabled: Boolean(companyId && contractId),
  });
}

export function useContractVersion(
  companyId: string | null,
  contractId: string | undefined,
  versionNumber: number | undefined,
) {
  return useQuery({
    queryKey: ['version-contrato', companyId, contractId, versionNumber],
    queryFn: () =>
      getContractVersion(companyId as string, contractId as string, versionNumber as number),
    enabled: Boolean(companyId && contractId && versionNumber !== undefined),
  });
}

export function useCreateContract(companyId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: (input: CreateContractInput) => createContract(companyId, input, userId),
    onSuccess: () => invalidateContractQueries(queryClient),
  });
}

export function useActivateContract(companyId: string, contractId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: () => activateContract(companyId, contractId, userId, { confirmed: true }),
    onSuccess: () => invalidateContractQueries(queryClient),
  });
}

export function useMarkPendingSignature(companyId: string, contractId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => markPendingSignature(companyId, contractId),
    onSuccess: () => invalidateContractQueries(queryClient),
  });
}

export function useTerminateContract(companyId: string, contractId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => terminateContract(companyId, contractId),
    onSuccess: () => invalidateContractQueries(queryClient),
  });
}

export function useCancelContract(companyId: string, contractId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => cancelContract(companyId, contractId),
    onSuccess: () => invalidateContractQueries(queryClient),
  });
}

export interface GenerateDocumentInput {
  contract: Contract;
  template: ContractTemplate;
  data?: ContractData;
}

export function useGenerateContractDocument(companyId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation<GenerateContractDocumentResult, Error, GenerateDocumentInput>({
    mutationFn: ({ contract, template, data }) =>
      generateContractDocument(companyId, contract, template, userId, data),
    onSuccess: () => invalidateContractQueries(queryClient),
  });
}

// ---------------------------------------------------------------------------
// Dados de apoio do gerador (contatos, imóveis, corretores, empresa)
// ---------------------------------------------------------------------------

export function useContractParties(companyId: string | null) {
  return useQuery<ContractParty[]>({
    queryKey: ['contratos-partes', companyId],
    queryFn: () => listContractParties(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useContractParty(companyId: string | null, contactId: string | undefined) {
  return useQuery({
    queryKey: ['contratos-parte', companyId, contactId],
    queryFn: () => getContractParty(companyId as string, contactId as string),
    enabled: Boolean(companyId && contactId),
  });
}

export function useContractProperties(companyId: string | null) {
  return useQuery<ContractProperty[]>({
    queryKey: ['contratos-inmuebles', companyId],
    queryFn: () => listContractProperties(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useContractProperty(companyId: string | null, propertyId: string | undefined) {
  return useQuery({
    queryKey: ['contratos-inmueble', companyId, propertyId],
    queryFn: () => getContractProperty(companyId as string, propertyId as string),
    enabled: Boolean(companyId && propertyId),
  });
}

export function useContractBrokers(companyId: string | null) {
  return useQuery<ContractBroker[]>({
    queryKey: ['contratos-corredores', companyId],
    queryFn: () => listContractBrokers(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useContractCompany(companyId: string | null) {
  return useQuery<ContractCompany | null>({
    queryKey: ['contratos-empresa', companyId],
    queryFn: () => getContractCompany(companyId as string),
    enabled: Boolean(companyId),
  });
}

/** Nome do perfil que aprovou um contrato (ou null). */
export function useApproverName(
  companyId: string | null,
  profileId: string | null | undefined,
) {
  return useQuery({
    queryKey: ['contratos-aprobador', companyId, profileId],
    queryFn: () => getProfileName(companyId as string, profileId as string),
    enabled: Boolean(companyId && profileId),
  });
}


/** Importa os modelos de referência do CRECI-MS (idempotente). */
export function useImportCreciTemplates(companyId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: () => importCreciTemplates(companyId, userId),
    onSuccess: () => invalidateContractQueries(queryClient),
  });
}

/** Registra o PDF assinado externamente (gov.br) como versão final. */
export function useRegisterSignedContract(companyId: string, contractId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: (input: { signedPdfStoragePath: string; provider: string }) =>
      registerSignedContract(companyId, contractId, input, userId),
    onSuccess: () => invalidateContractQueries(queryClient),
  });
}
