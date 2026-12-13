import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  Select,
  Table,
  TableCell,
  TableRow,
  Textarea,
} from '@/components/ui';
import { errorMessage, formatBRL, formatDate, formatDateTime } from '@/lib/utils';
import {
  useAddCaseDiligence,
  useAddCaseProceeding,
  useAddCaseQuestion,
  useAnswerCaseQuestion,
  useCancelCaseQuestion,
  useCancelDiligence,
  useCaseContactName,
  useCaseDeadlines,
  useCaseDiligences,
  useCaseExpertName,
  useCaseHistory,
  useCaseProceedings,
  useCaseProperties,
  useCaseQuestions,
  useChangeCaseStatus,
  useCompleteDiligence,
  useJudicialCase,
  useResolveDeadline,
  useUpdateCaseFees,
} from '../hooks';
import {
  answerQuestionFormSchema,
  caseDiligenceFormSchema,
  caseFeesFormSchema,
  caseProceedingFormSchema,
  caseQuestionFormSchema,
  type AnswerQuestionForm,
  type CaseDiligenceForm,
  type CaseFeesForm,
  type CaseProceedingForm,
  type CaseQuestionForm,
} from '../schemas';
import { getCaseDocumentSignedUrl, isPendingDocument, uploadCaseDocument } from '../services/documents';
import {
  CASE_ROLE_LABELS,
  CASE_STATUS_LABELS,
  CASE_STATUS_TRANSITIONS,
  DILIGENCE_STATUS_LABELS,
  DILIGENCE_TYPE_LABELS,
  FINANCIAL_STATUS_LABELS,
  LAUDO_STATUS_LABELS,
  PROCEEDING_TYPE_LABELS,
  QUESTION_STATUS_LABELS,
} from '../types';
import type { CaseStatus } from '../types';

/** Converte uma data a "YYYY-MM-DDTHH:mm" para <input type="datetime-local">. */
function toDateTimeLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/** Converte uma string vazia em null (os campos anuláveis do esquema). */
function emptyToNull(value: string) {
  return value === '' ? null : value;
}

function PartyLine({ companyId, label, contactId }: { companyId: string; label: string; contactId: string | null }) {
  const { data: name } = useCaseContactName(companyId, contactId);
  if (!contactId) return null;
  return (
    <p className="text-sm text-slate-600">
      <span className="font-medium text-slate-900">{label}:</span> {name ?? '…'}
    </p>
  );
}

function DocumentLink({ storagePath }: { storagePath: string }) {
  const { data: url, isLoading } = useQuery({
    queryKey: ['pericia-documento-url', storagePath],
    queryFn: () => getCaseDocumentSignedUrl(storagePath),
    enabled: !isPendingDocument(storagePath),
  });
  if (isPendingDocument(storagePath)) {
    return <span className="text-amber-700">Documento pendente de envio</span>;
  }
  if (isLoading) return <span className="text-slate-500">Carregando link…</span>;
  if (!url) return <span className="text-slate-500">Sem link disponível</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="text-emerald-700 hover:underline">
      Ver documento
    </a>
  );
}

