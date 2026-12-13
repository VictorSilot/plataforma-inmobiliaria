import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input, Select, Textarea } from '@/components/ui';
import { RequireRole } from '@/components/guards';
import { InspectionItemsEditor } from '../components/InspectionItemsEditor';
import {
  createInspection,
  getInspectionWithItems,
  listInspectionOptions,
  saveInspectionItems,
  updateInspection,
} from '../services/inspections';
import { INSPECTION_STATUS_LABELS, INSPECTION_TYPE_LABELS } from '../types';
import { inspectionSchema, type InspectionFormValues } from '../validation';

/**
 * Formulário de vistoria (Etapa 8): criar e editar.
 *
 * A vistoria se vincula a uma locação (que define o imóvel) ou, se é
 * periódica e não tem locação, diretamente a um imóvel. O
 * checklist é editado item por item com ambiente, elemento, estado,
 * descrição e fotos; o modelo base é um exemplo editável.
 *
 * As fotos novas são enviadas ao salvar: se Storage não está disponível
 * ficam como `pendiente/<arquivo>` e é preciso enviá-las novamente.
 */

function toDatetimeLocal(iso: string): string {
  return format(new Date(iso), "yyyy-MM-dd'T'HH:mm");
}

function nowDatetimeLocal(): string {
  return format(new Date(), "yyyy-MM-dd'T'HH:mm");
}

