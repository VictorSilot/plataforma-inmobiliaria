import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type {
  ContactFilters,
  CreateContactInput,
  UpdateContactInput,
} from './services/contacts';
import {
  anonymizeContact,
  createContact,
  getContact,
  grantConsent,
  listContacts,
  revokeConsent,
  setContactStatus,
  updateContact,
} from './services/contacts';
import type { AddInteractionInput } from './services/interactions';
import { addInteraction, listInteractions } from './services/interactions';
import type { CreateTaskInput } from './services/tasks';
import { createTask, deleteTask, listContactTasks, updateTaskStatus } from './services/tasks';
import type { DocumentType } from './types';
import type { ContactStatus, TaskStatus } from './types';
import {
  deleteContactDocument,
  listContactDocuments,
  uploadContactDocument,
} from './services/documents';

/**
 * Hooks de datos del módulo CRM (Etapa 3).
 *
 * Las claves de caché separan por empresa y por contacto; cada mutación
 * invalida lo que cambia. `useCurrentUserId` es el usuario que registra
 * interacciones, tareas y consentimientos (para la trazabilidad LGPD).
 */

export function useCurrentUserId(): string | null {
  const { user } = useCurrentUser();
  return user?.id ?? null;
}

function invalidateClientQueries(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['clientes'] });
  void queryClient.invalidateQueries({ queryKey: ['cliente'] });
  void queryClient.invalidateQueries({ queryKey: ['interacciones'] });
  void queryClient.invalidateQueries({ queryKey: ['tareas'] });
  void queryClient.invalidateQueries({ queryKey: ['documentos'] });
  void queryClient.invalidateQueries({ queryKey: ['consentimientos'] });
}

export function useContacts(companyId: string | null, filters: ContactFilters) {
  return useQuery({
    queryKey: ['clientes', companyId, filters],
    queryFn: () => listContacts(companyId as string, filters),
    enabled: Boolean(companyId),
  });
}

export function useContact(companyId: string | null, contactId: string | undefined) {
  return useQuery({
    queryKey: ['cliente', companyId, contactId],
    queryFn: () => getContact(companyId as string, contactId as string),
    enabled: Boolean(companyId && contactId),
  });
}

export function useInteractions(companyId: string | null, contactId: string | undefined) {
  return useQuery({
    queryKey: ['interacciones', companyId, contactId],
    queryFn: () => listInteractions(companyId as string, contactId as string),
    enabled: Boolean(companyId && contactId),
  });
}

export function useContactTasks(companyId: string | null, contactId: string | undefined) {
  return useQuery({
    queryKey: ['tareas', companyId, contactId],
    queryFn: () => listContactTasks(companyId as string, contactId as string),
    enabled: Boolean(companyId && contactId),
  });
}

export function useContactDocuments(companyId: string | null, contactId: string | undefined) {
  return useQuery({
    queryKey: ['documentos', companyId, contactId],
    queryFn: () => listContactDocuments(companyId as string, contactId as string),
    enabled: Boolean(companyId && contactId),
  });
}

export function useCreateContact(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateContactInput) => createContact(companyId, input),
    onSuccess: () => invalidateClientQueries(queryClient),
  });
}

export function useUpdateContact(companyId: string, contactId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateContactInput) => updateContact(companyId, contactId, input),
    onSuccess: () => invalidateClientQueries(queryClient),
  });
}

export function useSetContactStatus(companyId: string, contactId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (status: ContactStatus) => setContactStatus(companyId, contactId, status),
    onSuccess: () => invalidateClientQueries(queryClient),
  });
}

export function useGrantConsent(companyId: string, contactId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: (source: string) => grantConsent(companyId, contactId, userId, source),
    onSuccess: () => invalidateClientQueries(queryClient),
  });
}

export function useRevokeConsent(companyId: string, contactId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: () => revokeConsent(companyId, contactId, userId),
    onSuccess: () => invalidateClientQueries(queryClient),
  });
}

export function useAnonymizeContact(companyId: string, contactId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: () => anonymizeContact(companyId, contactId, userId),
    onSuccess: () => invalidateClientQueries(queryClient),
  });
}

export function useAddInteraction(companyId: string, contactId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: (input: AddInteractionInput) =>
      addInteraction(companyId, contactId, userId, input),
    onSuccess: () => invalidateClientQueries(queryClient),
  });
}

export function useCreateTask(companyId: string, contactId: string) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  return useMutation({
    mutationFn: (input: CreateTaskInput) => createTask(companyId, contactId, userId, input),
    onSuccess: () => invalidateClientQueries(queryClient),
  });
}

export function useUpdateTaskStatus(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, status }: { taskId: string; status: TaskStatus }) =>
      updateTaskStatus(companyId, taskId, status),
    onSuccess: () => invalidateClientQueries(queryClient),
  });
}

export function useDeleteTask(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) => deleteTask(companyId, taskId),
    onSuccess: () => invalidateClientQueries(queryClient),
  });
}

export function useUploadDocument(companyId: string, contactId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, documentType }: { file: File; documentType: DocumentType }) =>
      uploadContactDocument(companyId, contactId, file, documentType),
    onSuccess: () => invalidateClientQueries(queryClient),
  });
}

export function useDeleteDocument(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, storagePath }: { documentId: string; storagePath: string }) =>
      deleteContactDocument(companyId, documentId, storagePath),
    onSuccess: () => invalidateClientQueries(queryClient),
  });
}
