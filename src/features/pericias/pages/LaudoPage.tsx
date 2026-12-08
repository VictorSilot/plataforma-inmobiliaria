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
 * Generador del laudo pericial (Etapa 11).
 *
 * El laudo es SIEMPRE un borrador hasta que el perito lo revisa y lo
 * aprueba en esta pantalla. La vista previa muestra exactamente lo que
 * llevará el PDF: datos del expediente + secciones redactadas por el
 * perito + respuestas a los quesitos. Las secciones vacías aparecen
 * como «Pendiente de redacción por el perito»: la plataforma nunca
 * inventa conclusiones.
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
        No tienes empresa todavía. Crea una empresa para gestionar tus pericias judiciales.
      </Alert>
    );
  }
  if (isLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!judicialCase) return <Alert variant="error">Expediente no encontrado.</Alert>;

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
      // Archiva el PDF en Storage (o deja la ruta pendiente si no está disponible).
      const file = new File([bytes as unknown as BlobPart], fileName, {
        type: 'application/pdf',
      });
      const result = await uploadCaseDocument(companyId, judicialCase.id, file);
      await setReportPath.mutateAsync(result.storagePath);
      setPdfNote(
        result.uploaded
          ? 'PDF descargado y archivado en Storage.'
          : 'PDF descargado. Storage no disponible: el laudo quedó como «pendiente de subir».',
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
            Proceso {judicialCase.case_number} —{' '}
            <Link to={`/pericias/${judicialCase.id}`} className="text-emerald-700 hover:underline">
              volver al expediente
            </Link>
          </p>
          <div className="mt-2">
            <Badge variant={isDraft ? 'warning' : 'success'}>
              {LAUDO_STATUS_LABELS[judicialCase.laudo_status]}
              {isDraft ? ' — BORRADOR' : ''}
            </Badge>
          </div>
        </div>
      </div>

      {isDraft && (
        <Alert variant="warning">
          Este laudo es un BORRADOR: no es definitivo hasta que el perito lo revise y lo apruebe.
          Las secciones vacías se marcan como pendientes de redacción; la plataforma no redacta
          conclusiones por ti.
        </Alert>
      )}

      <Card>
        <CardHeader title="Secciones del laudo" />
        <CardBody>
          <form
            onSubmit={handleSubmit(async (values) => {
              await updateDraft.mutateAsync(values);
            })}
            className="space-y-4"
          >
            <Field
              label="Introducción"
              hint="Redactada por el perito. Si queda vacía, el PDF dirá que está pendiente."
              error={errors.introduccion?.message}
            >
              <Textarea {...register('introduccion')} rows={4} />
            </Field>
            <Field label="Metodología" error={errors.metodologia?.message}>
              <Textarea {...register('metodologia')} rows={4} />
            </Field>
            <Field
              label="Conclusión"
              hint="Conclusión técnica del perito. Nunca la escribe la plataforma."
              error={errors.conclusion?.message}
            >
              <Textarea {...register('conclusion')} rows={4} />
            </Field>
            <Field label="Aclaraciones" error={errors.aclaraciones?.message}>
              <Textarea {...register('aclaraciones')} rows={3} />
            </Field>
            {updateDraft.isError && <Alert variant="error">{errorMessage(updateDraft.error)}</Alert>}
            <Button type="submit" variant="secondary" disabled={isSubmitting}>
              Guardar borrador del laudo
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Vista previa ${isDraft ? '(borrador)' : '(aprobado)'}`} />
        <CardBody className="space-y-4">
          <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800">
            {previewText}
          </pre>
          <p className="text-sm text-slate-600">
            Honorarios: {judicialCase.fees_value === null ? 'no informados' : formatBRL(judicialCase.fees_value)}
            {judicialCase.fees_status ? ` (${FINANCIAL_STATUS_LABELS[judicialCase.fees_status]})` : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void downloadPdf()}>
              Descargar PDF {isDraft ? '(borrador)' : ''}
            </Button>
            {judicialCase.laudo_status === 'draft' && (
              <Button
                variant="secondary"
                onClick={() => underReviewMutation.mutate()}
                disabled={underReviewMutation.isPending}
              >
                Poner en revisión
              </Button>
            )}
            {(judicialCase.laudo_status === 'draft' ||
              judicialCase.laudo_status === 'under_review') && (
              <Button variant="secondary" onClick={() => setConfirmApproveOpen(true)}>
                Aprobar laudo
              </Button>
            )}
            {judicialCase.laudo_status === 'approved' && (
              <>
                <Button
                  variant="secondary"
                  onClick={() => underReviewMutation.mutate()}
                  disabled={underReviewMutation.isPending}
                >
                  Volver a revisión
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => deliveredMutation.mutate()}
                  disabled={deliveredMutation.isPending}
                >
                  Marcar como entregado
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
        title="Aprobar el laudo"
        onClose={() => setConfirmApproveOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Al aprobar, este laudo deja de ser un borrador y queda registrado que tú lo
            revisaste y lo aprobaste. El PDF generado a partir de ahora ya no llevará la marca
            BORRADOR. ¿Confirmas que revisaste el laudo completo?
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                approveMutation.mutate();
                setConfirmApproveOpen(false);
              }}
              disabled={approveMutation.isPending}
            >
              Sí, lo revisé y lo apruebo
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
