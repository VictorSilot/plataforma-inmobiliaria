import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Cliente de Supabase (Auth + PostgREST + Storage).
 *
 * Lee UNICAMENTE las variables de entorno VITE_SUPABASE_URL y
 * VITE_SUPABASE_ANON_KEY. No hay ninguna URL ni clave escrita en el
 * codigo. La clave service_role NUNCA se usa en el frontend.
 *
 * Si las variables no estan configuradas (todavia no existe el proyecto
 * de Supabase), `supabase` es null y la aplicacion muestra la pantalla
 * "Supabase no configurado" en lugar de fallar. Ver App.tsx.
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

/** Devuelve el cliente o lanza un error claro si Supabase no esta configurado. */
export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase no configurado: faltan VITE_SUPABASE_URL y/o VITE_SUPABASE_ANON_KEY en .env.local.',
    );
  }
  return supabase;
}
