import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Button, Field, Input, Select, Textarea } from '@/components/ui';
import { errorMessage } from '@/lib/utils';
import { useCreateTask } from '../hooks';
import { TASK_PRIORITY_LABELS } from '../types';
import type { TaskPriority } from '../types';

const taskSchema = z.object({
  title: z.string().trim().min(2, 'Introduce el título de la tarea.'),
  description: z.string().optional(),
  due_at: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']),
});

type TaskFormValues = z.infer<typeof taskSchema>;

export function TaskForm({ companyId, contactId }: { companyId: string; contactId: string }) {
  const createMutation = useCreateTask(companyId, contactId);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskSchema),
    defaultValues: { priority: 'medium' },
  });

  const onSubmit = async (values: TaskFormValues) => {
    try {
      await createMutation.mutateAsync({
        title: values.title,
        description: values.description,
        dueAt: values.due_at ? new Date(values.due_at).toISOString() : undefined,
        priority: values.priority as TaskPriority,
      });
      reset({ priority: 'medium' });
    } catch {
      // El error queda visible en el Alert inferior.
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      {createMutation.error && <Alert variant="error">{errorMessage(createMutation.error)}</Alert>}
      <Field label="Título *" error={errors.title?.message}>
        <Input {...register('title')} placeholder="p. ej. Llamar para agendar la visita" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Vencimiento" error={errors.due_at?.message}>
          <Input type="datetime-local" {...register('due_at')} />
        </Field>
        <Field label="Prioridad" error={errors.priority?.message}>
          <Select {...register('priority')}>
            {(Object.keys(TASK_PRIORITY_LABELS) as TaskPriority[]).map((priority) => (
              <option key={priority} value={priority}>
                {TASK_PRIORITY_LABELS[priority]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Descripción" error={errors.description?.message}>
        <Textarea {...register('description')} />
      </Field>
      <Button type="submit" loading={isSubmitting} size="sm">
        Crear tarea
      </Button>
    </form>
  );
}
