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
 * Formulário de cadastro/edição de corretor (Etapa 5).
 * Ao editar, o usuário vinculado não muda: a ficha pertence a esse
 * usuário. Os documentos são metadados (tipo, nome e caminho no
 * Storage); nenhum arquivo é enviado daqui.
 */
export function BrokerForm({
  broker,
  availableProfiles,
  onSubmit,
  onCancel,
}: {
  broker?: BrokerWithProfile | null;
  /** Usuários sem ficha de corretor (para o cadastro). Ao editar, é ignorado. */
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
          Corretor: <span className="font-medium text-slate-900">{broker?.full_name}</span> ·{' '}
          {broker?.email}
        </p>
      ) : (
        <Field
          label="Usuário *"
          error={form.formState.errors.user_id?.message}
          hint="O corretor é um usuário da empresa com CRECI. Só aparecem usuários ativos sem ficha de corretor."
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
          Não há usuários disponíveis: todos os usuários ativos da empresa já têm ficha de
          corretor. Crie ou ative um usuário em «Usuários e perfis» primeiro.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-4">
        <Field label="CRECI * " error={form.formState.errors.creci?.message}>
          <Input placeholder="012345" {...form.register('creci')} />
        </Field>
        <Field label="UF do CRECI *" error={form.formState.errors.creci_state?.message}>
          <Input placeholder="MS" maxLength={2} {...form.register('creci_state')} />
        </Field>
      </div>

      <Field label="Especialidades" hint="Marque as áreas em que o corretor trabalha.">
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
        <Field label="Status" error={form.formState.errors.status?.message}>
          <Select {...form.register('status')}>
            <option value="active">Ativo</option>
            <option value="inactive">Inativo</option>
            <option value="suspended">Suspenso</option>
          </Select>
        </Field>
        <Field label="Data de contratação">
          <Input type="date" {...form.register('hired_at')} />
        </Field>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-slate-700">Documentos profissionais</span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              documents.append({ document_type: 'creci_card', file_name: '', storage_path: '' })
            }
          >
            Adicionar documento
          </Button>
        </div>
        <p className="text-xs text-slate-500">
          Apenas metadados: tipo, nome do arquivo e seu caminho no Supabase Storage. O arquivo em si
          não é salvo no banco de dados.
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
                label="Nome do arquivo"
                error={form.formState.errors.documents?.[index]?.file_name?.message}
              >
                <Input
                  placeholder="creci-frente.pdf"
                  {...form.register(`documents.${index}.file_name` as const)}
                />
              </Field>
            </div>
            <Field
              label="Caminho no Storage"
              error={form.formState.errors.documents?.[index]?.storage_path?.message}
              hint="Ex.: <empresa>/brokers/<id>/creci-frente.pdf"
            >
              <Input
                placeholder="empresa/brokers/creci-frente.pdf"
                {...form.register(`documents.${index}.storage_path` as const)}
              />
            </Field>
            <div className="flex justify-end">
              <Button type="button" variant="ghost" size="sm" onClick={() => documents.remove(index)}>
                Remover documento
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
          {isEditing ? 'Salvar alterações' : 'Criar corretor'}
        </Button>
      </div>
    </form>
  );
}
