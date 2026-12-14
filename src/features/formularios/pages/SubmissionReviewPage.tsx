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
  SUBMISSION_STATUS_BADGE,
  SUBMISSION_STATUS_LABELS,
  TRIAGE_STATUSES,
  fieldLabel,
  formTypeLabel,
  missingDocuments,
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

/** Rótulos pt-BR das seções/chaves dos payloads por slug (§31/§33). */
const PAYLOAD_LABELS: Record<string, string> = {
  form_slug: 'Formulário',
  versao: 'Versão',
  proprietario: '1. Dados do proprietário',
  objetivo: '2. Objetivo',
  imovel: '3. Dados do imóvel',
  caracteristicas: '4. Características',
  diferenciais: '5. Diferenciais',
  documentacao: '6. Documentação',
  comercial: '7. Condições comerciais',
  mercado: '8. Situação no mercado',
  visitas: '9. Visitas',
  marketing: '10. Marketing',
  estrategico: '11. Informações estratégicas',
  autorizacao: '12. Autorização',
  titular: 'Titular',
  trabalho_renda: 'Trabalho e renda',
  situacao_financeira: 'Situação financeira',
  conjuge: 'Cônjuge',
  imovel_pretendido: 'Imóvel pretendido',
  simulacao_preliminar: 'Simulação preliminar (não é aprovação de crédito)',
  anexos: 'Anexos declarados (metadados)',
  valor_minimo_interno: 'Valor mínimo — USO INTERNO (não publicar)',
  valor_pretendido: 'Valor pretendido',
  lgpd_aviso_versao: 'Versão do aviso LGPD',
  lgpd_consentido_em: 'Consentimento LGPD em',
  consentimento_lgpd: 'Consentimento LGPD',
  parcela_maxima_estimada: 'Parcela máxima estimada',
  renda_familiar: 'Renda familiar',
  renda_considerada: 'Renda considerada',
  compromissos_mensais: 'Compromissos mensais',
  valor_a_financiar: 'Valor a financiar (estimado)',
  entrada_disponivel: 'Entrada disponível',
};

function payloadLabel(key: string): string {
  return (
    PAYLOAD_LABELS[key] ??
    key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
  );
}

function payloadLeafText(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (typeof value === 'number') {
    return /valor|renda|parcela|compromissos|entrada/.test(key)
      ? value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
      : String(value);
  }
  return String(value);
}

/**
 * Respostas aninhadas por seção (captação 12 seções, pré-análise 6
 * passos) e também payloads planos da Etapa 16. O valor mínimo é
 * destacado como uso interno: nunca deve ser publicado (§31).
 */
function PayloadView({
  payload,
  form,
}: {
  payload: Record<string, unknown>;
  form: Parameters<typeof fieldLabel>[0];
}) {
  const entries = Object.entries(payload);
  if (entries.length === 0) return <p className="text-slate-500">O envio não traz respostas.</p>;
  return (
    <div className="space-y-5 text-sm">
      {entries.map(([key, value]) => {
        if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
          return (
            <section key={key}>
              <h3 className="mb-2 font-semibold text-slate-900">{payloadLabel(key)}</h3>
              <dl className="space-y-2">
                {Object.entries(value as Record<string, unknown>).map(([subKey, subValue]) => (
                  <div
                    key={subKey}
                    className={
                      subKey === 'valor_minimo_interno'
                        ? 'flex flex-col gap-0.5 rounded-lg bg-amber-50 px-3 py-2'
                        : 'flex flex-col gap-0.5 border-b border-slate-100 pb-2'
                    }
                  >
                    <dt className="font-medium text-slate-700">{payloadLabel(subKey)}</dt>
                    <dd className="text-slate-900">{payloadLeafText(subKey, subValue)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          );
        }
        if (Array.isArray(value)) {
          return (
            <section key={key}>
              <h3 className="mb-2 font-semibold text-slate-900">{payloadLabel(key)}</h3>
              {value.length === 0 ? (
                <p className="text-slate-500">Nenhum anexo declarado.</p>
              ) : (
                <ul className="space-y-1 text-slate-900">
                  {value.map((item, index) => (
                    <li key={index}>
                      {item !== null && typeof item === 'object'
                        ? Object.entries(item as Record<string, unknown>)
                            .map(([k, v]) => `${payloadLabel(k)}: ${payloadLeafText(k, v)}`)
                            .join(' · ')
                        : payloadLeafText(key, item)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        }
        return (
          <div key={key} className="flex flex-col gap-0.5 border-b border-slate-100 pb-2">
            <dt className="font-medium text-slate-700">{fieldLabel(form, key)}</dt>
            <dd className="text-slate-900">{payloadLeafText(key, value)}</dd>
          </div>
        );
      })}
    </div>
  );
}


/**
 * Revisão de um envio (Etapa 16, com sessão).
 *
 * Mostra as respostas, os documentos anexados e os documentos
 * que faltam (campo file obrigatório sem anexo: marca informativa).
 * A equipe move o envio entre estados de triagem e registra a
 * decisão — aprovado ou rejeitado — com motivo. A DECISÃO É
 * SEMPRE HUMANA: nenhum código deste módulo aprova ou rejeita
 * sozinho. Após aprovar um envio (candidato, comprador, captação, pré-análise…),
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
            {form.title} · {formTypeLabel(form.type)} · Recebido em{' '}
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
          <PayloadView payload={submission.payload} form={form} />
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
        <CardHeader title="Histórico" subtitle="Rastreabilidade deste envio." />
        <CardBody>
          <dl className="space-y-2 text-sm">
            <div className="flex flex-col gap-0.5 border-b border-slate-100 pb-2">
              <dt className="font-medium text-slate-700">Recebido em</dt>
              <dd className="text-slate-900">
                {new Date(submission.created_at).toLocaleDateString()}{' '}
                {new Date(submission.created_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5 border-b border-slate-100 pb-2">
              <dt className="font-medium text-slate-700">Última atualização</dt>
              <dd className="text-slate-900">
                {new Date(submission.updated_at).toLocaleDateString()}{' '}
                {new Date(submission.updated_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5 border-b border-slate-100 pb-2">
              <dt className="font-medium text-slate-700">Estado atual</dt>
              <dd className="text-slate-900">{SUBMISSION_STATUS_LABELS[submission.status]}</dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="font-medium text-slate-700">Contato no CRM</dt>
              <dd className="text-slate-900">
                {submission.contact_id ? 'Vinculado' : 'Ainda não vinculado'}
              </dd>
            </div>
          </dl>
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
