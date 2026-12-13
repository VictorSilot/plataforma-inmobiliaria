import { useEffect } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { CAPTURE_EXCLUSIVITY_LABELS } from '../types';
import { listProperties, listBrokerUsers, listOwners } from '../services/properties';
import { captureFormSchema, type CaptureFormValues } from '../services/schemas';

/**
 * Formulário de nova captação.
 *
 * NOTA — corretor captador: a tabela `brokers` não existe até a Etapa 5
 * (migração 005) e `captures.broker_id` é um uuid sem FK. O seletor
 * lista os usuários da empresa com o perfil `corredor` (profiles) e
 * salva seu id em `captures.broker_id`. Quando a Etapa 5 criar `brokers`,
 * esses valores deverão ser migrados para `brokers.id`.
 */
export function CaptureForm({
  companyId,
  open,
  onClose,
  onSubmit,
  isSubmitting,
}: {
  companyId: string;
  open: boolean;
  onClose: () => void;
  onSubmit: (values: CaptureFormValues) => void;
  isSubmitting: boolean;
}) {
  const form = useForm<CaptureFormValues>({
    // Ver PropertyFormPage: z.coerce.number() tem entrada string e
    // saída number; o resolver é tipado com o tipo de saída.
    resolver: zodResolver(captureFormSchema) as unknown as Resolver<CaptureFormValues>,
    defaultValues: {
      property_id: '',
      broker_id: '',
      owner_id: '',
      capture_date: new Date().toISOString().slice(0, 10),
      start_date: '',
      end_date: '',
      exclusivity: 'non_exclusive',
      commission_percent: null,
      terms: '',
    },
  });

  const propertiesQuery = useQuery({
    queryKey: ['properties', companyId],
    queryFn: () => listProperties(companyId),
    enabled: open,
  });
  const brokersQuery = useQuery({
    queryKey: ['properties', companyId, 'brokers'],
    queryFn: () => listBrokerUsers(companyId),
    enabled: open,
  });
  const ownersQuery = useQuery({
    queryKey: ['contacts', companyId, 'owners'],
    queryFn: () => listOwners(companyId),
    enabled: open,
  });

  const selectedPropertyId = form.watch('property_id');
  const properties = propertiesQuery.data ?? [];

  // Ao escolher o imóvel, o proprietário é preenchido com o do imóvel.
  useEffect(() => {
    if (!selectedPropertyId) return;
    const property = properties.find((p) => p.id === selectedPropertyId);
    if (property?.owner_id) form.setValue('owner_id', property.owner_id);
  }, [selectedPropertyId, properties, form]);

  const errors = form.formState.errors;

  return (
    <Modal open={open} title="Nova captação" onClose={onClose}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-4"
        noValidate
      >
        <Field label="Imóvel *" error={errors.property_id?.message}>
          <Select {...form.register('property_id')}>
            <option value="">Selecione o imóvel…</option>
            {properties.map((property) => (
              <option key={property.id} value={property.id}>
                {property.code} — {property.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Corretor captador *"
          hint="Usuários da empresa com o perfil corretor. A tabela de corretores (brokers) chega na Etapa 5."
          error={errors.broker_id?.message}
        >
          <Select {...form.register('broker_id')}>
            <option value="">Selecione o corretor…</option>
            {(brokersQuery.data ?? []).map((broker) => (
              <option key={broker.id} value={broker.id}>
                {broker.full_name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Proprietário que autoriza *"
          hint="O imóvel deve ter proprietário cadastrado para criar a captação."
          error={errors.owner_id?.message}
        >
          <Select {...form.register('owner_id')}>
            <option value="">Selecione o proprietário…</option>
            {(ownersQuery.data ?? []).map((owner) => (
              <option key={owner.id} value={owner.id}>
                {owner.full_name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Data da captação *" error={errors.capture_date?.message}>
            <Input type="date" {...form.register('capture_date')} />
          </Field>
          <Field label="Vigência a partir de">
            <Input type="date" {...form.register('start_date')} />
          </Field>
          <Field label="Vigência até" error={errors.end_date?.message}>
            <Input type="date" {...form.register('end_date')} />
          </Field>
        </div>
        <Field label="Exclusividade">
          <Select {...form.register('exclusivity')}>
            {Object.entries(CAPTURE_EXCLUSIVITY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Comissão combinada (%)"
          hint="Sem valor padrão: é definida pela empresa por captação. Vazio = ainda não combinada."
          error={errors.commission_percent?.message}
        >
          <Input
            type="number"
            min={0}
            max={100}
            step="0.01"
            placeholder="Não combinada"
            {...form.register('commission_percent')}
          />
        </Field>
        <Field label="Termos da captação">
          <Textarea {...form.register('terms')} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={isSubmitting}>
            Criar captação
          </Button>
        </div>
      </form>
    </Modal>
  );
}
