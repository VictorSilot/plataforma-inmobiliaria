import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { hasAnyRole } from '@/lib/roles';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  Table,
  TableCell,
  TableRow,
} from '@/components/ui';
import { errorMessage, formatBRL, formatDate, formatDateTime } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { PAYMENT_METHOD_LABELS } from '@/features/alquileres/types';
import { RepairItemForm } from '../components/RepairItemForm';
import { RepairQuoteForm } from '../components/RepairQuoteForm';
import { RepairPaymentForm } from '../components/RepairPaymentForm';
import { ReimbursementAgreementForm } from '../components/ReimbursementAgreementForm';
import { ReimbursementForm } from '../components/ReimbursementForm';
import { approveRepair, getRepair, listRepairOptions, setRepairStatus } from '../services/repairs';
import { createRepairItem, listRepairItems, setRepairItemStatus } from '../services/items';
import { createRepairQuote, listRepairQuotes, setRepairQuoteStatus } from '../services/quotes';
import {
  createReimbursementAgreement,
  listReimbursementAgreements,
  listRepairPayments,
  registerReimbursement,
  registerRepairPayment,
} from '../services/payments';
import {
  getProfileDisplayName,
  getRepairDocumentSignedUrl,
  isPendingDocument,
} from '../services/documents';
import { computeRepairTotals } from '../services/totals';
import {
  QUOTE_STATUS_LABELS,
  REIMBURSEMENT_STATUS_LABELS,
  REPAIR_ITEM_STATUS_LABELS,
  REPAIR_KIND_LABELS,
  REPAIR_STATUS_LABELS,
  type RepairDisplayStatus,
  type RepairStatus,
} from '../types';
import { repairApprovalSchema, type RepairApprovalFormValues } from '../validation';

const statusBadge: Record<
  RepairDisplayStatus,
  'success' | 'info' | 'default' | 'warning' | 'danger'
> = {
  planned: 'warning',
  quoted: 'info',
  approved: 'success',
  in_progress: 'info',
  done: 'success',
  reimbursed: 'success',
  cancelled: 'danger',
};

/**
 * Ficha de la reparación (Etapa 9): totales calculados desde los
 * registros reales, historial de aprobación, ítems, presupuestos con
 * comprobantes, pagos con comprobantes y reembolsos.
 *
 * El estado "Reembolsada" es derivado: proyecto concluido + acuerdo
 * de reembolso completo. No existe como valor en la base.
 */
