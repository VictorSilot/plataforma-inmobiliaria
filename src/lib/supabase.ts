import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Cliente do Supabase (Auth + PostgREST + Storage).
 *
 * Lê SOMENTE as variáveis de ambiente VITE_SUPABASE_URL e
 * VITE_SUPABASE_ANON_KEY. Não há nenhuma URL nem chave escrita no
 * código. A chave service_role NUNCA é usada no frontend.
 *
 * Se as variáveis não estiverem configuradas (ainda não existe o projeto
 * do Supabase), `supabase` é null e a aplicação mostra a tela
 * "Supabase não configurado" em vez de falhar. Ver App.tsx.
 */
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl as string, supabaseAnonKey as string, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/** Devolve o cliente ou lança um erro claro se o Supabase não estiver configurado. */
export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase não configurado: faltam VITE_SUPABASE_URL e/ou VITE_SUPABASE_ANON_KEY no .env.local.',
    );
  }
  return supabase;
}
