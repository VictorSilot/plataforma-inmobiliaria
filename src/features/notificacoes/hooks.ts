import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  listarNotificacoes,
  listarPreferencias,
  marcarComoLida,
  marcarTodasComoLidas,
  salvarPreferencia,
  type SalvarPreferenciaInput,
} from './services/notifications';

/**
 * Hooks de dados do centro de notificações (seção 18).
 * As chaves de cache separam por empresa e usuário; cada mutação
 * invalida a lista que ela altera.
 */

export function useNotificacoes(companyId: string | null, userId: string | null) {
  return useQuery({
    queryKey: ['notificacoes', companyId, userId],
    queryFn: () => listarNotificacoes(companyId as string, userId as string),
    enabled: Boolean(companyId && userId),
  });
}

export function useMarcarComoLida(companyId: string | null, userId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (notificationId: string) =>
      marcarComoLida(companyId as string, userId as string, notificationId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notificacoes', companyId, userId] });
    },
  });
}

export function useMarcarTodasComoLidas(companyId: string | null, userId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => marcarTodasComoLidas(companyId as string, userId as string),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notificacoes', companyId, userId] });
    },
  });
}

export function usePreferenciasNotificacao(companyId: string | null, userId: string | null) {
  return useQuery({
    queryKey: ['notificacoes-preferencias', companyId, userId],
    queryFn: () => listarPreferencias(companyId as string, userId as string),
    enabled: Boolean(companyId && userId),
  });
}

export function useSalvarPreferenciaNotificacao(
  companyId: string | null,
  userId: string | null,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<SalvarPreferenciaInput, 'companyId' | 'userId'>) =>
      salvarPreferencia({ ...input, companyId: companyId as string, userId: userId as string }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['notificacoes-preferencias', companyId, userId],
      });
    },
  });
}
