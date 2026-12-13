import { useNavigate, useParams } from 'react-router-dom';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input, Select, Textarea } from '@/components/ui';
import { errorMessage } from '@/lib/utils';
import { useCreateTemplate, useTemplate, useUpdateTemplate } from '../hooks';
import { templateFormSchema } from '../schemas';
import type { TemplateForm } from '../schemas';
import { extractVariables } from '../services/variables';
import {
  TEMPLATE_CATEGORY_LABELS,
  TEMPLATE_FIELD_TYPE_LABELS,
  TEMPLATE_LANGUAGE_LABELS,
  TEMPLATE_VARIABLES,
} from '../types';
import type { TemplateCategory, TemplateFieldType, TemplateLanguage } from '../types';

/**
 * Editor básico de modelo (Etapa 6).
 *
 * Editar um modelo existente cria uma NOVA versão (a anterior é
 * arquivada): os contratos já gerados não mudam. O editor mostra as
 * variáveis que a plataforma sabe preencher e as que detecta no
 * corpo; o texto legal é escrito por Victor ou seu assessor jurídico.
 */
export function TemplateFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const { data: template, isLoading: templateLoading } = useTemplate(companyId, id);
  const createMutation = useCreateTemplate(companyId ?? '');
  const updateMutation = useUpdateTemplate(companyId ?? '', id ?? '');

  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<TemplateForm>({
    resolver: zodResolver(templateFormSchema),
    values: template
      ? {
          name: template.name,
          category: template.category,
          language: template.language,
          body: template.body,
          fields_schema: template.fields_schema,
        }
      : {
          name: '',
          category: 'rent',
          language: 'es',
          body: '',
          fields_schema: [],
        },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'fields_schema' });
  const body = watch('body');
  const detectedVariables = extractVariables(body ?? '');
  const knownVariables = new Set(TEMPLATE_VARIABLES.map((variable) => variable.key));
  const error = createMutation.error ?? updateMutation.error;

  if (companyLoading || (isEdit && templateLoading)) {
    return <p className="text-sm text-slate-500">Carregando…</p>;
  }
  if (!company || !companyId) {
    return <Alert variant="warning">Você ainda não tem empresa. Crie uma empresa para gerenciar seus modelos de contrato.</Alert>;
  }
  if (isEdit && !template) {
    return <Alert variant="error">Modelo não encontrado ou não pertence à sua empresa.</Alert>;
  }

  const onSubmit = async (values: TemplateForm) => {
    const input = {
      name: values.name,
      category: values.category,
      body: values.body,
      fieldsSchema: values.fields_schema,
      language: values.language,
    };
    if (isEdit) {
      const updated = await updateMutation.mutateAsync(input);
      navigate(`/plantillas/${updated.id}/editar`);
    } else {
      await createMutation.mutateAsync(input);
      navigate('/plantillas');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {isEdit ? 'Editar modelo' : 'Novo modelo'}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {isEdit
            ? `Ao salvar, é criada a versão ${template ? template.version + 1 : ''} e a anterior é arquivada; os contratos já gerados não mudam.`
            : 'O corpo usa marcadores {{campo}} que a plataforma preenche com dados reais do sistema.'}
        </p>
      </div>

      <Alert variant="warning" title="O texto legal é fornecido por Victor ou seu assessor jurídico">
        Esta tela apenas estrutura o modelo. A plataforma nunca redige cláusulas: escreva
        aqui apenas o texto que seu assessor tiver aprovado.
      </Alert>

      {error && <Alert variant="error">{errorMessage(error)}</Alert>}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <Card>
          <CardHeader title="Dados do modelo" />
          <CardBody className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome" error={errors.name?.message}>
                <Input {...register('name')} placeholder="Contrato de locação" />
              </Field>
              <Field label="Categoria" error={errors.category?.message}>
                <Select {...register('category')}>
                  {(Object.keys(TEMPLATE_CATEGORY_LABELS) as TemplateCategory[]).map((category) => (
                    <option key={category} value={category}>
                      {TEMPLATE_CATEGORY_LABELS[category]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field
              label="Idioma do documento"
              hint="O PDF é gerado neste idioma. Victor deve confirmar o idioma de cada modelo com seu assessor jurídico."
              error={errors.language?.message}
            >
              <Select {...register('language')}>
                {(Object.keys(TEMPLATE_LANGUAGE_LABELS) as TemplateLanguage[]).map((language) => (
                  <option key={language} value={language}>
                    {TEMPLATE_LANGUAGE_LABELS[language]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Corpo do modelo"
              hint="Use marcadores como {{inquilino_nombre}}, {{inmueble_direccion}} ou {{valor_alquiler}}. Eles só são preenchidos com dados reais do sistema."
              error={errors.body?.message}
            >
              <Textarea {...register('body')} rows={14} className="font-mono" />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Variáveis detectadas no corpo"
            subtitle="A plataforma sabe preencher estas variáveis com dados reais. As desconhecidas ficarão visíveis como marcadores se não forem definidas como campos editáveis."
          />
          <CardBody>
            {detectedVariables.length === 0 ? (
              <p className="text-sm text-slate-500">
                O corpo ainda não usa marcadores. Adicione variáveis como {'{{inquilino_nombre}}'}.
              </p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {detectedVariables.map((key) => (
                  <li
                    key={key}
                    className={
                      knownVariables.has(key)
                        ? 'rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800'
                        : 'rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800'
                    }
                    title={
                      knownVariables.has(key)
                        ? TEMPLATE_VARIABLES.find((v) => v.key === key)?.description
                        : 'Variável desconhecida: defina-a como campo editável ou o documento a deixará visível.'
                    }
                  >
                    {`{{${key}}}`}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Campos editáveis"
            subtitle="Campos que o gerador pedirá ao usuário (datas, valores, prazos). Os dados de cliente, proprietário e imóvel são preenchidos automaticamente."
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => append({ key: '', label: '', type: 'text', required: false })}
              >
                Adicionar campo
              </Button>
            }
          />
          <CardBody className="space-y-4">
            {errors.fields_schema?.message && (
              <Alert variant="error">{errors.fields_schema.message}</Alert>
            )}
            {fields.length === 0 && (
              <p className="text-sm text-slate-500">
                Sem campos editáveis: o gerador só preencherá os dados do sistema.
              </p>
            )}
            {fields.map((field, index) => (
              <div key={field.id} className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Chave" error={errors.fields_schema?.[index]?.key?.message}>
                  <Input
                    {...register(`fields_schema.${index}.key`)}
                    placeholder="valor_alquiler"
                    className="font-mono"
                  />
                </Field>
                <Field label="Rótulo" error={errors.fields_schema?.[index]?.label?.message}>
                  <Input {...register(`fields_schema.${index}.label`)} placeholder="Valor do aluguel (R$)" />
                </Field>
                <Field label="Tipo">
                  <Select {...register(`fields_schema.${index}.type`)}>
                    {(Object.keys(TEMPLATE_FIELD_TYPE_LABELS) as TemplateFieldType[]).map((type) => (
                      <option key={type} value={type}>
                        {TEMPLATE_FIELD_TYPE_LABELS[type]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Obrigatório">
                  <label className="flex items-center gap-2 pt-2 text-sm text-slate-700">
                    <input type="checkbox" {...register(`fields_schema.${index}.required`)} />
                    Campo obrigatório
                  </label>
                </Field>
                <div className="sm:col-span-2 lg:col-span-4">
                  <Button type="button" variant="ghost" size="sm" onClick={() => remove(index)}>
                    Remover campo
                  </Button>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={isSubmitting || createMutation.isPending || updateMutation.isPending}>
            {isEdit ? 'Salvar como nova versão' : 'Criar modelo'}
          </Button>
          <Button type="button" variant="secondary" onClick={() => navigate('/plantillas')}>
            Cancelar
          </Button>
        </div>
      </form>
    </div>
  );
}
