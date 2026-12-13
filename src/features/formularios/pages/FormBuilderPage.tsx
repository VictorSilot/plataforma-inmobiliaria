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
 * Construtor de formulários (Etapa 16, com sessão).
 *
 * Cria ou edita a definição de um formulário público: tipo, título,
 * descrição, validade, ativo/inativo e os campos (tipo, rótulo,
 * obrigatório, opções para listas). Ao salvar, o formulário fica
 * disponível no seu link público /formularios/<token> se estiver ativo.
 * Editar os campos não altera os envios já recebidos: cada envio
 * guarda suas próprias respostas.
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

  // Ao carregar um formulário existente, preencher o construtor.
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
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o formulário.');
    }
  }

  if (!isNew && formQuery.isLoading) {
    return <p className="text-sm text-slate-500">Carregando formulário…</p>;
  }
  if (!isNew && !existing) {
    return <Alert variant="error">O formulário não existe ou não pertence à sua empresa.</Alert>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {isNew ? 'Novo formulário público' : `Editar: ${existing?.title ?? ''}`}
        </h1>
        <p className="text-slate-600">
          {isNew
            ? 'Defina o formulário que você compartilhará com o cliente por link público.'
            : 'As alterações não afetam os envios já recebidos.'}
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
        <Card>
          <CardHeader title="Dados do formulário" />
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
              <Field label="Validade (opcional)" error={errors.expires_at?.message}>
                <Input type="date" {...register('expires_at')} />
              </Field>
            </div>
            <Field label="Título" error={errors.title?.message}>
              <Input {...register('title')} placeholder="Formulário de candidato a aluguel" />
            </Field>
            <Field label="Descrição (o cliente a vê)" error={errors.description?.message}>
              <Textarea
                {...register('description')}
                placeholder="Conte ao cliente quais dados são necessários e para quê."
              />
            </Field>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                {...register('is_active')}
                className="h-4 w-4 accent-emerald-700"
              />
              Ativo (visível ao público)
            </label>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Campos do formulário"
            subtitle="Os campos obrigatórios bloqueiam o envio se vierem vazios. Os do tipo arquivo pedem para anexar um documento."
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
            {isNew ? 'Criar formulário' : 'Salvar alterações'}
          </Button>
          <Button variant="secondary" onClick={() => navigate('/formularios')}>
            Cancelar
          </Button>
        </div>
      </form>
    </div>
  );
}
