import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { ContactTask, TaskPriority, TaskStatus } from '../types';

/**
 * Serviço de tarefas de acompanhamento (Etapa 3).
 *
 * Uma tarefa pertence a um contato (contact_id pode ser nulo no
 * modelo, mas neste módulo sempre é criada vinculada a um contato).
 * Concluir uma tarefa registra completed_at; reabri-la limpa o campo.
 */

export interface CreateTaskInput {
  title: string;
  description?: string;
  dueAt?: string;
  priority?: TaskPriority;
  assignedTo?: string;
}

/** Tarefas de um contato: abertas primeiro, por vencimento. */
export async function listContactTasks(
  companyId: string,
  contactId: string,
): Promise<ContactTask[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contact_tasks')
    .select('*')
    .eq('company_id', companyId)
    .eq('contact_id', contactId)
    .order('due_at', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ContactTask[];
}

/** Cria uma tarefa de acompanhamento para um contato. */
export async function createTask(
  companyId: string,
  contactId: string,
  createdBy: string | null,
  input: CreateTaskInput,
): Promise<ContactTask> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contact_tasks')
    .insert({
      company_id: companyId,
      contact_id: contactId,
      assigned_to: input.assignedTo || null,
      created_by: createdBy,
      title: input.title,
      description: input.description || null,
      due_at: input.dueAt || null,
      priority: input.priority ?? 'medium',
      status: 'pending',
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as ContactTask;
}

/**
 * Altera o status de uma tarefa. Ao concluí-la, registra-se
 * completed_at; ao reabri-la (pending/in_progress), o campo é limpo.
 */
export async function updateTaskStatus(
  companyId: string,
  taskId: string,
  status: TaskStatus,
): Promise<void> {
  const supabase = requireSupabase();
  const patch: Record<string, unknown> = { status };
  patch.completed_at = status === 'done' ? new Date().toISOString() : null;
  const { error } = await supabase
    .from('contact_tasks')
    .update(patch)
    .eq('company_id', companyId)
    .eq('id', taskId);
  if (error) throw new Error(errorMessage(error));
}

/** Exclui uma tarefa (apenas tarefas sem valor legal: rascunhos de acompanhamento). */
export async function deleteTask(companyId: string, taskId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('contact_tasks')
    .delete()
    .eq('company_id', companyId)
    .eq('id', taskId);
  if (error) throw new Error(errorMessage(error));
}
