import { QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { queryClient } from '@/lib/queryClient';
import { isSupabaseConfigured } from '@/lib/supabase';
import { SupabaseNotConfigured } from '@/components/layout';
import { appRoutes } from '@/routes';

const router = createBrowserRouter(appRoutes);

/**
 * Componente raiz: se o Supabase não estiver configurado, mostra a tela
 * de configuração em vez de falhar; se estiver, monta o router com
 * TanStack Query.
 */
export function App() {
  if (!isSupabaseConfigured) {
    return <SupabaseNotConfigured />;
  }
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
