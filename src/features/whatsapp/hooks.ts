/**
 * Hooks del módulo de WhatsApp (Etapa 14).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listMessages, queueOutboundMessage, dispatchQueuedMessage, type QueueOutboundInput } from './services/messages';
import { listTemplates, createTemplate, setTemplateActive, type CreateTemplateInput } from './services/templates';
import {
  listReminders,
  createReminder,
  setReminderStatus,
  generateDueReminders,
  type GenerateResult,
} from './services/reminders';
import { readWhatsAppConfig } from './services/whatsappApi';
import type { Message, ReminderStatus } from './types';

export function useMessages(companyId: string | null) {
  return useQuery({
    queryKey: ['whatsapp', 'messages', companyId],
    queryFn: () => listMessages(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useTemplates(companyId: string | null) {
  return useQuery({
    queryKey: ['whatsapp', 'templates', companyId],
    queryFn: () => listTemplates(companyId as string),
    enabled: Boolean(companyId),
  });
}

export function useReminders(companyId: string | null) {
  return useQuery({
    queryKey: ['whatsapp', 'reminders', companyId],
    queryFn: () => listReminders(companyId as string),
    enabled: Boolean(companyId),
  });
}

/** Estado de la configuración de WhatsApp (solo lectura de entorno). */
export function useWhatsAppStatus() {
  return useQuery({
    queryKey: ['whatsapp', 'status'],
    queryFn: () => {
      const config = readWhatsAppConfig();
      return { configured: config !== null, phoneNumberId: config?.phoneNumberId ?? null };
    },
    staleTime: Infinity,
  });
}

export function useDispatchMessage(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (message: Message) => dispatchQueuedMessage(companyId, message),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['whatsapp', 'messages', companyId] });
    },
  });
}

export function useQueueMessage(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: QueueOutboundInput) => queueOutboundMessage(companyId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['whatsapp', 'messages', companyId] });
    },
  });
}

export function useCreateTemplate(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTemplateInput) => createTemplate(companyId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['whatsapp', 'templates', companyId] });
    },
  });
}

export function useSetTemplateActive(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ templateId, isActive }: { templateId: string; isActive: boolean }) =>
      setTemplateActive(companyId, templateId, isActive),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['whatsapp', 'templates', companyId] });
    },
  });
}

export function useCreateReminder(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { title: string; message?: string; remindAt: string }) =>
      createReminder(companyId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['whatsapp', 'reminders', companyId] });
    },
  });
}

export function useSetReminderStatus(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reminderId, status }: { reminderId: string; status: ReminderStatus }) =>
      setReminderStatus(companyId, reminderId, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['whatsapp', 'reminders', companyId] });
    },
  });
}

export function useSnoozeReminder(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reminderId, until }: { reminderId: string; until: string }) =>
      setReminderStatus(companyId, reminderId, 'snoozed', until),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['whatsapp', 'reminders', companyId] });
    },
  });
}

export function useGenerateReminders(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<GenerateResult, Error, void>({
    mutationFn: () => generateDueReminders(companyId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['whatsapp', 'reminders', companyId] });
    },
  });
}
