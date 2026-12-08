import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input, Select, Textarea } from '@/components/ui';
import { FORM_TYPE_LABELS, type FormType } from '../types';
import {
  useAdminPublicForm,
  useCreatePublicForm,
  useUpdatePublicForm,
} from '../hooks';
import { publicFormSchema, type PublicFormFormValues } from '../services/schemas';
import { FormFieldsEditor } from '../components/FormFieldsEditor';

/**
 * Constructor de formularios (Etapa 16, con sesión).
 *
 * Crea o edita la definición de un formulario público: tipo, título,
 * descripción, caducidad, activo/inactivo y los campos (tipo, etiqueta,
 * obligatorio, opciones para listas). Al guardar, el formulario queda
 * disponible en su enlace público /formularios/<token> si está activo.
 * Editar los campos no cambia los envíos ya recibidos: cada envío
 * guarda sus propias respuestas.
 */
export function FormBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === undefined;
  const navigate = useNavigate();
  const { companyId } = useCurrentCompany();
  const { user } = useCurrentUser();
  const [error, setError] = useState<string | null>(null);

  const formQuery = useAdminPublicForm(companyId, isNew ? undefined : id);
  const existing = formQuery.data ?? null;

  const createMutation = useCreatePublicForm(companyId, user?.id ?? null);
  const updateMutation = useUpdatePublicForm(companyId);

  const rhf = useForm<PublicFormFormValues>({
    resolver: zodResolver(publicFormSchema),
    defaultValues: {
      type: 'rental_candidate',
      title: '',
      description: '',
      expires_at: '',
      is_active: true,
      fields_schema: [],
    },
  });
  const { register, handleSubmit, reset, setValue, watch, formState: { errors } } = rhf;
  const fields = watch('fields_schema');

  // Al cargar un formulario existente, rellenar el constructor.
  useEffect(() => {
    if (existing) {
      reset({
        type: existing.type,
        title: existing.title,
        description: existing.description ?? '',
        expires_at: existing.expires_at ? existing.expires_at.slice(0, 10) : '',
        is_active: existing.is_active,
        fields_schema: existing.fields_schema,
      });
    }
  }, [existing, reset]);

  async function onSubmit(values: PublicFormFormValues) {
    setError(null);
    try {
      const input: PublicFormFormValues = {
        ...values,
        expires_at: values.expires_at || '',
      };
      if (isNew) {
        await createMutation.mutateAsync(input);
      } else {
        await updateMutation.mutateAsync({ formId: id as string, input });
      }
      navigate('/formularios');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el formulario.');
    }
  }

  if (!isNew && formQuery.isLoading) {
    return <p className="text-sm text-slate-500">Cargando formulario…</p>;
  }
  if (!isNew && !existing) {
    return <Alert variant="error">El formulario no existe o no pertenece a tu empresa.</Alert>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {isNew ? 'Nuevo formulario público' : `Editar: ${existing?.title ?? ''}`}
        </h1>
        <p className="text-slate-600">
          {isNew
            ? 'Define el formulario que compartirás con el cliente por enlace público.'
            : 'Los cambios no afectan a los envíos ya recibidos.'}
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
        <Card>
          <CardHeader title="Datos del formulario" />
          <CardBody className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Tipo" error={errors.type?.message}>
                <Select {...register('type')}>
                  {(Object.keys(FORM_TYPE_LABELS) as FormType[]).map((type) => (
                    <option key={type} value={type}>
                      {FORM_TYPE_LABELS[type]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Caducidad (opcional)" error={errors.expires_at?.message}>
                <Input type="date" {...register('expires_at')} />
              </Field>
            </div>
            <Field label="Título" error={errors.title?.message}>
              <Input {...register('title')} placeholder="Formulario de candidato a alquiler" />
            </Field>
            <Field label="Descripción (la ve el cliente)" error={errors.description?.message}>
              <Textarea
                {...register('description')}
                placeholder="Cuéntale al cliente qué datos necesita y para qué."
              />
            </Field>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                {...register('is_active')}
                className="h-4 w-4 accent-emerald-700"
              />
              Activo (visible en público)
            </label>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Campos del formulario"
            subtitle="Los campos obligatorios bloquean el envío si vienen vacíos. Los de tipo archivo piden adjuntar un documento."
          />
          <CardBody>
            <FormFieldsEditor
              fields={fields}
              onChange={(next) => setValue('fields_schema', next, { shouldValidate: true })}
            />
            {errors.fields_schema && (
              <p role="alert" className="mt-2 text-xs font-medium text-red-700">
                {errors.fields_schema.message as string}
              </p>
            )}
          </CardBody>
        </Card>

        <div className="flex flex-wrap gap-3">
          <Button
            type="submit"
            loading={createMutation.isPending || updateMutation.isPending}
          >
            {isNew ? 'Crear formulario' : 'Guardar cambios'}
          </Button>
          <Button variant="secondary" onClick={() => navigate('/formularios')}>
            Cancelar
          </Button>
        </div>
      </form>
    </div>
  );
}
