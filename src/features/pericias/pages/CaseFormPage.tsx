import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Button, Card, CardBody, Field, Input, Select, Textarea } from '@/components/ui';
import { errorMessage } from '@/lib/utils';
import {
  useCaseContacts,
  useCaseExperts,
  useCreateJudicialCase,
  useJudicialCase,
  useUpdateJudicialCase,
} from '../hooks';
import { judicialCaseFormSchema, type JudicialCaseForm } from '../schemas';
import { FINANCIAL_STATUS_LABELS } from '../types';

/**
 * Formulario de expediente judicial (alta y edición).
 *
 * Los honorarios son solo los valores que el usuario introduce: no hay
 * cálculo ni valor por defecto. Las partes y los abogados se eligen
 * entre los contactos reales de la empresa; el perito, entre los
 * corredores activos.
 */
/** Convierte una cadena vacía en null (los campos anulables del esquema). */
const emptyToNull = (value: string) => (value === '' ? null : value);

export function CaseFormPage() {
  const { company, companyId } = useCurrentCompany();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const { data: existingCase, isLoading: caseLoading } = useJudicialCase(companyId, id);
  const { data: contacts } = useCaseContacts(companyId);
  const { data: experts } = useCaseExperts(companyId);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<JudicialCaseForm>({
    resolver: zodResolver(judicialCaseFormSchema),
    defaultValues: {
      case_number: '',
      court: null,
      vara: null,
      comarca: null,
      plaintiff_id: null,
      defendant_id: null,
      plaintiff_lawyer_id: null,
      defendant_lawyer_id: null,
      expert_id: null,
      appointment_date: null,
      object: '',
      fees_value: null,
      fees_status: null,
    },
  });

  useEffect(() => {
    if (existingCase) {
      reset({
        case_number: existingCase.case_number,
        court: existingCase.court,
        vara: existingCase.vara,
        comarca: existingCase.comarca,
        plaintiff_id: existingCase.plaintiff_id,
        defendant_id: existingCase.defendant_id,
        plaintiff_lawyer_id: existingCase.plaintiff_lawyer_id,
        defendant_lawyer_id: existingCase.defendant_lawyer_id,
        expert_id: existingCase.expert_id,
        appointment_date: existingCase.appointment_date,
        object: existingCase.object,
        fees_value: existingCase.fees_value,
        fees_status: existingCase.fees_status,
      });
    }
  }, [existingCase, reset]);

  const createMutation = useCreateJudicialCase(companyId as string);
  const updateMutation = useUpdateJudicialCase(companyId as string, id as string);
  const mutation = isEdit ? updateMutation : createMutation;

  if (!company || !companyId) {
    return (
      <Alert variant="warning">
        No tienes empresa todavía. Crea una empresa para gestionar tus pericias judiciales.
      </Alert>
    );
  }
  if (isEdit && caseLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (isEdit && !existingCase) {
    return <Alert variant="error">Expediente no encontrado.</Alert>;
  }

  const onSubmit = async (values: JudicialCaseForm) => {
    try {
      if (isEdit) {
        await updateMutation.mutateAsync(values);
        navigate(`/pericias/${id}`);
      } else {
        const created = await createMutation.mutateAsync(values);
        navigate(`/pericias/${created.id}`);
      }
    } catch {
      // El error se muestra debajo del formulario.
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {isEdit ? 'Editar expediente' : 'Nuevo expediente'}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Expediente de pericia vinculado a un proceso judicial. Los datos del proceso los
          introduces tú; la plataforma no los inventa.
        </p>
      </div>

      <Card>
        <CardBody>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Número del proceso" error={errors.case_number?.message}>
                <Input {...register('case_number')} placeholder="0001234-56.2026.8.12.0001" />
              </Field>
              <Field label="Fecha de nombramiento" error={errors.appointment_date?.message}>
                <Input
                  type="date"
                  {...register('appointment_date', { setValueAs: emptyToNull })}
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Tribunal" error={errors.court?.message}>
                <Input
                  {...register('court', { setValueAs: emptyToNull })}
                  placeholder="Tribunal de Justiça…"
                />
              </Field>
              <Field label="Vara" error={errors.vara?.message}>
                <Input
                  {...register('vara', { setValueAs: emptyToNull })}
                  placeholder="1ª Vara Cível"
                />
              </Field>
              <Field label="Comarca" error={errors.comarca?.message}>
                <Input
                  {...register('comarca', { setValueAs: emptyToNull })}
                  placeholder="Campo Grande - MS"
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Demandante" error={errors.plaintiff_id?.message}>
                <Select {...register('plaintiff_id', { setValueAs: emptyToNull })}>
                  <option value="">Sin demandante registrado</option>
                  {(contacts ?? []).map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.full_name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Demandado" error={errors.defendant_id?.message}>
                <Select {...register('defendant_id', { setValueAs: emptyToNull })}>
                  <option value="">Sin demandado registrado</option>
                  {(contacts ?? []).map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.full_name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Abogado/a demandante" error={errors.plaintiff_lawyer_id?.message}>
                <Select {...register('plaintiff_lawyer_id', { setValueAs: emptyToNull })}>
                  <option value="">Sin abogado registrado</option>
                  {(contacts ?? []).map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.full_name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Abogado/a demandado" error={errors.defendant_lawyer_id?.message}>
                <Select {...register('defendant_lawyer_id', { setValueAs: emptyToNull })}>
                  <option value="">Sin abogado registrado</option>
                  {(contacts ?? []).map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.full_name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <Field label="Perito designado" error={errors.expert_id?.message}>
              <Select {...register('expert_id', { setValueAs: emptyToNull })}>
                <option value="">Sin perito designado</option>
                {(experts ?? []).map((expert) => (
                  <option key={expert.id} value={expert.id}>
                    {expert.full_name} (CRECI {expert.creci}-{expert.creci_state})
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Objeto de la pericia" error={errors.object?.message}>
              <Textarea
                {...register('object')}
                rows={3}
                placeholder="Qué debe evaluar la pericia…"
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Honorarios (R$)"
                hint="Valor introducido por ti; la plataforma no calcula honorarios."
                error={errors.fees_value?.message}
              >
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  {...register('fees_value', {
                    setValueAs: (value: string) => (value === '' ? null : Number(value)),
                  })}
                  placeholder="0,00"
                />
              </Field>
              <Field label="Estado de los honorarios" error={errors.fees_status?.message}>
                <Select {...register('fees_status', { setValueAs: emptyToNull })}>
                  <option value="">Sin estado</option>
                  {Object.entries(FINANCIAL_STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            {mutation.isError && (
              <Alert variant="error">{errorMessage(mutation.error)}</Alert>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={isSubmitting}>
                {isEdit ? 'Guardar cambios' : 'Crear expediente'}
              </Button>
              <Button type="button" variant="secondary" onClick={() => navigate(-1)}>
                Cancelar
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
