import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Modal, Textarea } from '@/components/ui';
import { errorMessage, formatBRL } from '@/lib/utils';
import {
  useApproveLaudo,
  useCaseContactName,
  useCaseDiligences,
  useCaseExpertName,
  useCaseQuestions,
  useJudicialCase,
  useMarkLaudoDelivered,
  useMarkLaudoUnderReview,
  useSetCaseReportPath,
  useUpdateLaudoDraft,
} from '../hooks';
import { laudoDraftFormSchema, type LaudoDraftForm } from '../schemas';
import { composeLaudoText, downloadPdfBytes, generateLaudoPdf } from '../services/laudo';
import { uploadCaseDocument } from '../services/documents';
import {
  CASE_ROLE_LABELS,
  DILIGENCE_STATUS_LABELS,
  DILIGENCE_TYPE_LABELS,
  EMPTY_LAUDO_DRAFT,
  FINANCIAL_STATUS_LABELS,
  LAUDO_STATUS_LABELS,
} from '../types';
import type { LaudoDraftSections } from '../types';

/**
 * Gerador do laudo pericial (Etapa 11).
 *
 * O laudo é SEMPRE um rascunho até que o perito o revise e o
 * aprova em esta tela. A pré-visualização mostra exatamente o que
 * terá o PDF: dados do processo + seções redigidas pelo
 * perito + respostas aos quesitos. As seções vazias aparecem
 * como «Pendente de redação pelo perito»: a plataforma nunca
 * inventa conclusões.
 */
