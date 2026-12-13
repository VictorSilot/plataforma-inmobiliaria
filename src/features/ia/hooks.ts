/**
 * Hooks do módulo de IA (Etapa 14).
 *
 * O assistente local carrega o snapshot de dados reais uma vez por
 * empresa (React Query) e responde no cliente com o motor
 * determinístico. O modo LLM está desativado até o provedor ser
 * configurado (ver llm/provider.ts).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { answerLocally } from './services/localAssistant';
import { loadCompanyDataSnapshot } from './services/companyData';
import { logAssistantInteraction } from './services/audit';
import { createLlmProvider } from './llm/provider';
import type { AssistantAnswer, CompanyDataSnapshot } from './types';

export function useCompanyDataSnapshot(companyId: string | null) {
  return useQuery<CompanyDataSnapshot>({
    queryKey: ['ia', 'snapshot', companyId],
    queryFn: () => loadCompanyDataSnapshot(companyId as string),
    enabled: Boolean(companyId),
    staleTime: 60_000,
  });
}

/** Estado do provedor LLM (configurado ou não) — somente leitura de ambiente. */
export function useLlmStatus() {
  return useQuery({
    queryKey: ['ia', 'llm-status'],
    queryFn: () => {
      const provider = createLlmProvider();
      return { configured: provider.configured, name: provider.name, reason: provider.disabledReason };
    },
    staleTime: Infinity,
  });
}

export interface AskLocalInput {
  question: string;
  snapshot: CompanyDataSnapshot;
  companyId: string;
  actorId: string | null;
}

/** Pergunta ao assistente local e registra a interação (melhor esforço). */
export function useAskLocalAssistant() {
  const queryClient = useQueryClient();
  return useMutation<AssistantAnswer, Error, AskLocalInput>({
    mutationFn: async ({ question, snapshot, companyId, actorId }) => {
      const answer = answerLocally(question, snapshot);
      await logAssistantInteraction(companyId, actorId, {
        question,
        mode: 'local',
        sources: answer.sources,
        suggestedAction: answer.suggestion,
        approved: null,
      });
      return answer;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['ia', 'snapshot'] });
    },
  });
}
