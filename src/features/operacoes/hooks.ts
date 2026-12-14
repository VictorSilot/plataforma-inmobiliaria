import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type {
  CommissionStatus,
  FunnelContact,
  FunnelOperation,
  RegularizationCase,
  RegularizationStage,
} from './types';
import {
  addContactToFunnel,
  createOperation,
  createPartner,
  createRegularizationCase,
  deleteOperation,
  deletePartner,
  deleteRegularizationCase,
  distributeNextContact,
  getRodizioConfig,
  listBrokerOptions,
  listContactOptions,
  listDimobRecords,
  listFunnelContacts,
  listOperations,
  listPartners,
  listPropertyOptions,
  listRegularizationCases,
  listRentalContractsForDimob,
  listRodizioAssignments,
  listUnassignedContacts,
  markDimobTransmitted,
  moveFunnelContact,
  saveDimobDrafts,
  saveRodizioConfig,
  setOperationStatus,
  setPropertyPartner,
  setRegularizationStage,
  updateOperation,
  updatePartner,
  updateRegularizationCase,
  type OperationInput,
  type PartnerInput,
  type RegularizationInput,
} from './services/operacoes';
import type { DimobDraft } from './services/calc';

/** Hooks de dados do módulo de operações (migração 018). */

export function useCurrentUserId(): string | null {
  const { user } = useCurrentUser();
  return user?.id ?? null;
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return (...keys: string[]) => {
    for (const key of keys) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

// --- Opções para selects ----------------------------------------------------

export function useContactOptions(companyId: string | null) {
  return useQuery({
    queryKey: ['operacoes-contact-options', companyId],
    queryFn: () => listContactOptions(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function usePropertyOptions(companyId: string | null) {
  return useQuery({
    queryKey: ['operacoes-property-options', companyId],
    queryFn: () => listPropertyOptions(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useBrokerOptions(companyId: string | null) {
  return useQuery({
    queryKey: ['operacoes-broker-options', companyId],
    queryFn: () => listBrokerOptions(companyId as string),
    enabled: Boolean(companyId),
  });
}

// --- Associadas -------------------------------------------------------------

export function usePartners(companyId: string | null) {
  return useQuery({
    queryKey: ['operacoes-partners', companyId],
    queryFn: () => listPartners(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function usePartnerMutations(companyId: string | null) {
  const invalidate = useInvalidate();
  const refresh = () =>
    invalidate('operacoes-partners', 'operacoes-property-options', 'operacoes-operations');
  return {
    create: useMutation({
      mutationFn: (input: PartnerInput) => createPartner(companyId as string, input),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: Partial<PartnerInput> }) =>
        updatePartner(companyId as string, id, input),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => deletePartner(companyId as string, id),
      onSuccess: refresh,
    }),
    setPropertyPartner: useMutation({
      mutationFn: ({
        propertyId,
        partnerCompanyId,
      }: {
        propertyId: string;
        partnerCompanyId: string | null;
      }) => setPropertyPartner(companyId as string, propertyId, partnerCompanyId),
      onSuccess: refresh,
    }),
  };
}

// --- Operações / comissões ----------------------------------------------------

export function useOperations(companyId: string | null) {
  return useQuery({
    queryKey: ['operacoes-operations', companyId],
    queryFn: () => listOperations(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useOperationMutations(companyId: string | null) {
  const invalidate = useInvalidate();
  const refresh = () => invalidate('operacoes-operations');
  return {
    create: useMutation({
      mutationFn: (input: OperationInput) => createOperation(companyId as string, input),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: OperationInput }) =>
        updateOperation(companyId as string, id, input),
      onSuccess: refresh,
    }),
    setStatus: useMutation({
      mutationFn: ({ id, status }: { id: string; status: CommissionStatus }) =>
        setOperationStatus(companyId as string, id, status),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => deleteOperation(companyId as string, id),
      onSuccess: refresh,
    }),
  };
}

// --- Regularização ------------------------------------------------------------

export function useRegularizationCases(companyId: string | null) {
  return useQuery({
    queryKey: ['operacoes-regularization', companyId],
    queryFn: () => listRegularizationCases(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useRegularizationMutations(companyId: string | null) {
  const invalidate = useInvalidate();
  const userId = useCurrentUserId();
  const refresh = () => invalidate('operacoes-regularization');
  return {
    create: useMutation({
      mutationFn: (input: RegularizationInput) =>
        createRegularizationCase(companyId as string, input, userId),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({
        input,
        previous,
      }: {
        input: RegularizationInput;
        previous: RegularizationCase;
      }) => updateRegularizationCase(companyId as string, previous.id, input, previous, userId),
      onSuccess: refresh,
    }),
    setStage: useMutation({
      mutationFn: ({
        current,
        stage,
        note,
      }: {
        current: RegularizationCase;
        stage: RegularizationStage;
        note?: string;
      }) => setRegularizationStage(companyId as string, current, stage, userId, note),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => deleteRegularizationCase(companyId as string, id),
      onSuccess: refresh,
    }),
  };
}

// --- DIMOB --------------------------------------------------------------------

export function useDimobData(companyId: string | null, year: number) {
  const records = useQuery({
    queryKey: ['operacoes-dimob-records', companyId, year],
    queryFn: () => listDimobRecords(companyId as string, year),
    enabled: Boolean(companyId),
  });
  const rentalContracts = useQuery({
    queryKey: ['operacoes-dimob-rentals', companyId],
    queryFn: () => listRentalContractsForDimob(companyId as string),
    enabled: Boolean(companyId),
  });
  return { records, rentalContracts };
}

export function useDimobMutations(companyId: string | null) {
  const invalidate = useInvalidate();
  const refresh = () => invalidate('operacoes-dimob-records');
  return {
    saveDrafts: useMutation({
      mutationFn: ({
        year,
        drafts,
        validationNotesByIndex,
      }: {
        year: number;
        drafts: DimobDraft[];
        validationNotesByIndex: Map<number, string>;
      }) => saveDimobDrafts(companyId as string, year, drafts, validationNotesByIndex),
      onSuccess: refresh,
    }),
    markTransmitted: useMutation({
      mutationFn: ({ year, receiptNote }: { year: number; receiptNote: string }) =>
        markDimobTransmitted(companyId as string, year, receiptNote),
      onSuccess: refresh,
    }),
  };
}

// --- Funil e rodízio ------------------------------------------------------------

export function useFunnelContacts(companyId: string | null, operation: FunnelOperation) {
  return useQuery({
    queryKey: ['operacoes-funnel', companyId, operation],
    queryFn: () => listFunnelContacts(companyId as string, operation),
    enabled: Boolean(companyId),
  });
}

export function useUnassignedContacts(companyId: string | null) {
  return useQuery({
    queryKey: ['operacoes-unassigned', companyId],
    queryFn: () => listUnassignedContacts(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useRodizioConfig(companyId: string | null) {
  return useQuery({
    queryKey: ['operacoes-rodizio-config', companyId],
    queryFn: () => getRodizioConfig(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useRodizioAssignments(companyId: string | null) {
  return useQuery({
    queryKey: ['operacoes-rodizio-assignments', companyId],
    queryFn: () => listRodizioAssignments(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useFunnelMutations(companyId: string | null) {
  const invalidate = useInvalidate();
  const userId = useCurrentUserId();
  const refresh = () =>
    invalidate(
      'operacoes-funnel',
      'operacoes-unassigned',
      'operacoes-rodizio-config',
      'operacoes-rodizio-assignments',
      'operacoes-contact-options',
    );
  return {
    add: useMutation({
      mutationFn: ({
        contactId,
        operation,
        stage,
      }: {
        contactId: string;
        operation: FunnelOperation;
        stage: string;
      }) => addContactToFunnel(companyId as string, contactId, operation, stage, userId),
      onSuccess: refresh,
    }),
    move: useMutation({
      mutationFn: ({
        contact,
        operation,
        toStage,
        reason,
      }: {
        contact: FunnelContact;
        operation: FunnelOperation;
        toStage: string;
        reason: string;
      }) =>
        moveFunnelContact(companyId as string, contact, operation, toStage, reason, userId),
      onSuccess: refresh,
    }),
    saveRodizio: useMutation({
      mutationFn: (input: {
        brokerIds: string[];
        isActive: boolean;
        alertHours: number | null;
      }) => saveRodizioConfig(companyId as string, input),
      onSuccess: refresh,
    }),
    distribute: useMutation({
      mutationFn: (operation: FunnelOperation) =>
        distributeNextContact(companyId as string, operation, userId),
      onSuccess: refresh,
    }),
  };
}