export function LaudoPage() {
  const { company, companyId } = useCurrentCompany();
  const { id } = useParams<{ id: string }>();
  const { data: judicialCase, isLoading } = useJudicialCase(companyId, id);
  const { data: questions } = useCaseQuestions(companyId, id);
  const { data: diligences } = useCaseDiligences(companyId, id);
  const { data: plaintiffName } = useCaseContactName(companyId, judicialCase?.plaintiff_id);
  const { data: defendantName } = useCaseContactName(companyId, judicialCase?.defendant_id);
  const { data: plaintiffLawyerName } = useCaseContactName(
    companyId,
    judicialCase?.plaintiff_lawyer_id,
  );
  const { data: defendantLawyerName } = useCaseContactName(
    companyId,
    judicialCase?.defendant_lawyer_id,
  );
  const { data: expertName } = useCaseExpertName(companyId, judicialCase?.expert_id);

  const updateDraft = useUpdateLaudoDraft(companyId as string, id as string);
  const approveMutation = useApproveLaudo(companyId as string, id as string);
  const underReviewMutation = useMarkLaudoUnderReview(companyId as string, id as string);
  const deliveredMutation = useMarkLaudoDelivered(companyId as string, id as string);
  const setReportPath = useSetCaseReportPath(companyId as string, id as string);

  const [confirmApproveOpen, setConfirmApproveOpen] = useState(false);
  const [pdfNote, setPdfNote] = useState('');
  const [pdfError, setPdfError] = useState('');

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<LaudoDraftForm>({
    resolver: zodResolver(laudoDraftFormSchema),
    defaultValues: EMPTY_LAUDO_DRAFT,
  });

  useEffect(() => {
    if (judicialCase) {
      const draft = judicialCase.laudo_draft ?? {};
      reset({
        introduccion: draft.introduccion ?? '',
        metodologia: draft.metodologia ?? '',
        conclusion: draft.conclusion ?? '',
        aclaraciones: draft.aclaraciones ?? '',
      });
    }
  }, [judicialCase, reset]);

  if (!company || !companyId) {
    return (
      <Alert variant="warning">
        Você ainda não tem empresa. Crie uma empresa para gerenciar suas perícias judiciais.
      </Alert>
    );
  }
  if (isLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!judicialCase) return <Alert variant="error">Processo não encontrado.</Alert>;

  const isDraft = judicialCase.laudo_status !== 'approved' && judicialCase.laudo_status !== 'delivered';
  const sections: LaudoDraftSections = {
    introduccion: watch('introduccion') ?? '',
    metodologia: watch('metodologia') ?? '',
    conclusion: watch('conclusion') ?? '',
    aclaraciones: watch('aclaraciones') ?? '',
  };

  const previewText = composeLaudoText({
    caseNumber: judicialCase.case_number,
    court: judicialCase.court,
    vara: judicialCase.vara,
    comarca: judicialCase.comarca,
    object: judicialCase.object,
    appointmentDate: judicialCase.appointment_date,
    plaintiffName: plaintiffName ?? null,
    defendantName: defendantName ?? null,
    plaintiffLawyerName: plaintiffLawyerName ?? null,
    defendantLawyerName: defendantLawyerName ?? null,
    expertName: expertName ?? null,
    feesValue: judicialCase.fees_value,
    feesStatusLabel: judicialCase.fees_status
      ? FINANCIAL_STATUS_LABELS[judicialCase.fees_status]
      : null,
    questions: (questions ?? []).map((q) => ({
      askedByLabel: CASE_ROLE_LABELS[q.asked_by],
      question: q.question_text,
      answer: q.answer_text,
    })),
    diligences: (diligences ?? []).map((d) => ({
      typeLabel: DILIGENCE_TYPE_LABELS[d.type],
      description: d.description,
      scheduledAt: d.scheduled_at,
      doneAt: d.done_at,
      statusLabel: DILIGENCE_STATUS_LABELS[d.status],
    })),
    sections,
    draft: isDraft,
  });

  const downloadPdf = async () => {
    setPdfError('');
    setPdfNote('');
    try {
      const bytes = await generateLaudoPdf({
        caseNumber: judicialCase.case_number,
        court: judicialCase.court,
        vara: judicialCase.vara,
        comarca: judicialCase.comarca,
        object: judicialCase.object,
        appointmentDate: judicialCase.appointment_date,
        plaintiffName: plaintiffName ?? null,
        defendantName: defendantName ?? null,
        plaintiffLawyerName: plaintiffLawyerName ?? null,
        defendantLawyerName: defendantLawyerName ?? null,
        expertName: expertName ?? null,
        feesValue: judicialCase.fees_value,
        feesStatusLabel: judicialCase.fees_status
          ? FINANCIAL_STATUS_LABELS[judicialCase.fees_status]
          : null,
        questions: (questions ?? []).map((q) => ({
          askedByLabel: CASE_ROLE_LABELS[q.asked_by],
          question: q.question_text,
          answer: q.answer_text,
        })),
        diligences: (diligences ?? []).map((d) => ({
          typeLabel: DILIGENCE_TYPE_LABELS[d.type],
          description: d.description,
          scheduledAt: d.scheduled_at,
          doneAt: d.done_at,
          statusLabel: DILIGENCE_STATUS_LABELS[d.status],
        })),
        sections,
        draft: isDraft,
      });
      const safeNumber = judicialCase.case_number.replace(/[^A-Za-z0-9._-]/g, '_');
      const fileName = isDraft
        ? `laudo-borrador-${safeNumber}.pdf`
        : `laudo-${safeNumber}.pdf`;
      downloadPdfBytes(bytes, fileName);
      // Arquiva o PDF no Storage (o deixa o caminho pendente se não está disponível).
      const file = new File([bytes as unknown as BlobPart], fileName, {
        type: 'application/pdf',
      });
      const result = await uploadCaseDocument(companyId, judicialCase.id, file);
      await setReportPath.mutateAsync(result.storagePath);
      setPdfNote(
        result.uploaded
          ? 'PDF baixado e arquivado no Storage.'
          : 'PDF baixado. Storage indisponível: o laudo ficou como «pendente de envio».',
      );
    } catch (error) {
      setPdfError(errorMessage(error));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Laudo pericial</h1>
          <p className="mt-1 text-sm text-slate-500">
            Processo {judicialCase.case_number} —{' '}
            <Link to={`/pericias/${judicialCase.id}`} className="text-emerald-700 hover:underline">
              voltar ao processo
            </Link>
          </p>
          <div className="mt-2">
            <Badge variant={isDraft ? 'warning' : 'success'}>
              {LAUDO_STATUS_LABELS[judicialCase.laudo_status]}
              {isDraft ? ' — RASCUNHO' : ''}
            </Badge>
          </div>
        </div>
      </div>

      {isDraft && (
        <Alert variant="warning">
          Este laudo é um RASCUNHO: não é definitivo até que o perito o revise e o aprove.
          As seções vazias são marcadas como pendentes de redação; a plataforma não redige
          conclusões por você.
        </Alert>
      )}

      <Card>
        <CardHeader title="Seções do laudo" />
        <CardBody>
          <form
            onSubmit={handleSubmit(async (values) => {
              await updateDraft.mutateAsync(values);
            })}
            className="space-y-4"
          >
            <Field
              label="Introdução"
              hint="Redigida pelo perito. Se ficar vazia, o PDF dirá que está pendente."
              error={errors.introduccion?.message}
            >
              <Textarea {...register('introduccion')} rows={4} />
            </Field>
            <Field label="Metodologia" error={errors.metodologia?.message}>
              <Textarea {...register('metodologia')} rows={4} />
            </Field>
            <Field
              label="Conclusão"
              hint="Conclusão técnica do perito. A plataforma nunca a escreve."
              error={errors.conclusion?.message}
            >
              <Textarea {...register('conclusion')} rows={4} />
            </Field>
            <Field label="Esclarecimentos" error={errors.aclaraciones?.message}>
              <Textarea {...register('aclaraciones')} rows={3} />
            </Field>
            {updateDraft.isError && <Alert variant="error">{errorMessage(updateDraft.error)}</Alert>}
            <Button type="submit" variant="secondary" disabled={isSubmitting}>
              Salvar rascunho do laudo
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Pré-visualização ${isDraft ? '(rascunho)' : '(aprovado)'}`} />
        <CardBody className="space-y-4">
          <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800">
            {previewText}
          </pre>
          <p className="text-sm text-slate-600">
            Honorários: {judicialCase.fees_value === null ? 'não informados' : formatBRL(judicialCase.fees_value)}
            {judicialCase.fees_status ? ` (${FINANCIAL_STATUS_LABELS[judicialCase.fees_status]})` : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void downloadPdf()}>
              Baixar PDF {isDraft ? '(rascunho)' : ''}
            </Button>
            {judicialCase.laudo_status === 'draft' && (
              <Button
                variant="secondary"
                onClick={() => underReviewMutation.mutate()}
                disabled={underReviewMutation.isPending}
              >
                Colocar em revisão
              </Button>
            )}
            {(judicialCase.laudo_status === 'draft' ||
              judicialCase.laudo_status === 'under_review') && (
              <Button variant="secondary" onClick={() => setConfirmApproveOpen(true)}>
                Aprovar laudo
              </Button>
            )}
            {judicialCase.laudo_status === 'approved' && (
              <>
                <Button
                  variant="secondary"
                  onClick={() => underReviewMutation.mutate()}
                  disabled={underReviewMutation.isPending}
                >
                  Voltar para revisão
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => deliveredMutation.mutate()}
                  disabled={deliveredMutation.isPending}
                >
                  Marcar como entregue
                </Button>
              </>
            )}
          </div>
          {pdfNote && <p className="text-sm text-slate-600">{pdfNote}</p>}
          {pdfError && <Alert variant="error">{pdfError}</Alert>}
          {(approveMutation.isError || underReviewMutation.isError || deliveredMutation.isError) && (
            <Alert variant="error">
              {errorMessage(
                approveMutation.error ?? underReviewMutation.error ?? deliveredMutation.error,
              )}
            </Alert>
          )}
        </CardBody>
      </Card>

      <Modal
        open={confirmApproveOpen}
        title="Aprovar o laudo"
        onClose={() => setConfirmApproveOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Ao aprovar, este laudo deixa de ser um rascunho e fica registrado que você o
            revisou e aprovou. O PDF gerado a partir de agora não terá mais a marca
            RASCUNHO. Você confirma que revisou o laudo completo?
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                approveMutation.mutate();
                setConfirmApproveOpen(false);
              }}
              disabled={approveMutation.isPending}
            >
              Sim, revisei e aprovo
            </Button>
            <Button variant="secondary" onClick={() => setConfirmApproveOpen(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
