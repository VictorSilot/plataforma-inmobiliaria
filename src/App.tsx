import { QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { queryClient } from '@/lib/queryClient';
import { isSupabaseConfigured } from '@/lib/supabase';
import { SupabaseNotConfigured } from '@/components/layout';
import { appRoutes } from '@/routes';

const router = createBrowserRouter(appRoutes);

/**
 * Componente raíz: si Supabase no está configurado muestra la pantalla
 * de configuración en lugar de fallar; si lo está, monta el router con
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
