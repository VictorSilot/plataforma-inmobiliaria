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
  useContractBrokers,
  useContractParty as usePartyById,
  useMarkPendingSignature,
  useRegisterSignedContract,
  useTemplate,
  useTerminateContract,
} from '../hooks';
import { DocumentPreview } from '../components/DocumentPreview';
import { fillTemplate } from '../services/variables';
import { downloadPdfBytes, generateContractPdf } from '../services/pdf';
import { getContractPdfSignedUrl, isPendingContractPdf, uploadSignedContractPdf } from '../services/storage';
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
 * Ficha do contrato (Etapa 6).
 *
 * Mostra as partes, o imóvel, os dados preenchidos, a aprovação
 * (quem e quando), o PDF e o histórico de versões. O download do
 * PDF usa a URL assinada do Storage quando o arquivo está lá; se o
 * PDF ficou pendente (Storage não configurado), ele é regenerado na
 * hora a partir dos dados guardados e baixado localmente.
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
  const registerSignedMutation = useRegisterSignedContract(companyId ?? '', id ?? '');
  const { data: guarantor } = usePartyById(companyId, contract?.guarantor_id ?? undefined);
  const { data: brokers } = useContractBrokers(companyId);
  const broker = (brokers ?? []).find((b) => b.id === contract?.broker_id) ?? null;
  const [signedFile, setSignedFile] = useState<File | null>(null);
  const [signedError, setSignedError] = useState<string | null>(null);
  const [uploadingSigned, setUploadingSigned] = useState(false);

  if (companyLoading || isLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">Você ainda não tem empresa. Crie uma empresa para gerenciar seus contratos.</Alert>;
  }
  if (isError || !contract) {
    return (
      <Alert variant="error">
        {error instanceof Error ? error.message : 'Contrato não encontrado ou não pertence à sua empresa.'}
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
      // O erro fica visível em mutationError; o modal permanece aberto.
    }
  };

  /** Baixa o PDF de uma versão: URL assinada se existir, regeneração local se não. */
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
        throw new Error('Este contrato não tem modelo: não é possível regenerar seu PDF sem o Storage.');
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

  /** Regenera o documento: cria uma nova versão e baixa o PDF resultante. */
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
      title: 'Ativar contrato',
      body: 'Ao confirmar, o contrato passa de rascunho a vigente e fica registrado quem o aprovou e quando. Revise o documento antes de confirmar: um contrato vigente é um compromisso com as partes.',
      button: 'Confirmar ativação',
    },
    pending_signature: {
      title: 'Marcar como pendente de assinatura',
      body: 'O contrato ficará pendente de assinatura. Você poderá ativá-lo quando as partes o assinarem.',
      button: 'Marcar pendente de assinatura',
    },
    terminate: {
      title: 'Rescindir contrato',
      body: 'Ao confirmar, o contrato passa a rescindido. Esta ação não apaga o contrato nem seu histórico de versões.',
      button: 'Confirmar rescisão',
    },
    cancel: {
      title: 'Cancelar rascunho',
      body: 'Ao confirmar, o rascunho fica cancelado. Esta ação não apaga o contrato nem seu histórico.',
      button: 'Confirmar cancelamento',
    },
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{contract.title}</h1>
          <p className="mt-1 text-sm text-slate-500">
            Criado em {formatDate(contract.created_at)} · Atualizado em {formatDate(contract.updated_at)}
          </p>
        </div>
        <Badge variant={STATUS_BADGE_VARIANT[contract.status]}>
          {CONTRACT_STATUS_LABELS[contract.status]}
        </Badge>
      </div>

      {mutationError && <Alert variant="error">{errorMessage(mutationError)}</Alert>}
      {downloadError && <Alert variant="error">{downloadError}</Alert>}
      {contract.pdf_storage_path && isPendingContractPdf(contract.pdf_storage_path) && (
        <Alert variant="warning" title="PDF pendente de envio ao Storage">
          O PDF deste contrato ainda não está no Storage (o bucket{' '}
          <code>contract-documents</code> não está disponível). Você pode baixá-lo mesmo assim: ele é
          regenerado na hora a partir dos dados guardados.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Partes e imóvel" />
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
                <dt className="text-slate-500">Proprietário</dt>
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
                <dt className="text-slate-500">Imóvel</dt>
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
                <dt className="text-slate-500">Fiador</dt>
                <dd className="text-right font-medium text-slate-900">
                  {guarantor ? (
                    <Link to={`/clientes/${guarantor.id}`} className="text-emerald-700 hover:underline">
                      {guarantor.full_name}
                    </Link>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Corretor</dt>
                <dd className="text-right font-medium text-slate-900">
                  {broker ? `${broker.full_name} · CRECI ${broker.creci} ${broker.creci_state}` : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Modelo</dt>
                <dd className="text-right font-medium text-slate-900">
                  {template ? (
                    <Link to={`/plantillas/${template.id}/editar`} className="text-emerald-700 hover:underline">
                      {template.name} (v{contract.template_version ?? template.version})
                    </Link>
                  ) : (
                    'Contrato livre'
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Aprovado por</dt>
                <dd className="text-right font-medium text-slate-900">
                  {contract.approved_at
                    ? `${approverName ?? 'Usuário'} · ${formatDateTime(contract.approved_at)}`
                    : 'Sem aprovação registrada'}
                </dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Ações" />
          <CardBody className="flex flex-wrap gap-2">
            {latestVersion && (
              <Button
                variant="secondary"
                loading={downloading}
                onClick={() => void downloadVersionPdf(latestVersion)}
              >
                Baixar PDF (v{latestVersion.version_number})
              </Button>
            )}
            {template && canRegenerate && (
              <Button loading={generateMutation.isPending} onClick={() => void handleRegenerate()}>
                Regenerar PDF (nova versão)
              </Button>
            )}
            {contract.status === 'draft' && (
              <Button variant="secondary" onClick={() => setConfirmAction('pending_signature')}>
                Marcar pendente de assinatura
              </Button>
            )}
            {(contract.status === 'draft' || contract.status === 'pending_signature') && (
              <Button onClick={() => setConfirmAction('activate')}>Ativar contrato</Button>
            )}
            {(contract.status === 'active' || contract.status === 'pending_signature') && (
              <Button variant="danger" onClick={() => setConfirmAction('terminate')}>
                Rescindir
              </Button>
            )}
            {contract.status === 'draft' && (
              <Button variant="ghost" onClick={() => setConfirmAction('cancel')}>
                Cancelar rascunho
              </Button>
            )}
            <Link to="/contratos">
              <Button variant="ghost">Voltar à lista</Button>
            </Link>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Assinatura gov.br"
          subtitle="Baixe o PDF final, assine no gov.br e suba aqui a versão assinada. A plataforma não simula assinatura."
        />
        <CardBody className="space-y-3">
          {contract.signed_pdf_storage_path ? (
            <Alert variant="success">
              Versão assinada registrada
              {contract.signature_provider ? ` via ${contract.signature_provider}` : ''}
              {contract.signed_at ? ` em ${formatDateTime(contract.signed_at)}` : ''}.
              {isPendingContractPdf(contract.signed_pdf_storage_path)
                ? ' O arquivo ficou pendente de envio ao Storage; suba-o de novo quando o bucket estiver disponível.'
                : ''}
            </Alert>
          ) : (
            <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
              <li>Baixe o PDF final deste contrato (botão acima).</li>
              <li>
                Assine em{' '}
                <a
                  href="https://www.gov.br/governodigital/pt-br/assinatura-eletronica"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-emerald-700 hover:underline"
                >
                  assinatura eletrônica gov.br
                </a>{' '}
                com a conta gov.br de cada parte.
              </li>
              <li>Suba abaixo o PDF já assinado: ele fica como versão final deste contrato.</li>
            </ol>
          )}
          {signedError && <Alert variant="error">{signedError}</Alert>}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              accept="application/pdf"
              aria-label="PDF assinado no gov.br"
              onChange={(event) => setSignedFile(event.target.files?.[0] ?? null)}
              className="text-sm text-slate-600"
            />
            <Button
              loading={uploadingSigned || registerSignedMutation.isPending}
              disabled={!signedFile}
              onClick={() => {
                if (!signedFile || !companyId) return;
                setSignedError(null);
                setUploadingSigned(true);
                void uploadSignedContractPdf(companyId, contract.id, signedFile)
                  .then((result) =>
                    registerSignedMutation.mutateAsync({
                      signedPdfStoragePath: result.storagePath,
                      provider: 'gov.br',
                    }),
                  )
                  .then(() => setSignedFile(null))
                  .catch((err: unknown) => setSignedError(errorMessage(err)))
                  .finally(() => setUploadingSigned(false));
              }}
            >
              Registrar versão assinada
            </Button>
            {contract.signed_pdf_storage_path && !isPendingContractPdf(contract.signed_pdf_storage_path) && (
              <Button
                variant="secondary"
                onClick={() =>
                  void getContractPdfSignedUrl(contract.signed_pdf_storage_path).then((url) => {
                    if (url) window.open(url, '_blank', 'noopener');
                  })
                }
              >
                Baixar PDF assinado
              </Button>
            )}
          </div>
        </CardBody>
      </Card>

      {filled && (
        <Card>
          <CardHeader title="Documento (prévia)" subtitle="Texto preenchido com os dados atuais do contrato." />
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
          title="Histórico de versões"
          subtitle="Cada regeneração cria uma nova versão. As anteriores são conservadas com seu PDF."
        />
        <CardBody>
          {(versions ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">
              Ainda não há versões: gere o PDF para criar a primeira.
            </p>
          ) : (
            <Table headers={['Versão', 'Criada', 'Assinatura', 'PDF', 'Ações']} emptyMessage={undefined}>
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
                        ? 'Pendente de envio'
                        : 'No Storage'
                      : 'Sem PDF'}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={downloading}
                      onClick={() => void downloadVersionPdf(version)}
                    >
                      Baixar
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
                Voltar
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