export function RepairDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { companyId } = useCurrentCompany();
  const { profile, roleNames } = useCurrentUser();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [openingDocument, setOpeningDocument] = useState<string | null>(null);

  const canApprove = hasAnyRole(roleNames, ['admin', 'financial']);

  const repairQuery = useQuery({
    queryKey: ['company', companyId, 'repair', id],
    queryFn: () => getRepair(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const itemsQuery = useQuery({
    queryKey: ['company', companyId, 'repair', id, 'items'],
    queryFn: () => listRepairItems(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const quotesQuery = useQuery({
    queryKey: ['company', companyId, 'repair', id, 'quotes'],
    queryFn: () => listRepairQuotes(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const paymentsQuery = useQuery({
    queryKey: ['company', companyId, 'repair', id, 'payments'],
    queryFn: () => listRepairPayments(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const agreementsQuery = useQuery({
    queryKey: ['company', companyId, 'repair', id, 'agreements'],
    queryFn: () => listReimbursementAgreements(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const optionsQuery = useQuery({
    queryKey: ['company', companyId, 'repair-options'],
    queryFn: () => listRepairOptions(companyId as string),
    enabled: Boolean(companyId),
  });

  const repair = repairQuery.data;
  const items = itemsQuery.data ?? [];
  const quotes = quotesQuery.data ?? [];
  const payments = paymentsQuery.data ?? [];
  const agreements = agreementsQuery.data ?? [];
  const totals = repair ? computeRepairTotals(repair, items, payments, agreements) : null;

  const approverQuery = useQuery({
    queryKey: ['company', companyId, 'profile-name', repair?.approved_by],
    queryFn: () => getProfileDisplayName(repair?.approved_by),
    enabled: Boolean(repair?.approved_by),
  });

  const displayStatus: RepairDisplayStatus | null = repair
    ? repair.status === 'done' && agreements.some((a) => a.status === 'fully_reimbursed')
      ? 'reimbursed'
      : repair.status
    : null;

  const approvalForm = useForm<RepairApprovalFormValues>({
    resolver: zodResolver(repairApprovalSchema),
    // `values` (no `defaultValues`): se prellena con el estimado cuando
    // carga el proyecto y se resetea si cambia el proyecto.
    values: { approved_value: repair?.estimated_value ?? repair?.actual_value ?? 0 },
  });

  function invalidateAll() {
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'repair', id] });
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'repairs'] });
  }

  const approveMutation = useMutation({
    mutationFn: (values: RepairApprovalFormValues) =>
      approveRepair(
        companyId as string,
        id as string,
        profile?.id as string,
        values.approved_value,
      ),
    onSuccess: () => {
      setActionError(null);
      invalidateAll();
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  const statusMutation = useMutation({
    mutationFn: (status: RepairStatus) =>
      setRepairStatus(companyId as string, id as string, status),
    onSuccess: () => {
      setActionError(null);
      invalidateAll();
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  const itemMutation = useMutation({
    mutationFn: (values: Parameters<typeof createRepairItem>[2]) =>
      createRepairItem(companyId as string, id as string, values),
    onSuccess: () => invalidateAll(),
    onError: (error) => setActionError(errorMessage(error)),
  });

  const itemStatusMutation = useMutation({
    mutationFn: ({ itemId, status }: { itemId: string; status: 'done' | 'cancelled' }) =>
      setRepairItemStatus(companyId as string, itemId, status),
    onSuccess: () => invalidateAll(),
    onError: (error) => setActionError(errorMessage(error)),
  });

  const quoteMutation = useMutation({
    mutationFn: ({
      values,
      file,
    }: {
      values: Parameters<typeof createRepairQuote>[2];
      file: File | null;
    }) => createRepairQuote(companyId as string, id as string, values, file),
    onSuccess: () => invalidateAll(),
    onError: (error) => setActionError(errorMessage(error)),
  });

  const quoteStatusMutation = useMutation({
    mutationFn: ({
      quoteId,
      status,
    }: {
      quoteId: string;
      status: 'approved' | 'rejected' | 'expired';
    }) => setRepairQuoteStatus(companyId as string, quoteId, status),
    onSuccess: () => invalidateAll(),
    onError: (error) => setActionError(errorMessage(error)),
  });

  const paymentMutation = useMutation({
    mutationFn: ({
      values,
      file,
    }: {
      values: Parameters<typeof registerRepairPayment>[2];
      file: File | null;
    }) =>
      registerRepairPayment(companyId as string, id as string, values, profile?.id ?? null, file),
    onSuccess: () => invalidateAll(),
    onError: (error) => setActionError(errorMessage(error)),
  });

  const agreementMutation = useMutation({
    mutationFn: (values: Parameters<typeof createReimbursementAgreement>[2]) =>
      createReimbursementAgreement(companyId as string, id as string, values),
    onSuccess: () => invalidateAll(),
    onError: (error) => setActionError(errorMessage(error)),
  });

  const reimbursementMutation = useMutation({
    mutationFn: ({ agreementId, amount }: { agreementId: string; amount: number }) =>
      registerReimbursement(companyId as string, agreementId, amount),
    onSuccess: () => invalidateAll(),
    onError: (error) => setActionError(errorMessage(error)),
  });

  async function openDocument(storagePath: string | null) {
    if (!storagePath || isPendingDocument(storagePath)) return;
    setOpeningDocument(storagePath);
    setDocumentError(null);
    try {
      const url = await getRepairDocumentSignedUrl(storagePath);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      else setDocumentError('No se pudo generar el enlace del documento.');
    } catch (error) {
      setDocumentError(errorMessage(error));
    } finally {
      setOpeningDocument(null);
    }
  }

  if (repairQuery.isLoading) return <p className="text-sm text-slate-500">Cargando…</p>;

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'financial']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{repair?.title ?? 'Reparación'}</h1>
            <p className="text-slate-600">
              {repair ? `${repair.property_title} · ${repair.property_code}` : ''} ·{' '}
              {repair ? REPAIR_KIND_LABELS[repair.kind] : ''}
            </p>
          </div>
          {displayStatus && (
            <Badge variant={statusBadge[displayStatus]}>
              {REPAIR_STATUS_LABELS[displayStatus]}
            </Badge>
          )}
        </div>

        {(repairQuery.isError || !repair) && (
          <Alert variant="error">Reparación no encontrada o no pertenece a tu empresa.</Alert>
        )}
        {actionError && <Alert variant="error">{actionError}</Alert>}
        {documentError && <Alert variant="error">{documentError}</Alert>}

        {repair && totals && (
          <>
            <Card>
              <CardHeader
                title="Totales"
                subtitle="Calculados desde los registros reales del proyecto (ítems, pagos y acuerdos)."
              />
              <CardBody>
                <dl className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <dt className="text-sm text-slate-500">Inversión inicial</dt>
                    <dd className="text-lg font-semibold text-slate-900">
                      {formatBRL(totals.initialInvestment)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-slate-500">Gastos adicionales</dt>
                    <dd className="text-lg font-semibold text-slate-900">
                      {formatBRL(totals.additionalExpenses)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-slate-500">Total invertido</dt>
                    <dd className="text-lg font-semibold text-slate-900">
                      {formatBRL(totals.totalInvested)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-slate-500">Total pagado</dt>
                    <dd className="text-lg font-semibold text-slate-900">
                      {formatBRL(totals.totalPaid)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-slate-500">Reembolsado</dt>
                    <dd className="text-lg font-semibold text-slate-900">
                      {formatBRL(totals.reimbursedValue)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-slate-500">Saldo pendiente</dt>
                    <dd className="text-lg font-semibold text-slate-900">
                      {formatBRL(totals.pendingBalance)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-slate-500">Fecha prevista de recuperación</dt>
                    <dd className="text-lg font-semibold text-slate-900">
                      {totals.expectedRecoveryDate
                        ? formatDate(totals.expectedRecoveryDate)
                        : 'Sin fecha prevista'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-slate-500">Inmueble / alquiler</dt>
                    <dd className="text-sm text-slate-900">
                      {repair.property_address}
                      <span className="block text-xs text-slate-500">
                        {repair.rental_label ?? 'Sin alquiler vinculado'}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-slate-500">Propietario</dt>
                    <dd className="text-sm text-slate-900">
                      {repair.owner_name ?? 'Sin propietario vinculado'}
                    </dd>
                  </div>
                </dl>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Aprobación del gasto"
                subtitle="Quién aprobó, cuándo y por cuánto queda registrado."
              />
              <CardBody>
                {repair.status === 'planned' || repair.status === 'quoted' ? (
                  canApprove ? (
                    <form
                      onSubmit={approvalForm.handleSubmit((values) =>
                        approveMutation.mutate(values),
                      )}
                      className="flex flex-wrap items-end gap-4"
                    >
                      <div className="w-64">
                        <Field
                          label="Valor aprobado (R$)"
                          hint="El reembolso nunca podrá superar este valor."
                          error={approvalForm.formState.errors.approved_value?.message}
                        >
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0,00"
                            {...approvalForm.register('approved_value', { valueAsNumber: true })}
                          />
                        </Field>
                      </div>
                      <Button type="submit" loading={approveMutation.isPending}>
                        Aprobar gasto
                      </Button>
                    </form>
                  ) : (
                    <Alert variant="info">
                      Este gasto está pendiente de aprobación. Solo un administrador o el
                      responsable financiero puede aprobarlo.
                    </Alert>
                  )
                ) : repair.approved_by ? (
                  <div className="space-y-1 text-sm">
                    <p>
                      <span className="font-medium text-slate-900">Aprobado por: </span>
                      {approverQuery.data ?? 'Usuario'}
                    </p>
                    <p>
                      <span className="font-medium text-slate-900">Fecha: </span>
                      {repair.approved_at ? formatDateTime(repair.approved_at) : '—'}
                    </p>
                    <p>
                      <span className="font-medium text-slate-900">Valor aprobado: </span>
                      {formatBRL(repair.approved_value)}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">Sin registro de aprobación.</p>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  {repair.status === 'approved' && (
                    <Button
                      variant="secondary"
                      onClick={() => statusMutation.mutate('in_progress')}
                      loading={statusMutation.isPending}
                    >
                      Iniciar ejecución
                    </Button>
                  )}
                  {repair.status === 'in_progress' && (
                    <Button
                      variant="secondary"
                      onClick={() => statusMutation.mutate('done')}
                      loading={statusMutation.isPending}
                    >
                      Marcar como concluida
                    </Button>
                  )}
                  {(repair.status === 'planned' ||
                    repair.status === 'quoted' ||
                    repair.status === 'approved' ||
                    repair.status === 'in_progress') && (
                    <Button
                      variant="danger"
                      onClick={() => statusMutation.mutate('cancelled')}
                      loading={statusMutation.isPending}
                    >
                      Cancelar proyecto
                    </Button>
                  )}
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Ítems"
                subtitle="Detalle del trabajo: qué se hace, cuánto y a qué valor."
              />
              <CardBody>
                <Table
                  headers={['Descripción', 'Cantidad', 'Valor unitario', 'Total', 'Estado', '']}
                  emptyMessage="Sin ítems todavía."
                >
                  {items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>{item.description}</TableCell>
                      <TableCell>{item.quantity}</TableCell>
                      <TableCell>{formatBRL(item.unit_value)}</TableCell>
                      <TableCell>{formatBRL(item.total_value)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            item.status === 'done'
                              ? 'success'
                              : item.status === 'cancelled'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {REPAIR_ITEM_STATUS_LABELS[item.status]}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {item.status === 'pending' && (
                          <button
                            type="button"
                            className="text-emerald-700 hover:underline"
                            onClick={() =>
                              itemStatusMutation.mutate({ itemId: item.id, status: 'done' })
                            }
                          >
                            Marcar concluido
                          </button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </Table>
                <div className="mt-4 border-t border-slate-200 pt-4">
                  <RepairItemForm
                    options={optionsQuery.data ?? { properties: [], contacts: [], rentals: [] }}
                    onSubmit={(values) => itemMutation.mutate(values)}
                    submitting={itemMutation.isPending}
                    submitError={null}
                  />
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Presupuestos y comprobantes"
                subtitle="Presupuestos de proveedores con su documento (PDF o foto) en Storage."
              />
              <CardBody>
                {documentError && <Alert variant="error">{documentError}</Alert>}
                <Table
                  headers={['Valor', 'Válido hasta', 'Documento', 'Estado', '']}
                  emptyMessage="Sin presupuestos todavía."
                >
                  {quotes.map((quote) => (
                    <TableRow key={quote.id}>
                      <TableCell>{formatBRL(quote.value)}</TableCell>
                      <TableCell>
                        {quote.valid_until ? formatDate(quote.valid_until) : '—'}
                      </TableCell>
                      <TableCell>
                        {!quote.document_storage_path ? (
                          'Sin documento'
                        ) : isPendingDocument(quote.document_storage_path) ? (
                          <Badge variant="warning">Documento pendiente de subir</Badge>
                        ) : (
                          <button
                            type="button"
                            className="text-emerald-700 hover:underline"
                            disabled={openingDocument === quote.document_storage_path}
                            onClick={() => void openDocument(quote.document_storage_path)}
                          >
                            {openingDocument === quote.document_storage_path
                              ? 'Abriendo…'
                              : 'Ver documento'}
                          </button>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            quote.status === 'approved'
                              ? 'success'
                              : quote.status === 'rejected'
                                ? 'danger'
                                : 'default'
                          }
                        >
                          {QUOTE_STATUS_LABELS[quote.status]}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {quote.status === 'pending' && (
                          <span className="flex gap-3">
                            <button
                              type="button"
                              className="text-emerald-700 hover:underline"
                              onClick={() =>
                                quoteStatusMutation.mutate({
                                  quoteId: quote.id,
                                  status: 'approved',
                                })
                              }
                            >
                              Aprobar
                            </button>
                            <button
                              type="button"
                              className="text-red-700 hover:underline"
                              onClick={() =>
                                quoteStatusMutation.mutate({
                                  quoteId: quote.id,
                                  status: 'rejected',
                                })
                              }
                            >
                              Rechazar
                            </button>
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </Table>
                <div className="mt-4 border-t border-slate-200 pt-4">
                  <RepairQuoteForm
                    options={optionsQuery.data ?? { properties: [], contacts: [], rentals: [] }}
                    onSubmit={(values, file) => quoteMutation.mutate({ values, file })}
                    submitting={quoteMutation.isPending}
                    submitError={null}
                  />
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Pagos registrados"
                subtitle="Registro manual de pagos ya realizados (la plataforma no ejecuta pagos)."
              />
              <CardBody>
                <Table
                  headers={['Fecha', 'Valor', 'Método', 'Comprobante']}
                  emptyMessage="Sin pagos registrados todavía."
                >
                  {payments.map((payment) => (
                    <TableRow key={payment.id}>
                      <TableCell>{formatDate(payment.paid_at)}</TableCell>
                      <TableCell>{formatBRL(payment.value)}</TableCell>
                      <TableCell>
                        {payment.payment_method
                          ? PAYMENT_METHOD_LABELS[payment.payment_method]
                          : '—'}
                      </TableCell>
                      <TableCell>
                        {!payment.receipt_storage_path ? (
                          'Sin comprobante'
                        ) : isPendingDocument(payment.receipt_storage_path) ? (
                          <Badge variant="warning">Comprobante pendiente de subir</Badge>
                        ) : (
                          <button
                            type="button"
                            className="text-emerald-700 hover:underline"
                            disabled={openingDocument === payment.receipt_storage_path}
                            onClick={() => void openDocument(payment.receipt_storage_path)}
                          >
                            {openingDocument === payment.receipt_storage_path
                              ? 'Abriendo…'
                              : 'Ver comprobante'}
                          </button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </Table>
                <div className="mt-4 border-t border-slate-200 pt-4">
                  <RepairPaymentForm
                    onSubmit={(values, file) => paymentMutation.mutate({ values, file })}
                    submitting={paymentMutation.isPending}
                    submitError={null}
                  />
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Reembolsos"
                subtitle="Acuerdos de reembolso al inquilino o al propietario. Nunca se reembolsa más que el gasto aprobado."
              />
              <CardBody>
                <Table
                  headers={[
                    'Destinatario',
                    'Invertido',
                    'Reembolsado',
                    'Saldo',
                    'Recuperación prevista',
                    'Estado',
                    '',
                  ]}
                  emptyMessage="Sin acuerdos de reembolso todavía."
                >
                  {agreements.map((agreement) => (
                    <TableRow key={agreement.id}>
                      <TableCell>{agreement.recipient_name ?? 'Sin destinatario'}</TableCell>
                      <TableCell>{formatBRL(agreement.invested_value)}</TableCell>
                      <TableCell>{formatBRL(agreement.reimbursed_value)}</TableCell>
                      <TableCell>{formatBRL(agreement.balance_value)}</TableCell>
                      <TableCell>
                        {agreement.expected_recovery_date
                          ? formatDate(agreement.expected_recovery_date)
                          : '—'}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            agreement.status === 'fully_reimbursed'
                              ? 'success'
                              : agreement.status === 'cancelled'
                                ? 'danger'
                                : 'info'
                          }
                        >
                          {REIMBURSEMENT_STATUS_LABELS[agreement.status]}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {agreement.status === 'active' && (
                          <ReimbursementForm
                            agreement={agreement}
                            onSubmit={(values) =>
                              reimbursementMutation.mutate({
                                agreementId: agreement.id,
                                amount: values.amount,
                              })
                            }
                            submitting={reimbursementMutation.isPending}
                            submitError={null}
                          />
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </Table>
                <div className="mt-4 border-t border-slate-200 pt-4">
                  <ReimbursementAgreementForm
                    project={repair}
                    options={optionsQuery.data ?? { properties: [], contacts: [], rentals: [] }}
                    onSubmit={(values) => agreementMutation.mutate(values)}
                    submitting={agreementMutation.isPending}
                    submitError={null}
                  />
                </div>
              </CardBody>
            </Card>
          </>
        )}

        <Link to="/reparaciones" className="text-sm text-emerald-700 hover:underline">
          ← Volver a reparaciones
        </Link>
      </div>
    </RequireRole>
  );
}