export function InspectionFormPage() {
  const { companyId } = useCurrentCompany();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingFiles, setPendingFiles] = useState<Map<string, File[]>>(new Map());

  const optionsQuery = useQuery({
    queryKey: ['company', companyId, 'inspection-options'],
    queryFn: () => listInspectionOptions(companyId as string),
    enabled: Boolean(companyId),
  });
  const options = optionsQuery.data;

  const existingQuery = useQuery({
    queryKey: ['company', companyId, 'inspection', id],
    queryFn: () => getInspectionWithItems(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });

  const form = useForm<InspectionFormValues>({
    resolver: zodResolver(inspectionSchema),
    defaultValues: {
      property_id: '',
      rental_contract_id: null,
      type: 'entry',
      inspector_id: null,
      inspection_date: nowDatetimeLocal(),
      status: 'scheduled',
      general_notes: '',
      items: [],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'items',
  });

  const existing = existingQuery.data;
  useEffect(() => {
    if (!existing) return;
    form.reset({
      property_id: existing.property_id,
      rental_contract_id: existing.rental_contract_id,
      type: existing.type,
      inspector_id: existing.inspector_id,
      inspection_date: toDatetimeLocal(existing.inspection_date),
      status: existing.status,
      general_notes: existing.general_notes ?? '',
      items: existing.items.map((item) => ({
        id: item.id,
        room: item.room,
        element: item.element,
        condition: item.condition,
        description: item.description,
        comparison_note: item.comparison_note,
        photo_storage_paths: item.photo_storage_paths,
      })),
    });
  }, [existing, form]);

  const selectedRentalId = form.watch('rental_contract_id');
  useEffect(() => {
    if (!selectedRentalId || !options) return;
    const rental = options.rentals.find((r) => r.id === selectedRentalId);
    if (rental && form.getValues('property_id') !== rental.property_id) {
      form.setValue('property_id', rental.property_id);
    }
  }, [selectedRentalId, options, form]);

  function addFiles(fieldId: string, files: FileList | null) {
    if (!files || files.length === 0) return;
    setPendingFiles((current) => {
      const next = new Map(current);
      const previous = next.get(fieldId) ?? [];
      const merged = [...previous];
      for (const file of Array.from(files)) {
        if (!merged.some((f) => f.name === file.name)) merged.push(file);
      }
      next.set(fieldId, merged);
      return next;
    });
  }

  function removePendingFile(fieldId: string, fileName: string) {
    setPendingFiles((current) => {
      const next = new Map(current);
      next.set(fieldId, (next.get(fieldId) ?? []).filter((f) => f.name !== fileName));
      return next;
    });
  }

  async function onSubmit(values: InspectionFormValues) {
    if (!companyId) return;
    setSubmitError(null);
    try {
      const inspection = isEdit
        ? await updateInspection(companyId, id as string, values)
        : await createInspection(companyId, values);
      // As fotos pendentes se salvam por id de campo; o serviço
      // as espera por índice do item no formulário.
      const pendingByIndex = new Map<number, File[]>();
      fields.forEach((field, index) => {
        const files = pendingFiles.get(field.id);
        if (files && files.length > 0) pendingByIndex.set(index, files);
      });
      await saveInspectionItems(companyId, inspection.id, values.items, pendingByIndex);
      await queryClient.invalidateQueries({ queryKey: ['company', companyId, 'inspections'] });
      await queryClient.invalidateQueries({ queryKey: ['company', companyId, 'inspection', inspection.id] });
      navigate(`/vistorias/${inspection.id}`);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Não foi possível salvar a vistoria.');
    }
  }

  if (isEdit && existingQuery.isLoading) {
    return <p className="text-slate-600">Carregando vistoria…</p>;
  }
  if (isEdit && !existing) {
    return <Alert variant="error">A vistoria não existe ou não pertence a esta empresa.</Alert>;
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {isEdit ? 'Editar vistoria' : 'Nova vistoria'}
          </h1>
          <p className="text-slate-600">
            Vistoria de entrada, saída ou periódica, com checklist por ambiente e fotos por item.
          </p>
        </div>

        {optionsQuery.isError && (
          <Alert variant="error">Não foi possível carregar os dados para o formulário.</Alert>
        )}

        <Card>
          <CardHeader
            title="Dados da vistoria"
            subtitle="A locação define o imóvel. Uma vistoria periódica pode ir sem locação, diretamente ao imóvel."
          />
          <CardBody>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              {submitError && <Alert variant="error">{submitError}</Alert>}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Locação (opcional)" error={form.formState.errors.rental_contract_id?.message}>
                  <Select
                    {...form.register('rental_contract_id', {
                      setValueAs: (value: string) => (value === '' ? null : value),
                    })}
                    disabled={!options}
                  >
                    <option value="">Sem locação (periódica)</option>
                    {options?.rentals.map((rental) => (
                      <option key={rental.id} value={rental.id}>
                        {rental.property_code} — {rental.property_title}
                        {rental.tenant_name ? ` · ${rental.tenant_name}` : ''} ({rental.status})
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Imóvel" error={form.formState.errors.property_id?.message}>
                  <Select {...form.register('property_id')} disabled={!options}>
                    <option value="">Selecione…</option>
                    {options?.properties.map((property) => (
                      <option key={property.id} value={property.id}>
                        {property.code} — {property.title}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Tipo" error={form.formState.errors.type?.message}>
                  <Select {...form.register('type')}>
                    {Object.entries(INSPECTION_TYPE_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Inspetor (opcional)" error={form.formState.errors.inspector_id?.message}>
                  <Select
                    {...form.register('inspector_id', {
                      setValueAs: (value: string) => (value === '' ? null : value),
                    })}
                    disabled={!options}
                  >
                    <option value="">Sem inspetor atribuído</option>
                    {options?.inspectors.map((inspector) => (
                      <option key={inspector.id} value={inspector.id}>
                        {inspector.full_name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Data e hora" error={form.formState.errors.inspection_date?.message}>
                  <Input type="datetime-local" {...form.register('inspection_date')} />
                </Field>
                <Field label="Estado" error={form.formState.errors.status?.message}>
                  <Select {...form.register('status')}>
                    {Object.entries(INSPECTION_STATUS_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Observações gerais" error={form.formState.errors.general_notes?.message}>
                    <Textarea
                      rows={3}
                      placeholder="Observações gerais da vistoria (opcional)"
                      {...form.register('general_notes')}
                    />
                  </Field>
                </div>
              </div>

              <InspectionItemsEditor
                fields={fields}
                append={append}
                remove={remove}
                register={form.register}
                errors={form.formState.errors}
                type={form.watch('type')}
                pendingFiles={pendingFiles}
                onAddFiles={addFiles}
                onRemovePendingFile={removePendingFile}
              />

              <div className="flex flex-wrap gap-2">
                <Button type="submit" loading={form.formState.isSubmitting}>
                  {isEdit ? 'Salvar alterações' : 'Criar vistoria'}
                </Button>
                <Button type="button" variant="secondary" onClick={() => navigate(isEdit ? `/vistorias/${id}` : '/vistorias')}>
                  Cancelar
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
