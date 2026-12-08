import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Button,
  Field,
  Input,
  Select,
} from '@/components/ui';
import { errorMessage } from '@/lib/utils';
import type { Profile } from '@/types/database';
import {
  BROKER_DOCUMENT_TYPES,
  BROKER_SPECIALTIES,
  type BrokerWithProfile,
} from '../types';
import { brokerSchema, type BrokerFormValues } from '../validation';

function defaultValues(
  broker?: BrokerWithProfile | null,
  availableProfiles: Profile[] = [],
): BrokerFormValues {
  return {
    user_id: broker?.user_id ?? availableProfiles[0]?.id ?? '',
    creci: broker?.creci ?? '',
    creci_state: broker?.creci_state ?? 'MS',
    specialties: (broker?.specialties ?? []) as BrokerFormValues['specialties'],
    status: broker?.status ?? 'active',
    hired_at: broker?.hired_at ?? null,
    documents: broker?.documents ?? [],
  };
}

/**
 * Formulario de alta/edición de corredor (Etapa 5).
 * Al editar, el usuario vinculado no cambia: la ficha pertenece a ese
 * usuario. Los documentos son metadatos (tipo, nombre y ruta en
 * Storage); no se sube ningún archivo desde aquí.
 */
export function BrokerForm({
  broker,
  availableProfiles,
  onSubmit,
  onCancel,
}: {
  broker?: BrokerWithProfile | null;
  /** Usuarios sin ficha de corredor (para el alta). Al editar se ignora. */
  availableProfiles: Profile[];
  onSubmit: (values: BrokerFormValues) => Promise<void>;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<BrokerFormValues>({
    resolver: zodResolver(brokerSchema),
    defaultValues: defaultValues(broker, availableProfiles),
  });
  const documents = useFieldArray({ control: form.control, name: 'documents' });
  const specialties = form.watch('specialties') ?? [];
  const isEditing = Boolean(broker);

  async function handleSubmit(values: BrokerFormValues) {
    setError(null);
    try {
      await onSubmit(values);
    } catch (submitError) {
      setError(errorMessage(submitError));
    }
  }

  return (
    <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4" noValidate>
      {error && <Alert variant="error">{error}</Alert>}

      {isEditing ? (
        <p className="text-sm text-slate-600">
          Corredor: <span className="font-medium text-slate-900">{broker?.full_name}</span> ·{' '}
          {broker?.email}
        </p>
      ) : (
        <Field
          label="Usuario *"
          error={form.formState.errors.user_id?.message}
          hint="El corredor es un usuario de la empresa con CRECI. Solo aparecen usuarios activos sin ficha de corredor."
        >
          <Select {...form.register('user_id')} disabled={availableProfiles.length === 0}>
            {availableProfiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.full_name} · {profile.email}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {availableProfiles.length === 0 && !isEditing && (
        <Alert variant="warning">
          No hay usuarios disponibles: todos los usuarios activos de la empresa ya tienen ficha de
          corredor. Crea o activa un usuario en «Usuarios y roles» primero.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-4">
        <Field label="CRECI * " error={form.formState.errors.creci?.message}>
          <Input placeholder="012345" {...form.register('creci')} />
        </Field>
        <Field label="UF del CRECI *" error={form.formState.errors.creci_state?.message}>
          <Input placeholder="MS" maxLength={2} {...form.register('creci_state')} />
        </Field>
      </div>

      <Field label="Especialidades" hint="Marca las áreas en las que trabaja el corredor.">
        <div className="flex flex-wrap gap-3">
          {BROKER_SPECIALTIES.map((specialty) => (
            <label key={specialty.value} className="flex items-center gap-1.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={specialties.includes(specialty.value)}
                onChange={(event) => {
                  const next = event.target.checked
                    ? [...specialties, specialty.value]
                    : specialties.filter((s) => s !== specialty.value);
                  form.setValue('specialties', next, { shouldValidate: true });
                }}
                className="h-4 w-4 accent-emerald-700"
              />
              {specialty.label}
            </label>
          ))}
        </div>
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field label="Estado" error={form.formState.errors.status?.message}>
          <Select {...form.register('status')}>
            <option value="active">Activo</option>
            <option value="inactive">Inactivo</option>
            <option value="suspended">Suspendido</option>
          </Select>
        </Field>
        <Field label="Fecha de contratación">
          <Input type="date" {...form.register('hired_at')} />
        </Field>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-slate-700">Documentos profesionales</span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              documents.append({ document_type: 'creci_card', file_name: '', storage_path: '' })
            }
          >
            Añadir documento
          </Button>
        </div>
        <p className="text-xs text-slate-500">
          Solo metadatos: tipo, nombre del archivo y su ruta en Supabase Storage. El archivo en sí
          no se guarda en la base de datos.
        </p>
        {documents.fields.map((field, index) => (
          <div
            key={field.id}
            className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
          >
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Tipo"
                error={form.formState.errors.documents?.[index]?.document_type?.message}
              >
                <Select {...form.register(`documents.${index}.document_type` as const)}>
                  {BROKER_DOCUMENT_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Nombre del archivo"
                error={form.formState.errors.documents?.[index]?.file_name?.message}
              >
                <Input
                  placeholder="creci-frente.pdf"
                  {...form.register(`documents.${index}.file_name` as const)}
                />
              </Field>
            </div>
            <Field
              label="Ruta en Storage"
              error={form.formState.errors.documents?.[index]?.storage_path?.message}
              hint="P. ej. <empresa>/brokers/<id>/creci-frente.pdf"
            >
              <Input
                placeholder="empresa/brokers/creci-frente.pdf"
                {...form.register(`documents.${index}.storage_path` as const)}
              />
            </Field>
            <div className="flex justify-end">
              <Button type="button" variant="ghost" size="sm" onClick={() => documents.remove(index)}>
                Quitar documento
              </Button>
            </div>
          </div>
        ))}
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={form.formState.isSubmitting}>
          {isEditing ? 'Guardar cambios' : 'Crear corredor'}
        </Button>
      </div>
    </form>
  );
}
