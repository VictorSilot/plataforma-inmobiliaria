import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Company } from '@/types/database';
import { useCurrentUser } from './useCurrentUser';

export interface CurrentCompany {
  /** Empresa del usuario actual (null si no tiene empresa todavia). */
  company: Company | null;
  companyId: string | null;
  isLoading: boolean;
}

/**
 * Empresa actual del usuario.
 *
 * En la Etapa 1 el modelo es "un usuario, una empresa": la empresa se
 * obtiene del perfil (profiles.company_id). Cuando en una etapa posterior
 * un usuario pueda pertenecer a varias empresas, este hook es el punto
 * donde vivira el cambio de empresa; las pantallas no deberan leer
 * profiles.company_id directamente.
 */
export function useCurrentCompany(): CurrentCompany {
  const { profile, isLoading: userLoading } = useCurrentUser();
  const companyId = profile?.company_id ?? null;

  const companyQuery = useQuery({
    queryKey: ['company', companyId],
    queryFn: async (): Promise<Company | null> => {
      if (!supabase || !companyId) return null;
      const { data, error } = await supabase
        .from('companies')
        .select('*')
        .eq('id', companyId)
        .maybeSingle();
      if (error) throw new Error(errorMessage(error));
      return data as Company | null;
    },
    enabled: Boolean(companyId),
    staleTime: 60_000,
  });

  return {
    company: companyQuery.data ?? null,
    companyId,
    isLoading: userLoading || companyQuery.isLoading,
  };
}
