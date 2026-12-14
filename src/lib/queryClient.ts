import { QueryClient } from '@tanstack/react-query';

/**
 * Cliente do TanStack Query compartilhado por toda a aplicação.
 * As consultas tentam de novo uma única vez e os dados são considerados
 * recentes por 60 segundos (Complemento §29; as mutações invalidam as
 * consultas afetadas, então a tela não fica desatualizada após editar),
 * com cache mantido por 10 minutos ao navegar entre módulos.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});
