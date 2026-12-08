/**
 * Registro de uso del asistente en `audit_log` (Etapa 14).
 *
 * El modelo de datos NO define una tabla de uso de IA (§19, 55 tablas),
 * así que cada interacción relevante del asistente se registra en la
 * tabla existente `audit_log` (migración 001, §18.1) con:
 *   action = 'view', table_name = 'ai_assistant',
 *   new_data = { question, mode, sources, suggested_action, approved }.
 *
 * LIMITACIÓN HONESTA — leer antes de confiar en este registro:
 * las políticas de la migración 001/002 conceden a `authenticated`
 * solo SELECT sobre audit_log; la escritura es vía service_role
 * (Edge Function). Desde el frontend, el INSERT de abajo será
 * rechazado por RLS en un proyecto Supabase real. Por eso esta
 * función NUNCA lanza errores ni bloquea la respuesta del asistente:
 * devuelve { logged: false, reason } y el registro durable queda
 * pendiente de la Edge Function `ai-assistant` (arquitectura §11.3),
 * que la Etapa 15 debe desplegar. En los tests (cliente simulado)
 * el INSERT sí se ejecuta y se puede verificar.
 */
import { requireSupabase } from '@/lib/supabase';
import type { AssistantMode } from '../types';

export interface AssistantInteractionLog {
  question: string;
  mode: AssistantMode;
  sources: string[];
  suggestedAction: string | null;
  /** Acción propuesta aprobada por el humano (null = no se propuso ninguna). */
  approved: boolean | null;
}

export interface AuditLogResult {
  logged: boolean;
  reason?: string;
}

/** Registra una interacción del asistente en audit_log (mejor esfuerzo, nunca bloquea). */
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
        reason: `audit_log rechazó el registro (en Supabase real la escritura es vía service_role): ${error.message ?? 'error desconocido'}`,
      };
    }
    return { logged: true };
  } catch (error) {
    return {
      logged: false,
      reason: error instanceof Error ? error.message : 'Error al registrar en audit_log.',
    };
  }
}
