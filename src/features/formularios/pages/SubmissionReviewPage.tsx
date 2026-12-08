import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Select, Textarea } from '@/components/ui';
import {
  CONTACT_CREATING_FORM_TYPES,
  FORM_TYPE_LABELS,
  SUBMISSION_STATUS_BADGE,
  SUBMISSION_STATUS_LABELS,
  TRIAGE_STATUSES,
  fieldLabel,
  missingDocuments,
  payloadValueText,
  type SubmissionStatus,
} from '../types';
import {
  useCreateContactFromSubmission,
  useRecordDecision,
  useSetSubmissionStatus,
  useSubmission,
} from '../hooks';
import type { SubmissionDecision } from '../services/submissions';

const decisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reason: z.string().trim().min(3, 'Escribe el motivo de la decisión (mínimo 3 caracteres).').max(1000),
});

type DecisionFormValues = z.infer<typeof decisionSchema>;

/**
 * Revisión de un envío (Etapa 16, con sesión).
 *
 * Muestra las respuestas, los documentos adjuntos y los documentos
 * que faltan (campo file obligatorio sin adjunto: marca informativa).
 * El equipo mueve el envío entre estados de triaje y registra la
 * decisión — aprobado o rechazado — con motivo. LA DECISIÓN ES
 * SIEMPRE HUMANA: ningún código de este módulo aprueba o rechaza
 * solo. Tras aprobar un envío de candidato a alquiler o comprador,
 * se OFRECE crear el contacto en el CRM (nunca se fuerza).
 */
