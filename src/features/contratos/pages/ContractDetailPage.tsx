import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Modal, Table, TableCell, TableRow } from '@/components/ui';
import { errorMessage, formatDate, formatDateTime } from '@/lib/utils';
import {
  useActivateContract,
  useApproverName,
  useCancelContract,
  useContract,
  useContractParty,
  useContractProperty,
  useContractVersions,
  useGenerateContractDocument,
  useMarkPendingSignature,
  useTemplate,
  useTerminateContract,
} from '../hooks';
import { DocumentPreview } from '../components/DocumentPreview';
import { fillTemplate } from '../services/variables';
import { downloadPdfBytes, generateContractPdf } from '../services/pdf';
import { getContractPdfSignedUrl, isPendingContractPdf } from '../services/storage';
import { CONTRACT_STATUS_LABELS, SIGNATURE_STATUS_LABELS } from '../types';
import type { ContractStatus, ContractVersion } from '../types';

const STATUS_BADGE_VARIANT: Record<
  ContractStatus,
  'success' | 'warning' | 'default' | 'danger' | 'info'
> = {
  draft: 'default',
  pending_signature: 'warning',
  active: 'success',
  expired: 'warning',
  terminated: 'danger',
  cancelled: 'default',
};

type ConfirmAction = 'activate' | 'pending_signature' | 'terminate' | 'cancel' | null;

/**
 * Ficha de contrato (Etapa 6).
 *
 * Muestra las partes, el inmueble, los datos rellenados, la aprobación
 * (quién y cuándo), el PDF y el historial de versiones. La descarga del
 * PDF usa la URL firmada de Storage cuando el archivo está allí; si el
 * PDF quedó pendiente (Storage no configurado), se regenera en el
 * momento desde los datos guardados y se descarga localmente.
 */
