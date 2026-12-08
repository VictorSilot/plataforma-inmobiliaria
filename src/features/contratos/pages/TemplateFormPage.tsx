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
 * Editor básico de plantilla (Etapa 6).
 *
 * Editar una plantilla existente crea una NUEVA versión (la anterior se
 * archiva): los contratos ya generados no cambian. El editor muestra las
 * variables que la plataforma sabe rellenar y las que detecta en el
 * cuerpo; el texto legal lo escribe Victor o su asesor jurídico.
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
    return <p className="text-sm text-slate-500">Cargando…</p>;
  }
  if (!company || !companyId) {
    return <Alert variant="warning">No tienes empresa todavía. Crea una empresa para gestionar tus plantillas de contrato.</Alert>;
  }
  if (isEdit && !template) {
    return <Alert variant="error">Plantilla no encontrada o no pertenece a tu empresa.</Alert>;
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
          {isEdit ? 'Editar plantilla' : 'Nueva plantilla'}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {isEdit
            ? `Al guardar se crea la versión ${template ? template.version + 1 : ''} y la anterior se archiva; los contratos ya generados no cambian.`
            : 'El cuerpo usa marcadores {{campo}} que la plataforma rellena con datos reales del sistema.'}
        </p>
      </div>

      <Alert variant="warning" title="El texto legal lo aporta Victor o su asesor jurídico">
        Esta pantalla solo estructura la plantilla. La plataforma nunca redacta cláusulas: escribe
        aquí únicamente el texto que tu asesor haya aprobado.
      </Alert>

      {error && <Alert variant="error">{errorMessage(error)}</Alert>}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <Card>
          <CardHeader title="Datos de la plantilla" />
          <CardBody className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre" error={errors.name?.message}>
                <Input {...register('name')} placeholder="Contrato de alquiler" />
              </Field>
              <Field label="Categoría" error={errors.category?.message}>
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
              label="Idioma del documento"
              hint="El PDF se genera en este idioma. Victor debe confirmar el idioma de cada plantilla con su asesor jurídico."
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
              label="Cuerpo de la plantilla"
              hint="Usa marcadores como {{inquilino_nombre}}, {{inmueble_direccion}} o {{valor_alquiler}}. Solo se rellenan con datos reales del sistema."
              error={errors.body?.message}
            >
              <Textarea {...register('body')} rows={14} className="font-mono" />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Variables detectadas en el cuerpo"
            subtitle="La plataforma sabe rellenar estas variables con datos reales. Las desconocidas quedarán visibles como marcadores si no se definen como campos editables."
          />
          <CardBody>
            {detectedVariables.length === 0 ? (
              <p className="text-sm text-slate-500">
                El cuerpo todavía no usa marcadores. Añade variables como {'{{inquilino_nombre}}'}.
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
                        : 'Variable desconocida: defínela como campo editable o el documento la dejará visible.'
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
            title="Campos editables"
            subtitle="Campos que el generador pedirá al usuario (fechas, valores, plazos). Los datos de cliente, propietario e inmueble se rellenan solos."
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => append({ key: '', label: '', type: 'text', required: false })}
              >
                Añadir campo
              </Button>
            }
          />
          <CardBody className="space-y-4">
            {errors.fields_schema?.message && (
              <Alert variant="error">{errors.fields_schema.message}</Alert>
            )}
            {fields.length === 0 && (
              <p className="text-sm text-slate-500">
                Sin campos editables: el generador solo rellenará los datos del sistema.
              </p>
            )}
            {fields.map((field, index) => (
              <div key={field.id} className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Clave" error={errors.fields_schema?.[index]?.key?.message}>
                  <Input
                    {...register(`fields_schema.${index}.key`)}
                    placeholder="valor_alquiler"
                    className="font-mono"
                  />
                </Field>
                <Field label="Etiqueta" error={errors.fields_schema?.[index]?.label?.message}>
                  <Input {...register(`fields_schema.${index}.label`)} placeholder="Valor del alquiler (R$)" />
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
                <Field label="Obligatorio">
                  <label className="flex items-center gap-2 pt-2 text-sm text-slate-700">
                    <input type="checkbox" {...register(`fields_schema.${index}.required`)} />
                    Campo obligatorio
                  </label>
                </Field>
                <div className="sm:col-span-2 lg:col-span-4">
                  <Button type="button" variant="ghost" size="sm" onClick={() => remove(index)}>
                    Quitar campo
                  </Button>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={isSubmitting || createMutation.isPending || updateMutation.isPending}>
            {isEdit ? 'Guardar como nueva versión' : 'Crear plantilla'}
          </Button>
          <Button type="button" variant="secondary" onClick={() => navigate('/plantillas')}>
            Cancelar
          </Button>
        </div>
      </form>
    </div>
  );
}
