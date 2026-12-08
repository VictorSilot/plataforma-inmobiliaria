import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { ContactTask, TaskPriority, TaskStatus } from '../types';

/**
 * Servicio de tareas de seguimiento (Etapa 3).
 *
 * Una tarea pertenece a un contacto (contact_id puede ser nulo en el
 * modelo, pero en este módulo siempre se crea vinculada a un contacto).
 * Completar una tarea registra completed_at; reabrirla lo limpia.
 */

export interface CreateTaskInput {
  title: string;
  description?: string;
  dueAt?: string;
  priority?: TaskPriority;
  assignedTo?: string;
}

/** Tareas de un contacto: abiertas primero, por vencimiento. */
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

/** Crea una tarea de seguimiento para un contacto. */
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
 * Cambia el estado de una tarea. Al completarla se registra
 * completed_at; al reabrirla (pending/in_progress) se limpia.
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

/** Elimina una tarea (solo tareas sin valor legal: borradores de seguimiento). */
export async function deleteTask(companyId: string, taskId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('contact_tasks')
    .delete()
    .eq('company_id', companyId)
    .eq('id', taskId);
  if (error) throw new Error(errorMessage(error));
}