export function ContractDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const { data: contract, isLoading, isError, error } = useContract(companyId, id);
  const { data: template } = useTemplate(companyId, contract?.template_id ?? undefined);
  const { data: versions } = useContractVersions(companyId, id);
  const { data: client } = useContractParty(companyId, contract?.client_id ?? undefined);
  const { data: owner } = useContractParty(companyId, contract?.owner_id ?? undefined);
  const { data: property } = useContractProperty(companyId, contract?.property_id ?? undefined);
  const { data: approverName } = useApproverName(companyId, contract?.approved_by);

  const activateMutation = useActivateContract(companyId ?? '', id ?? '');
  const pendingSignatureMutation = useMarkPendingSignature(companyId ?? '', id ?? '');
  const terminateMutation = useTerminateContract(companyId ?? '', id ?? '');
  const cancelMutation = useCancelContract(companyId ?? '', id ?? '');
  const generateMutation = useGenerateContractDocument(companyId ?? '');

  if (companyLoading || isLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">No tienes empresa todavía. Crea una empresa para gestionar tus contratos.</Alert>;
  }
  if (isError || !contract) {
    return (
      <Alert variant="error">
        {error instanceof Error ? error.message : 'Contrato no encontrado o no pertenece a tu empresa.'}
      </Alert>
    );
  }

  const canRegenerate =
    contract.status !== 'terminated' && contract.status !== 'expired' && contract.status !== 'cancelled';
  const latestVersion = versions?.[0];
  const filled = template ? fillTemplate(template.body, contract.data, template.fields_schema) : null;
  const mutationError =
    activateMutation.error ?? pendingSignatureMutation.error ?? terminateMutation.error ?? cancelMutation.error ?? generateMutation.error;

  const runConfirmAction = async () => {
    if (!confirmAction) return;
    try {
      if (confirmAction === 'activate') await activateMutation.mutateAsync();
      if (confirmAction === 'pending_signature') await pendingSignatureMutation.mutateAsync();
      if (confirmAction === 'terminate') await terminateMutation.mutateAsync();
      if (confirmAction === 'cancel') await cancelMutation.mutateAsync();
      setConfirmAction(null);
    } catch {
      // El error queda visible en mutationError; el modal se mantiene abierto.
    }
  };

  /** Descarga el PDF de una versión: URL firmada si existe, regeneración local si no. */
  const downloadVersionPdf = async (version: ContractVersion) => {
    setDownloadError(null);
    setDownloading(true);
    try {
      const signedUrl = await getContractPdfSignedUrl(version.pdf_storage_path);
      if (signedUrl) {
        window.open(signedUrl, '_blank', 'noopener');
        return;
      }
      if (!template) {
        throw new Error('Este contrato no tiene plantilla: no se puede regenerar su PDF sin Storage.');
      }
      const { text } = fillTemplate(template.body, version.data, template.fields_schema);
      const bytes = await generateContractPdf({
        title: contract.title,
        templateName: template.name,
        language: template.language,
        body: text,
        version: version.version_number,
      });
      downloadPdfBytes(bytes, `contrato-${contract.id.slice(0, 8)}-v${version.version_number}.pdf`);
    } catch (err) {
      setDownloadError(errorMessage(err));
    } finally {
      setDownloading(false);
    }
  };

  /** Regenera el documento: crea una versión nueva y descarga el PDF resultante. */
  const handleRegenerate = async () => {
    if (!template) return;
    setDownloadError(null);
    try {
      const result = await generateMutation.mutateAsync({ contract, template });
      downloadPdfBytes(
        result.pdfBytes,
        `contrato-${contract.id.slice(0, 8)}-v${result.version.version_number}.pdf`,
      );
    } catch (err) {
      setDownloadError(errorMessage(err));
    }
  };

  const confirmTexts: Record<Exclude<ConfirmAction, null>, { title: string; body: string; button: string }> = {
    activate: {
      title: 'Activar contrato',
      body: 'Al confirmar, el contrato pasa de borrador a vigente y queda registrado quién lo aprobó y cuándo. Revisa el documento antes de confirmar: un contrato vigente es un compromiso con las partes.',
      button: 'Confirmar activación',
    },
    pending_signature: {
      title: 'Marcar como pendiente de firma',
      body: 'El contrato quedará pendiente de firma. Podrás activarlo cuando las partes lo firmen.',
      button: 'Marcar pendiente de firma',
    },
    terminate: {
      title: 'Rescindir contrato',
      body: 'Al confirmar, el contrato pasa a rescindido. Esta acción no borra el contrato ni su historial de versiones.',
      button: 'Confirmar rescisión',
    },
    cancel: {
      title: 'Cancelar borrador',
      body: 'Al confirmar, el borrador queda cancelado. Esta acción no borra el contrato ni su historial.',
      button: 'Confirmar cancelación',
    },
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{contract.title}</h1>
          <p className="mt-1 text-sm text-slate-500">
            Creado el {formatDate(contract.created_at)} · Actualizado el {formatDate(contract.updated_at)}
          </p>
        </div>
        <Badge variant={STATUS_BADGE_VARIANT[contract.status]}>
          {CONTRACT_STATUS_LABELS[contract.status]}
        </Badge>
      </div>

      {mutationError && <Alert variant="error">{errorMessage(mutationError)}</Alert>}
      {downloadError && <Alert variant="error">{downloadError}</Alert>}
      {contract.pdf_storage_path && isPendingContractPdf(contract.pdf_storage_path) && (
        <Alert variant="warning" title="PDF pendiente de subir a Storage">
          El PDF de este contrato aún no está en Storage (el bucket{' '}
          <code>contract-documents</code> no está disponible). Puedes descargarlo igualmente: se
          regenera en el momento desde los datos guardados.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Partes e inmueble" />
          <CardBody>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Cliente</dt>
                <dd className="text-right font-medium text-slate-900">
                  {client ? (
                    <Link to={`/clientes/${client.id}`} className="text-emerald-700 hover:underline">
                      {client.full_name}
                    </Link>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Propietario</dt>
                <dd className="text-right font-medium text-slate-900">
                  {owner ? (
                    <Link to={`/clientes/${owner.id}`} className="text-emerald-700 hover:underline">
                      {owner.full_name}
                    </Link>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Inmueble</dt>
                <dd className="text-right font-medium text-slate-900">
                  {property ? (
                    <Link to={`/inmuebles/${property.id}`} className="text-emerald-700 hover:underline">
                      {property.code} — {property.title}
                    </Link>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Plantilla</dt>
                <dd className="text-right font-medium text-slate-900">
                  {template ? (
                    <Link to={`/plantillas/${template.id}/editar`} className="text-emerald-700 hover:underline">
                      {template.name} (v{contract.template_version ?? template.version})
                    </Link>
                  ) : (
                    'Contrato libre'
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Aprobado por</dt>
                <dd className="text-right font-medium text-slate-900">
                  {contract.approved_at
                    ? `${approverName ?? 'Usuario'} · ${formatDateTime(contract.approved_at)}`
                    : 'Sin aprobación registrada'}
                </dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Acciones" />
          <CardBody className="flex flex-wrap gap-2">
            {latestVersion && (
              <Button
                variant="secondary"
                loading={downloading}
                onClick={() => void downloadVersionPdf(latestVersion)}
              >
                Descargar PDF (v{latestVersion.version_number})
              </Button>
            )}
            {template && canRegenerate && (
              <Button loading={generateMutation.isPending} onClick={() => void handleRegenerate()}>
                Regenerar PDF (nueva versión)
              </Button>
            )}
            {contract.status === 'draft' && (
              <Button variant="secondary" onClick={() => setConfirmAction('pending_signature')}>
                Marcar pendiente de firma
              </Button>
            )}
            {(contract.status === 'draft' || contract.status === 'pending_signature') && (
              <Button onClick={() => setConfirmAction('activate')}>Activar contrato</Button>
            )}
            {(contract.status === 'active' || contract.status === 'pending_signature') && (
              <Button variant="danger" onClick={() => setConfirmAction('terminate')}>
                Rescindir
              </Button>
            )}
            {contract.status === 'draft' && (
              <Button variant="ghost" onClick={() => setConfirmAction('cancel')}>
                Cancelar borrador
              </Button>
            )}
            <Link to="/contratos">
              <Button variant="ghost">Volver a la lista</Button>
            </Link>
          </CardBody>
        </Card>
      </div>

      {filled && (
        <Card>
          <CardHeader title="Documento (vista previa)" subtitle="Texto rellenado con los datos actuales del contrato." />
          <CardBody>
            <DocumentPreview
              text={filled.text}
              missing={filled.missing}
              templateName={template?.name ?? ''}
              language={template?.language ?? 'es'}
            />
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Historial de versiones"
          subtitle="Cada regeneración crea una versión nueva. Las anteriores se conservan con su PDF."
        />
        <CardBody>
          {(versions ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">
              Todavía no hay versiones: genera el PDF para crear la primera.
            </p>
          ) : (
            <Table headers={['Versión', 'Creada', 'Firma', 'PDF', 'Acciones']} emptyMessage={undefined}>
              {(versions ?? []).map((version) => (
                <TableRow key={version.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">v{version.version_number}</span>
                  </TableCell>
                  <TableCell>{formatDateTime(version.created_at)}</TableCell>
                  <TableCell>{SIGNATURE_STATUS_LABELS[version.signature_status]}</TableCell>
                  <TableCell>
                    {version.pdf_storage_path
                      ? isPendingContractPdf(version.pdf_storage_path)
                        ? 'Pendiente de subir'
                        : 'En Storage'
                      : 'Sin PDF'}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={downloading}
                      onClick={() => void downloadVersionPdf(version)}
                    >
                      Descargar
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>

      <Modal
        open={confirmAction !== null}
        title={confirmAction ? confirmTexts[confirmAction].title : ''}
        onClose={() => setConfirmAction(null)}
      >
        {confirmAction && (
          <>
            <p className="text-sm text-slate-700">{confirmTexts[confirmAction].body}</p>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirmAction(null)}>
                Volver
              </Button>
              <Button
                variant={confirmAction === 'terminate' || confirmAction === 'cancel' ? 'danger' : 'primary'}
                loading={
                  activateMutation.isPending ||
                  pendingSignatureMutation.isPending ||
                  terminateMutation.isPending ||
                  cancelMutation.isPending
                }
                onClick={() => void runConfirmAction()}
              >
                {confirmTexts[confirmAction].button}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