function FeesCard({ companyId, caseId, feesValue, feesStatus }: {
  companyId: string;
  caseId: string;
  feesValue: number | null;
  feesStatus: string | null;
}) {
  const updateFees = useUpdateCaseFees(companyId, caseId);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CaseFeesForm>({
    resolver: zodResolver(caseFeesFormSchema),
    values: { fees_value: feesValue, fees_status: feesStatus as CaseFeesForm['fees_status'] },
  });

  return (
    <Card>
      <CardHeader title="Honorários periciais" />
      <CardBody className="space-y-3">
        <p className="text-sm text-slate-600">
          Honorários atuais:{' '}
          <strong>{feesValue === null ? 'não informados' : formatBRL(feesValue)}</strong>
          {feesStatus ? ` — ${FINANCIAL_STATUS_LABELS[feesStatus as keyof typeof FINANCIAL_STATUS_LABELS]}` : ''}
        </p>
        <form
          onSubmit={handleSubmit(async (values) => {
            await updateFees.mutateAsync(values);
          })}
          className="grid gap-3 sm:grid-cols-3"
        >
          <Field label="Honorários (R$)" error={errors.fees_value?.message}>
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
          <Field label="Status" error={errors.fees_status?.message}>
            <Select {...register('fees_status', { setValueAs: emptyToNull })}>
              <option value="">Sem status</option>
              {Object.entries(FINANCIAL_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex items-end">
            <Button type="submit" variant="secondary" disabled={isSubmitting}>
              Salvar honorários
            </Button>
          </div>
        </form>
        {updateFees.isError && <Alert variant="error">{errorMessage(updateFees.error)}</Alert>}
        <p className="text-xs text-slate-500">
          Os honorários são apenas os valores que você informa; a plataforma não os calcula.
        </p>
      </CardBody>
    </Card>
  );
}

function DeadlinesCard({ companyId, caseId }: { companyId: string; caseId: string }) {
  const { data: deadlines, isLoading } = useCaseDeadlines(companyId, caseId);
  const resolveMutation = useResolveDeadline(companyId, caseId);
  const overdue = (deadlines ?? []).filter((d) => d.isOverdue);

  return (
    <Card>
      <CardHeader title="Prazos" />
      <CardBody className="space-y-3">
        {overdue.length > 0 && (
          <Alert variant="error">
            {overdue.length === 1
              ? 'Há 1 prazo vencido sem atendimento.'
              : `Há ${overdue.length} prazos vencidos sem atendimento.`}
          </Alert>
        )}
        {isLoading ? (
          <p className="text-sm text-slate-500">Carregando prazos…</p>
        ) : (deadlines ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">Não há prazos registrados neste processo.</p>
        ) : (
          <ul className="space-y-2">
            {deadlines?.map((deadline) => (
              <li key={deadline.id} className="flex flex-wrap items-center gap-2 text-sm">
                <Badge
                  variant={
                    deadline.deadlineLabel === 'Vencido'
                      ? 'danger'
                      : deadline.deadlineLabel === 'Atendido'
                        ? 'success'
                        : 'info'
                  }
                >
                  {deadline.deadlineLabel}
                </Badge>
                <span className="text-slate-700">{deadline.description}</span>
                <span className="text-slate-500">
                  vence {deadline.deadline_at ? formatDate(deadline.deadline_at) : '—'}
                </span>
                {!deadline.deadline_resolved_at && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => resolveMutation.mutate(deadline.id)}
                    disabled={resolveMutation.isPending}
                  >
                    Marcar como atendido
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {resolveMutation.isError && <Alert variant="error">{errorMessage(resolveMutation.error)}</Alert>}
      </CardBody>
    </Card>
  );
}

function ProceedingForm({ companyId, caseId }: { companyId: string; caseId: string }) {
  const addProceeding = useAddCaseProceeding(companyId, caseId);
  const [file, setFile] = useState<File | null>(null);
  const [uploadNote, setUploadNote] = useState('');
  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CaseProceedingForm>({
    resolver: zodResolver(caseProceedingFormSchema),
    defaultValues: {
      type: 'filing',
      description: '',
      occurred_at: toDateTimeLocal(new Date()),
      deadline_at: null,
    },
  });
  const selectedType = watch('type');

  return (
    <form
      onSubmit={handleSubmit(async (values) => {
        let documentPath: string | null = null;
        if (file) {
          const result = await uploadCaseDocument(companyId, caseId, file);
          documentPath = result.storagePath;
          setUploadNote(
            result.uploaded
              ? 'Documento enviado ao Storage.'
              : 'Storage indisponível: o documento ficou como «pendente de envio».',
          );
        }
        await addProceeding.mutateAsync({
          type: values.type,
          description: values.description,
          occurred_at: new Date(values.occurred_at).toISOString(),
          deadline_at: values.deadline_at ? new Date(values.deadline_at).toISOString() : null,
          document_storage_path: documentPath,
        });
        reset({
          type: 'filing',
          description: '',
          occurred_at: toDateTimeLocal(new Date()),
          deadline_at: null,
        });
        setFile(null);
      })}
      className="space-y-3 border-t border-slate-200 pt-4"
    >
      <h3 className="text-sm font-semibold text-slate-900">Registrar andamento</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tipo" error={errors.type?.message}>
          <Select {...register('type')}>
            {Object.entries(PROCEEDING_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Data e hora" error={errors.occurred_at?.message}>
          <Input type="datetime-local" {...register('occurred_at')} />
        </Field>
      </div>
      <Field label="Descrição" error={errors.description?.message}>
        <Textarea {...register('description')} rows={2} placeholder="O que aconteceu no processo…" />
      </Field>
      {selectedType === 'deadline' && (
        <Field label="Data de vencimento do prazo" error={errors.deadline_at?.message}>
          <Input
            type="datetime-local"
            {...register('deadline_at', { setValueAs: emptyToNull })}
          />
        </Field>
      )}
      <Field label="Documento do processo (opcional)" hint="PDF ou imagem; é guardado no bucket case-documents.">
        <Input
          type="file"
          accept=".pdf,.png,.jpg,.jpeg"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </Field>
      {uploadNote && <p className="text-sm text-slate-600">{uploadNote}</p>}
      {addProceeding.isError && <Alert variant="error">{errorMessage(addProceeding.error)}</Alert>}
      <Button type="submit" variant="secondary" disabled={isSubmitting}>
        Registrar andamento
      </Button>
    </form>
  );
}

function QuestionsCard({ companyId, caseId }: { companyId: string; caseId: string }) {
  const { data: questions, isLoading } = useCaseQuestions(companyId, caseId);
  const addQuestion = useAddCaseQuestion(companyId, caseId);
  const answerQuestion = useAnswerCaseQuestion(companyId, caseId);
  const cancelQuestion = useCancelCaseQuestion(companyId, caseId);
  const [answeringId, setAnsweringId] = useState<string | null>(null);

  const {
    register: registerQuestion,
    handleSubmit: handleQuestionSubmit,
    reset: resetQuestion,
    formState: { errors: questionErrors, isSubmitting: questionSubmitting },
  } = useForm<CaseQuestionForm>({
    resolver: zodResolver(caseQuestionFormSchema),
    defaultValues: { asked_by: 'plaintiff', question_text: '' },
  });

  const {
    register: registerAnswer,
    handleSubmit: handleAnswerSubmit,
    reset: resetAnswer,
    formState: { errors: answerErrors, isSubmitting: answerSubmitting },
  } = useForm<AnswerQuestionForm>({
    resolver: zodResolver(answerQuestionFormSchema),
    defaultValues: { answer_text: '' },
  });

  return (
    <Card>
      <CardHeader title="Quesitos" />
      <CardBody className="space-y-4">
        {isLoading ? (
          <p className="text-sm text-slate-500">Carregando quesitos…</p>
        ) : (questions ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">Não há quesitos registrados.</p>
        ) : (
          <ul className="space-y-3">
            {questions?.map((question, index) => (
              <li key={question.id} className="rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-slate-900">
                    {index + 1}. {question.question_text}
                  </span>
                  <Badge variant={question.status === 'answered' ? 'success' : 'warning'}>
                    {QUESTION_STATUS_LABELS[question.status]}
                  </Badge>
                  <span className="text-xs text-slate-500">
                    {CASE_ROLE_LABELS[question.asked_by]}
                  </span>
                </div>
                {question.answer_text ? (
                  <p className="mt-2 text-sm text-slate-600">
                    <span className="font-medium text-slate-900">Resposta:</span>{' '}
                    {question.answer_text}
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-slate-500">Sem resposta registrada.</p>
                )}
                {question.status === 'pending' && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setAnsweringId(question.id)}>
                      Responder
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => cancelQuestion.mutate(question.id)}
                      disabled={cancelQuestion.isPending}
                    >
                      Cancelar quesito
                    </Button>
                  </div>
                )}
                {answeringId === question.id && question.status === 'pending' && (
                  <form
                    onSubmit={handleAnswerSubmit(async (values) => {
                      await answerQuestion.mutateAsync({
                        questionId: question.id,
                        answerText: values.answer_text,
                      });
                      setAnsweringId(null);
                      resetAnswer();
                    })}
                    className="mt-3 space-y-2"
                  >
                    <Field label="Resposta do perito" error={answerErrors.answer_text?.message}>
                      <Textarea
                        {...registerAnswer('answer_text')}
                        rows={3}
                        placeholder="Escreva a resposta ao quesito…"
                      />
                    </Field>
                    <div className="flex gap-2">
                      <Button type="submit" size="sm" disabled={answerSubmitting}>
                        Salvar resposta
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setAnsweringId(null)}>
                        Cancelar
                      </Button>
                    </div>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
        {answerQuestion.isError && <Alert variant="error">{errorMessage(answerQuestion.error)}</Alert>}
        <form
          onSubmit={handleQuestionSubmit(async (values) => {
            await addQuestion.mutateAsync(values);
            resetQuestion();
          })}
          className="space-y-3 border-t border-slate-200 pt-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">Adicionar quesito</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Formulado por" error={questionErrors.asked_by?.message}>
              <Select {...registerQuestion('asked_by')}>
                {Object.entries(CASE_ROLE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Pergunta" error={questionErrors.question_text?.message}>
            <Textarea {...registerQuestion('question_text')} rows={2} placeholder="Escreva o quesito…" />
          </Field>
          {addQuestion.isError && <Alert variant="error">{errorMessage(addQuestion.error)}</Alert>}
          <Button type="submit" variant="secondary" disabled={questionSubmitting}>
            Adicionar quesito
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}

function DiligencesCard({ companyId, caseId }: { companyId: string; caseId: string }) {
  const { data: diligences, isLoading } = useCaseDiligences(companyId, caseId);
  const { data: properties } = useCaseProperties(companyId);
  const addDiligence = useAddCaseDiligence(companyId, caseId);
  const completeMutation = useCompleteDiligence(companyId, caseId);
  const cancelMutation = useCancelDiligence(companyId, caseId);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CaseDiligenceForm>({
    resolver: zodResolver(caseDiligenceFormSchema),
    defaultValues: { type: 'inspection', description: null, scheduled_at: null, property_id: null },
  });

  return (
    <Card>
      <CardHeader title="Diligências" />
      <CardBody className="space-y-4">
        {isLoading ? (
          <p className="text-sm text-slate-500">Carregando diligências…</p>
        ) : (diligences ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">Não há diligências registradas.</p>
        ) : (
          <Table headers={['Tipo', 'Descrição', 'Data', 'Status', 'Ações']}>
            {diligences?.map((diligence) => (
              <TableRow key={diligence.id}>
                <TableCell>{DILIGENCE_TYPE_LABELS[diligence.type]}</TableCell>
                <TableCell>{diligence.description ?? '—'}</TableCell>
                <TableCell>
                  {diligence.done_at
                    ? formatDateTime(diligence.done_at)
                    : diligence.scheduled_at
                      ? formatDateTime(diligence.scheduled_at)
                      : '—'}
                </TableCell>
                <TableCell>
                  <Badge variant={diligence.status === 'done' ? 'success' : diligence.status === 'cancelled' ? 'danger' : 'info'}>
                    {DILIGENCE_STATUS_LABELS[diligence.status]}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex gap-2">
                    {(diligence.status === 'scheduled' || diligence.status === 'pending') && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => completeMutation.mutate(diligence.id)}
                        disabled={completeMutation.isPending}
                      >
                        Marcar como realizada
                      </Button>
                    )}
                    {diligence.status !== 'done' && diligence.status !== 'cancelled' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => cancelMutation.mutate(diligence.id)}
                        disabled={cancelMutation.isPending}
                      >
                        Cancelar
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </Table>
        )}
        {(completeMutation.isError || cancelMutation.isError) && (
          <Alert variant="error">
            {errorMessage(completeMutation.error ?? cancelMutation.error)}
          </Alert>
        )}
        <form
          onSubmit={handleSubmit(async (values) => {
            await addDiligence.mutateAsync({
              type: values.type,
              description: values.description,
              scheduled_at: values.scheduled_at ? new Date(values.scheduled_at).toISOString() : null,
              property_id: values.property_id,
            });
            reset({ type: 'inspection', description: null, scheduled_at: null, property_id: null });
          })}
          className="space-y-3 border-t border-slate-200 pt-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">Registrar diligência</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo" error={errors.type?.message}>
              <Select {...register('type')}>
                {Object.entries(DILIGENCE_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Data e hora prevista" error={errors.scheduled_at?.message}>
              <Input
                type="datetime-local"
                {...register('scheduled_at', { setValueAs: emptyToNull })}
              />
            </Field>
          </div>
          <Field label="Descrição" error={errors.description?.message}>
            <Textarea
              {...register('description', { setValueAs: emptyToNull })}
              rows={2}
              placeholder="O que será feito na diligência…"
            />
          </Field>
          <Field label="Imóvel objeto da diligência" error={errors.property_id?.message}>
            <Select {...register('property_id', { setValueAs: emptyToNull })}>
              <option value="">Sem imóvel</option>
              {(properties ?? []).map((property) => (
                <option key={property.id} value={property.id}>
                  {property.code} — {property.title}
                </option>
              ))}
            </Select>
          </Field>
          {addDiligence.isError && <Alert variant="error">{errorMessage(addDiligence.error)}</Alert>}
          <Button type="submit" variant="secondary" disabled={isSubmitting}>
            Registrar diligência
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}

function DocumentsCard({ companyId, caseId, reportPath }: {
  companyId: string;
  caseId: string;
  reportPath: string | null;
}) {
  const { data: proceedings } = useCaseProceedings(companyId, caseId);
  const withDocument = (proceedings ?? []).filter((p) => p.document_storage_path);

  return (
    <Card>
      <CardHeader title="Documentos do processo" />
      <CardBody className="space-y-3">
        <p className="text-sm text-slate-600">
          Laudo:{' '}
          {reportPath ? (
            <DocumentLink storagePath={reportPath} />
          ) : (
            'sem PDF gerado ainda'
          )}
          {reportPath && isPendingDocument(reportPath) && (
            <span className="text-slate-500"> ({reportPath})</span>
          )}
        </p>
        {withDocument.length === 0 ? (
          <p className="text-sm text-slate-500">
            Não há documentos do processo. Envie um ao registrar um andamento (formulário de
            andamentos, mais abaixo).
          </p>
        ) : (
          <ul className="space-y-2">
            {withDocument.map((proceeding) => (
              <li key={proceeding.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium text-slate-900">
                  {PROCEEDING_TYPE_LABELS[proceeding.type]}
                </span>
                <span className="text-slate-600">{proceeding.description}</span>
                <DocumentLink storagePath={proceeding.document_storage_path as string} />
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-slate-500">
          Os arquivos são guardados no bucket privado «case-documents». Se o Storage não estiver
          disponível, o documento fica como «pendente de envio» e nenhuma URL é inventada.
        </p>
      </CardBody>
    </Card>
  );
}

function HistoryCard({ companyId, caseId }: { companyId: string; caseId: string }) {
  const { data: history, isLoading } = useCaseHistory(companyId, caseId);
  return (
    <Card>
      <CardHeader title="Histórico do processo" />
      <CardBody>
        {isLoading ? (
          <p className="text-sm text-slate-500">Carregando histórico…</p>
        ) : (history ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">Ainda não há andamentos nem diligências.</p>
        ) : (
          <ul className="space-y-2">
            {history?.map((item) => (
              <li key={`${item.kind}-${item.id}`} className="text-sm">
                <span className="font-medium text-slate-900">{item.title}</span>{' '}
                <span className="text-slate-500">{formatDateTime(item.occurredAt)}</span>
                {item.statusLabel && (
                  <span className="text-slate-500"> — {item.statusLabel}</span>
                )}
                {item.description && <p className="text-slate-600">{item.description}</p>}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

export function CaseDetailPage() {
  const { company, companyId } = useCurrentCompany();
  const { id } = useParams<{ id: string }>();
  const { data: judicialCase, isLoading, isError, error } = useJudicialCase(companyId, id);
  const { data: expertName } = useCaseExpertName(companyId, judicialCase?.expert_id);
  const changeStatus = useChangeCaseStatus(companyId as string, id as string);

  if (!company || !companyId) {
    return (
      <Alert variant="warning">
        Você ainda não tem empresa. Crie uma empresa para gerenciar suas perícias judiciais.
      </Alert>
    );
  }
  if (isLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (isError || !judicialCase) {
    return (
      <Alert variant="error">
        {error ? errorMessage(error) : 'Processo não encontrado.'}
      </Alert>
    );
  }

  const allowedTransitions = CASE_STATUS_TRANSITIONS[judicialCase.status];
  const transitionLabels: Record<CaseStatus, string> = {
    active: 'Reativar processo',
    suspended: 'Suspender processo',
    archived: 'Arquivar processo',
    closed: 'Encerrar processo',
    cancelled: 'Cancelar processo',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{judicialCase.case_number}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {[judicialCase.court, judicialCase.vara, judicialCase.comarca]
              .filter(Boolean)
              .join(' — ') || 'Sem tribunal registrado'}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge variant={judicialCase.status === 'active' ? 'success' : 'default'}>
              {CASE_STATUS_LABELS[judicialCase.status]}
            </Badge>
            <Badge
              variant={
                judicialCase.laudo_status === 'approved' ||
                judicialCase.laudo_status === 'delivered'
                  ? 'success'
                  : 'warning'
              }
            >
              Laudo: {LAUDO_STATUS_LABELS[judicialCase.laudo_status]}
            </Badge>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/pericias/${judicialCase.id}/editar`}>
            <Button variant="secondary">Editar processo</Button>
          </Link>
          <Link to={`/pericias/${judicialCase.id}/laudo`}>
            <Button>Gerador do laudo</Button>
          </Link>
        </div>
      </div>

      <Card>
        <CardBody className="space-y-2">
          <h2 className="text-base font-semibold text-slate-900">Objeto da perícia</h2>
          <p className="text-sm text-slate-700">{judicialCase.object}</p>
          <p className="text-sm text-slate-600">
            Data de nomeação: {formatDate(judicialCase.appointment_date)}
          </p>
          <PartyLine companyId={companyId} label="Autor" contactId={judicialCase.plaintiff_id} />
          <PartyLine companyId={companyId} label="Réu" contactId={judicialCase.defendant_id} />
          <PartyLine companyId={companyId} label="Advogado(a) do autor" contactId={judicialCase.plaintiff_lawyer_id} />
          <PartyLine companyId={companyId} label="Advogado(a) do réu" contactId={judicialCase.defendant_lawyer_id} />
          {judicialCase.expert_id && (
            <p className="text-sm text-slate-600">
              <span className="font-medium text-slate-900">Perito designado:</span>{' '}
              {expertName ?? '…'}
            </p>
          )}
        </CardBody>
      </Card>

      {allowedTransitions.length > 0 && (
        <Card>
          <CardBody className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-slate-900">Status do processo:</span>
            {allowedTransitions.map((to) => (
              <Button
                key={to}
                size="sm"
                variant="secondary"
                onClick={() => changeStatus.mutate(to)}
                disabled={changeStatus.isPending}
              >
                {transitionLabels[to]}
              </Button>
            ))}
          </CardBody>
        </Card>
      )}
      {changeStatus.isError && <Alert variant="error">{errorMessage(changeStatus.error)}</Alert>}

      <FeesCard
        companyId={companyId}
        caseId={judicialCase.id}
        feesValue={judicialCase.fees_value}
        feesStatus={judicialCase.fees_status}
      />

      <DeadlinesCard companyId={companyId} caseId={judicialCase.id} />

      <Card>
        <CardHeader title="Andamentos" />
        <CardBody className="space-y-4">
          <ProceedingForm companyId={companyId} caseId={judicialCase.id} />
        </CardBody>
      </Card>

      <QuestionsCard companyId={companyId} caseId={judicialCase.id} />
      <DiligencesCard companyId={companyId} caseId={judicialCase.id} />
      <DocumentsCard
        companyId={companyId}
        caseId={judicialCase.id}
        reportPath={judicialCase.report_storage_path}
      />
      <HistoryCard companyId={companyId} caseId={judicialCase.id} />
    </div>
  );
}
