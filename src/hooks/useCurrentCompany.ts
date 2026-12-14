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
 * UMA SÓ IMOBILIÁRIA (Complemento §28): não há seletor nem troca de
 * empresa. A empresa é a do perfil do usuário (profiles.company_id),
 * obtida ao resgatar o convite do administrador; as telas não devem
 * ler profiles.company_id diretamente.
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