export function SubmissionReviewPage() {
  const { id } = useParams<{ id: string }>();
  const { companyId } = useCurrentCompany();
  const { user } = useCurrentUser();
  const [error, setError] = useState<string | null>(null);
  const [contactCreatedId, setContactCreatedId] = useState<string | null>(null);

  const detailQuery = useSubmission(companyId, id);
  const detail = detailQuery.data ?? null;
  const setStatusMutation = useSetSubmissionStatus(companyId);
  const decisionMutation = useRecordDecision(companyId, user?.id ?? null);
  const createContactMutation = useCreateContactFromSubmission(companyId);

  const decisionForm = useForm<DecisionFormValues>({
    resolver: zodResolver(decisionSchema),
    defaultValues: { decision: 'approved', reason: '' },
  });

  if (detailQuery.isLoading) {
    return <p className="text-sm text-slate-500">Cargando envío…</p>;
  }
  if (!detail) {
    return <Alert variant="error">El envío no existe o no pertenece a tu empresa.</Alert>;
  }

  const { submission, form, documents } = detail;
  const missing = missingDocuments(form, documents);
  const canDecide = submission.status !== 'cancelled';
  const canCreateContact =
    submission.status === 'approved' &&
    CONTACT_CREATING_FORM_TYPES.includes(form.type) &&
    !submission.contact_id &&
    !contactCreatedId;

  async function handleStatusChange(status: SubmissionStatus) {
    setError(null);
    try {
      await setStatusMutation.mutateAsync({ submissionId: submission.id, status });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    }
  }

  async function onDecide(values: DecisionFormValues) {
    setError(null);
    try {
      await decisionMutation.mutateAsync({
        submissionId: submission.id,
        decision: values.decision as SubmissionDecision,
        reason: values.reason,
      });
      decisionForm.reset({ decision: 'approved', reason: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la decisión.');
    }
  }

  async function handleCreateContact() {
    setError(null);
    try {
      const result = await createContactMutation.mutateAsync({ submission, form });
      setContactCreatedId(result.contactId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el contacto.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Revisión del envío</h1>
          <p className="text-slate-600">
            {form.title} · {FORM_TYPE_LABELS[form.type]} · Recibido el{' '}
            {new Date(submission.created_at).toLocaleDateString()}{' '}
            {new Date(submission.created_at).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
        </div>
        <Badge variant={SUBMISSION_STATUS_BADGE[submission.status]}>
          {SUBMISSION_STATUS_LABELS[submission.status]}
        </Badge>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {missing.length > 0 && (
        <Alert variant="warning" title="Faltan documentos">
          Este envío no trae: {missing.map((f) => f.label).join(', ')}. Es solo una marca
          informativa: pide los documentos al cliente y decide tú; nada se aprueba o rechaza
          solo por esto.
        </Alert>
      )}

      <Card>
        <CardHeader title="Respuestas del formulario" />
        <CardBody>
          <dl className="space-y-3 text-sm">
            {Object.entries(submission.payload).map(([key, value]) => (
              <div key={key} className="flex flex-col gap-0.5 border-b border-slate-100 pb-2">
                <dt className="font-medium text-slate-700">{fieldLabel(form, key)}</dt>
                <dd className="text-slate-900">{payloadValueText(value)}</dd>
              </div>
            ))}
            {Object.keys(submission.payload).length === 0 && (
              <p className="text-slate-500">El envío no trae respuestas.</p>
            )}
          </dl>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Documentos adjuntos"
          subtitle="Solo se muestra la metadata registrada (nombre y ruta prevista en Storage). La subida del binario al bucket form-documents es un pendiente abierto (ver informe de la Etapa 16)."
        />
        <CardBody>
          {documents.length === 0 ? (
            <p className="text-sm text-slate-500">Este envío no trae documentos adjuntos.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {documents.map((doc) => (
                <li key={doc.id} className="flex flex-col gap-0.5 border-b border-slate-100 pb-2">
                  <span className="font-medium text-slate-900">{doc.file_name}</span>
                  <span className="text-slate-500">
                    {fieldLabel(form, doc.document_type)}
                    {doc.mime_type ? ` · ${doc.mime_type}` : ''}
                  </span>
                  <span className="font-mono text-xs text-slate-400">{doc.storage_path}</span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Estado y decisión"
          subtitle="La decisión (aprobar o rechazar) la registra una persona, con motivo. Nada en este módulo decide solo."
        />
        <CardBody className="space-y-4">
          <Field label="Mover a estado de triaje">
            <Select
              value={submission.status}
              onChange={(e) => void handleStatusChange(e.target.value as SubmissionStatus)}
              disabled={setStatusMutation.isPending}
            >
              {TRIAGE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {SUBMISSION_STATUS_LABELS[status]}
                </option>
              ))}
              {submission.status === 'approved' && <option value="approved">Aprobado</option>}
              {submission.status === 'rejected' && <option value="rejected">Rechazado</option>}
            </Select>
          </Field>

          {submission.reviewed_by && (
            <Alert variant="info">
              Decisión registrada por{' '}
              <span className="font-mono text-xs">{submission.reviewed_by}</span>
              {submission.reviewed_at &&
                ` el ${new Date(submission.reviewed_at).toLocaleDateString()}`}
              {submission.decision_reason ? `: ${submission.decision_reason}` : '.'}
            </Alert>
          )}

          {canDecide && (
            <form onSubmit={decisionForm.handleSubmit(onDecide)} className="space-y-3" noValidate>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Decisión" error={decisionForm.formState.errors.decision?.message}>
                  <Select {...decisionForm.register('decision')}>
                    <option value="approved">Aprobar</option>
                    <option value="rejected">Rechazar</option>
                  </Select>
                </Field>
              </div>
              <Field label="Motivo de la decisión" error={decisionForm.formState.errors.reason?.message}>
                <Textarea
                  {...decisionForm.register('reason')}
                  placeholder="Motivo que queda registrado con la decisión."
                />
              </Field>
              <Button type="submit" loading={decisionMutation.isPending}>
                Registrar decisión
              </Button>
            </form>
          )}

          {canCreateContact && (
            <Alert variant="success" title="Envío aprobado">
              Puedes crear el contacto en el CRM con los datos de este envío. Es opcional: el
              envío queda aprobado aunque no lo crees.
              <div className="mt-2">
                <Button
                  variant="secondary"
                  onClick={() => void handleCreateContact()}
                  loading={createContactMutation.isPending}
                >
                  Crear contacto en el CRM
                </Button>
              </div>
            </Alert>
          )}

          {(submission.contact_id || contactCreatedId) && (
            <Alert variant="success">
              Contacto en el CRM:{' '}
              <Link
                to={`/clientes/${submission.contact_id ?? contactCreatedId}`}
                className="font-medium text-emerald-700 hover:underline"
              >
                Ver ficha del cliente
              </Link>
            </Alert>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
