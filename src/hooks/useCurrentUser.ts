import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Profile, Role } from '@/types/database';

export interface CurrentUser {
  /** Usuario de Supabase Auth (o null si no hay sesion). */
  user: User | null;
  session: Session | null;
  /** Perfil en public.profiles (null si el usuario aun no tiene empresa). */
  profile: Profile | null;
  /** Nomes de perfil em espanhol (roles.name) do usuário na sua empresa. */
  roleNames: string[];
  /** Roles resueltos del usuario. */
  roles: Role[];
  isLoading: boolean;
  isAuthenticated: boolean;
  /** true cuando el usuario inicio sesion pero todavia no tiene perfil/empresa. */
  needsOnboarding: boolean;
}

/**
 * Sesion actual + perfil + roles.
 *
 * - Escucha onAuthStateChange y mantiene la sesion en la cache de
 *   TanStack Query, asi todos los componentes ven el mismo estado.
 * - El perfil y los roles se leen de public.profiles / user_roles con
 *   RLS: un usuario solo puede leer los de su empresa.
 * - Si Supabase no esta configurado, devuelve el estado "sin sesion"
 *   sin intentar ninguna llamada (la pantalla de configuracion la
 *   muestra App.tsx).
 */
export function useCurrentUser(): CurrentUser {
  const queryClient = useQueryClient();

  const sessionQuery = useQuery({
    queryKey: ['auth', 'session'],
    queryFn: async (): Promise<Session | null> => {
      if (!supabase) return null;
      const { data, error } = await supabase.auth.getSession();
      if (error) throw new Error(error.message);
      return data.session;
    },
    staleTime: Infinity,
  });

  useEffect(() => {
    if (!supabase) return;
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      queryClient.setQueryData(['auth', 'session'], session);
      // La sesion cambio: el perfil y los roles pueden haber cambiado.
      void queryClient.invalidateQueries({ queryKey: ['auth', 'profile'] });
      void queryClient.invalidateQueries({ queryKey: ['auth', 'roles'] });
    });
    return () => listener.subscription.unsubscribe();
  }, [queryClient]);

  const user = sessionQuery.data?.user ?? null;
  const session = sessionQuery.data ?? null;

  const profileQuery = useQuery({
    queryKey: ['auth', 'profile', user?.id],
    queryFn: async (): Promise<Profile | null> => {
      if (!supabase || !user) return null;
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();
      if (error) throw new Error(errorMessage(error));
      return data as Profile | null;
    },
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const rolesQuery = useQuery({
    queryKey: ['auth', 'roles', user?.id],
    queryFn: async (): Promise<Role[]> => {
      if (!supabase || !user) return [];
      const { data, error } = await supabase
        .from('user_roles')
        .select('roles(*)')
        .eq('user_id', user.id);
      if (error) throw new Error(errorMessage(error));
      const roles = (data ?? [])
        .map((row) => (row as unknown as { roles: Role | null }).roles)
        .filter((role): role is Role => role !== null);
      return roles;
    },
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const isLoading =
    sessionQuery.isLoading || (Boolean(user) && (profileQuery.isLoading || rolesQuery.isLoading));

  return {
    user,
    session,
    profile: profileQuery.data ?? null,
    roleNames: (rolesQuery.data ?? []).map((role) => role.name),
    roles: rolesQuery.data ?? [],
    isLoading,
    isAuthenticated: Boolean(user),
    needsOnboarding: Boolean(user) && !profileQuery.isLoading && profileQuery.data === null,
  };
}
