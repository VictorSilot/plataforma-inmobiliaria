import { QueryClient } from '@tanstack/react-query';

/**
 * Cliente de TanStack Query compartido por toda la aplicacion.
 * Las consultas se reintentan una sola vez y los datos se consideran
 * frescos durante 30 segundos; suficiente para una app de gestion con
 * pocos usuarios concurrentes.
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
