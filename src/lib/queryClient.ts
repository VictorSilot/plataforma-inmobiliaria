import { QueryClient } from '@tanstack/react-query';

/**
 * Cliente do TanStack Query compartilhado por toda a aplicação.
 * As consultas tentam de novo uma única vez e os dados são considerados
 * recentes por 30 segundos; suficiente para um app de gestão com
 * poucos usuários simultâneos.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});
