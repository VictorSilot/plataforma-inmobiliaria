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
  reason: z.string().trim().min(3, 'Digite o motivo da decisão (mínimo de 3 caracteres).').max(1000),
});

type DecisionFormValues = z.infer<typeof decisionSchema>;

/**
 * Revisão de um envio (Etapa 16, com sessão).
 *
 * Mostra as respostas, os documentos anexados e os documentos
 * que faltam (campo file obrigatório sem anexo: marca informativa).
 * A equipe move o envio entre estados de triagem e registra a
 * decisão — aprovado ou rejeitado — com motivo. A DECISÃO É
 * SEMPRE HUMANA: nenhum código deste módulo aprova ou rejeita
 * sozinho. Após aprovar um envio de candidato a aluguel ou comprador,
 * OFERECE-SE criar o contato no CRM (nunca é forçado).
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
    return <p className="text-sm text-slate-500">Carregando envio…</p>;
  }
  if (!detail) {
    return <Alert variant="error">O envio não existe ou não pertence à sua empresa.</Alert>;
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
      setError(err instanceof Error ? err.message : 'Não foi possível alterar o estado.');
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
      setError(err instanceof Error ? err.message : 'Não foi possível registrar a decisão.');
    }
  }

  async function handleCreateContact() {
    setError(null);
    try {
      const result = await createContactMutation.mutateAsync({ submission, form });
      setContactCreatedId(result.contactId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar o contato.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Revisão do envio</h1>
          <p className="text-slate-600">
            {form.title} · {FORM_TYPE_LABELS[form.type]} · Recebido em{' '}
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
        <Alert variant="warning" title="Faltam documentos">
          Este envio não traz: {missing.map((f) => f.label).join(', ')}. É apenas uma marca
          informativa: peça os documentos ao cliente e decida você; nada é aprovado ou rejeitado
          só por isso.
        </Alert>
      )}

      <Card>
        <CardHeader title="Respostas do formulário" />
        <CardBody>
          <dl className="space-y-3 text-sm">
            {Object.entries(submission.payload).map(([key, value]) => (
              <div key={key} className="flex flex-col gap-0.5 border-b border-slate-100 pb-2">
                <dt className="font-medium text-slate-700">{fieldLabel(form, key)}</dt>
                <dd className="text-slate-900">{payloadValueText(value)}</dd>
              </div>
            ))}
            {Object.keys(submission.payload).length === 0 && (
              <p className="text-slate-500">O envio não traz respostas.</p>
            )}
          </dl>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Documentos anexados"
          subtitle="Somente os metadados registrados são mostrados (nome e rota prevista no Storage). O upload do binário para o bucket form-documents é uma pendência aberta (ver relatório da Etapa 16)."
        />
        <CardBody>
          {documents.length === 0 ? (
            <p className="text-sm text-slate-500">Este envio não traz documentos anexados.</p>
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
          title="Estado e decisão"
          subtitle="A decisão (aprovar ou rejeitar) é registrada por uma pessoa, com motivo. Nada neste módulo decide sozinho."
        />
        <CardBody className="space-y-4">
          <Field label="Mover para estado de triagem">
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
              {submission.status === 'approved' && <option value="approved">Aprovado</option>}
              {submission.status === 'rejected' && <option value="rejected">Rejeitado</option>}
            </Select>
          </Field>

          {submission.reviewed_by && (
            <Alert variant="info">
              Decisão registrada por{' '}
              <span className="font-mono text-xs">{submission.reviewed_by}</span>
              {submission.reviewed_at &&
                ` em ${new Date(submission.reviewed_at).toLocaleDateString()}`}
              {submission.decision_reason ? `: ${submission.decision_reason}` : '.'}
            </Alert>
          )}

          {canDecide && (
            <form onSubmit={decisionForm.handleSubmit(onDecide)} className="space-y-3" noValidate>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Decisão" error={decisionForm.formState.errors.decision?.message}>
                  <Select {...decisionForm.register('decision')}>
                    <option value="approved">Aprovar</option>
                    <option value="rejected">Rejeitar</option>
                  </Select>
                </Field>
              </div>
              <Field label="Motivo da decisão" error={decisionForm.formState.errors.reason?.message}>
                <Textarea
                  {...decisionForm.register('reason')}
                  placeholder="Motivo que fica registrado com a decisão."
                />
              </Field>
              <Button type="submit" loading={decisionMutation.isPending}>
                Registrar decisão
              </Button>
            </form>
          )}

          {canCreateContact && (
            <Alert variant="success" title="Envio aprovado">
              Você pode criar o contato no CRM com os dados deste envio. É opcional: o
              envio continua aprovado mesmo que você não o crie.
              <div className="mt-2">
                <Button
                  variant="secondary"
                  onClick={() => void handleCreateContact()}
                  loading={createContactMutation.isPending}
                >
                  Criar contato no CRM
                </Button>
              </div>
            </Alert>
          )}

          {(submission.contact_id || contactCreatedId) && (
            <Alert variant="success">
              Contato no CRM:{' '}
              <Link
                to={`/clientes/${submission.contact_id ?? contactCreatedId}`}
                className="font-medium text-emerald-700 hover:underline"
              >
                Ver ficha do cliente
              </Link>
            </Alert>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
