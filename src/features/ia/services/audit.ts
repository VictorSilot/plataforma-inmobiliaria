/**
 * Registro de uso do assistente em `audit_log` (Etapa 14).
 *
 * O modelo de dados NÃO define uma tabela de uso de IA (§19, 55 tabelas),
 * então cada interação relevante do assistente é registrada na
 * tabela existente `audit_log` (migração 001, §18.1) com:
 *   action = 'view', table_name = 'ai_assistant',
 *   new_data = { question, mode, sources, suggested_action, approved }.
 *
 * LIMITAÇÃO HONESTA — ler antes de confiar neste registro:
 * as políticas da migração 001/002 concedem a `authenticated`
 * somente SELECT sobre audit_log; a escrita é via service_role
 * (Edge Function). A partir do frontend, o INSERT abaixo será
 * rejeitado por RLS em um projeto Supabase real. Por isso esta
 * função NUNCA lança erros nem bloqueia a resposta do assistente:
 * retorna { logged: false, reason } e o registro durável fica
 * pendente da Edge Function `ai-assistant` (arquitetura §11.3),
 * que a Etapa 15 deve implantar. Nos testes (cliente simulado)
 * o INSERT é executado e pode ser verificado.
 */
import { requireSupabase } from '@/lib/supabase';
import type { AssistantMode } from '../types';

export interface AssistantInteractionLog {
  question: string;
  mode: AssistantMode;
  sources: string[];
  suggestedAction: string | null;
  /** Ação proposta aprovada pelo humano (null = nenhuma foi proposta). */
  approved: boolean | null;
}

export interface AuditLogResult {
  logged: boolean;
  reason?: string;
}

/** Registra uma interação do assistente em audit_log (melhor esforço, nunca bloqueia). */
export async function logAssistantInteraction(
  companyId: string,
  actorId: string | null,
  interaction: AssistantInteractionLog,
): Promise<AuditLogResult> {
  try {
    const supabase = requireSupabase();
    const { error } = await supabase.from('audit_log').insert({
      company_id: companyId,
      actor_id: actorId,
      action: 'view',
      table_name: 'ai_assistant',
      record_id: null,
      old_data: null,
      new_data: {
        question: interaction.question,
        mode: interaction.mode,
        sources: interaction.sources,
        suggested_action: interaction.suggestedAction,
        approved: interaction.approved,
      },
    });
    if (error) {
      return {
        logged: false,
        reason: `audit_log rejeitou o registro (no Supabase real a escrita é via service_role): ${error.message ?? 'erro desconhecido'}`,
      };
    }
    return { logged: true };
  } catch (error) {
    return {
      logged: false,
      reason: error instanceof Error ? error.message : 'Erro ao registrar em audit_log.',
    };
  }
}
