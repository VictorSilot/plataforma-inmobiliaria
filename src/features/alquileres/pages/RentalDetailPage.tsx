import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import {
  Alert, Badge, Button, Card, CardBody, CardHeader, Field, Input, Modal, Select,
  Table, TableCell, TableRow,
} from '@/components/ui';
import { formatBRL, formatDate } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { computeChargePending } from '../services/money';
import { correctPayment, getChargeDisplayStatus, listReceiptsByRental } from '../services/payments';
import {
  createMonthlyCharge, dueDateForMonth, getRental, listChargesByRental, listPaymentsByRental, setRentalStatus,
} from '../services/rentals';
import { listSettlementsByRental } from '../services/settlements';
import {
  CHARGE_DISPLAY_STATUS_LABELS, CHARGE_DISPLAY_STATUS_VARIANTS, GUARANTEE_TYPE_LABELS,
  PAYMENT_METHOD_LABELS, RENTAL_CONTRACT_STATUS_LABELS, RENT_CHARGE_STATUS_LABELS,
  SETTLEMENT_STATUS_LABELS,
  type RentCharge, type RentPayment, type RentalContractStatus,
} from '../types';
import {
  paymentCorrectionSchema, rentChargeSchema,
  type PaymentCorrectionFormValues, type RentChargeFormValues,
} from '../validation';

/**
 * Ficha del alquiler (Etapa 7): datos del contrato, cargos mensuales
 * con su estado y saldo, historial de pagos (con corrección con
 * trazabilidad), recibos y liquidaciones.
 */
export function RentalDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { companyId } = useCurrentCompany();
  const queryClient = useQueryClient();
  const [chargeError, setChargeError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [correctingPayment, setCorrectingPayment] = useState<RentPayment | null>(null);
  const [correctionError, setCorrectionError] = useState<string | null>(null);

  const rentalQuery = useQuery({
    queryKey: ['company', companyId, 'rental', id],
    queryFn: () => getRental(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const chargesQuery = useQuery({
    queryKey: ['company', companyId, 'rental', id, 'charges'],
    queryFn: () => listChargesByRental(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const paymentsQuery = useQuery({
    queryKey: ['company', companyId, 'rental', id, 'payments'],
    queryFn: () => listPaymentsByRental(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const receiptsQuery = useQuery({
    queryKey: ['company', companyId, 'rental', id, 'receipts'],
    queryFn: () => listReceiptsByRental(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const settlementsQuery = useQuery({
    queryKey: ['company', companyId, 'rental', id, 'settlements'],
    queryFn: () => listSettlementsByRental(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });

  const rental = rentalQuery.data;
  const charges = chargesQuery.data ?? [];
  const payments = paymentsQuery.data ?? [];
  const receipts = receiptsQuery.data ?? [];
  const settlements = settlementsQuery.data ?? [];

  const chargeForm = useForm<RentChargeFormValues>({
    resolver: zodResolver(rentChargeSchema),
    defaultValues: {
      reference_month: new Date().toISOString().slice(0, 7),
      due_date: '',
      expected_value: undefined,
      correction_value: 0,
      discount_value: 0,
    },
  });

  const correctionForm = useForm<PaymentCorrectionFormValues>({
    resolver: zodResolver(paymentCorrectionSchema),
    defaultValues: {
      value: undefined,
      paid_at: '',
      payment_method: 'pix',
      reference: '',
      reason: '',
    },
  });

  const statusMutation = useMutation({
    mutationFn: (status: RentalContractStatus) => setRentalStatus(id as string, status),
    onSuccess: () => {
      setStatusError(null);
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'rental', id] });
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'rentals'] });
    },
    onError: (error) => setStatusError(error instanceof Error ? error.message : 'No se pudo cambiar el estado.'),
  });

  async function onCreateCharge(values: RentChargeFormValues) {
    if (!companyId || !rental) return;
    setChargeError(null);
    try {
      await createMonthlyCharge(companyId, rental, values);
      chargeForm.reset({
        reference_month: values.reference_month,
        due_date: '',
        expected_value: undefined,
        correction_value: 0,
        discount_value: 0,
      });
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'rental', id, 'charges'] });
    } catch (error) {
      setChargeError(error instanceof Error ? error.message : 'No se pudo crear el cargo.');
    }
  }

  async function onCorrectPayment(values: PaymentCorrectionFormValues) {
    if (!correctingPayment) return;
    const charge = charges.find((c) => c.id === correctingPayment.rent_charge_id);
    if (!charge) return;
    setCorrectionError(null);
    try {
      await correctPayment(correctingPayment, charge, values);
      setCorrectingPayment(null);
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'rental', id, 'payments'] });
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'rental', id, 'charges'] });
    } catch (error) {
      setCorrectionError(error instanceof Error ? error.message : 'No se pudo corregir el pago.');
    }
  }

  function openCorrection(payment: RentPayment) {
    setCorrectingPayment(payment);
    setCorrectionError(null);
    correctionForm.reset({
      value: payment.value,
      paid_at: String(payment.paid_at).slice(0, 10),
      payment_method: payment.payment_method,
      reference: payment.reference ?? '',
      reason: '',
    });
  }

  function suggestDueDate(referenceMonth: string) {
    if (!rental || !/^\d{4}-\d{2}$/.test(referenceMonth)) return;
    chargeForm.setValue('due_date', dueDateForMonth(referenceMonth, rental.due_day));
    chargeForm.setValue('expected_value', rental.monthly_value);
  }

  if (rentalQuery.isLoading) {
    return <p className="text-slate-600">Cargando alquiler…</p>;
  }
  if (rentalQuery.isError || !rental) {
    return <Alert variant="error">No se pudo cargar el alquiler.</Alert>;
  }

  const hasLateRule = rental.fine_percent !== null || rental.interest_percent_monthly !== null;
  const totalPending = charges.reduce(
    (sum, charge) =>
      sum +
      computeChargePending({
        expectedValue: charge.expected_value,
        fineValue: charge.fine_value,
        interestValue: charge.interest_value,
        correctionValue: charge.correction_value,
        discountValue: charge.discount_value,
        paidValue: charge.paid_value,
      }),
    0,
  );

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'financial']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{rental.property_title}</h1>
            <p className="text-slate-600">
              {rental.property_code} · {rental.property_address}
            </p>
            <p className="text-slate-600">
              Inquilino: {rental.tenant_name} · Propietario: {rental.owner_name}
              {rental.broker_name ? ` · Corredor: ${rental.broker_name}` : ''}
            </p>
          </div>
          <Badge variant={rental.status === 'active' ? 'success' : 'default'}>
            {RENTAL_CONTRACT_STATUS_LABELS[rental.status]}
          </Badge>
        </div>

        <Card>
          <CardHeader title="Contrato de alquiler" subtitle="Valores y reglas definidos en el contrato." />
          <CardBody>
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-slate-500">Valor mensual</dt>
                <dd className="font-medium text-slate-900">{formatBRL(rental.monthly_value)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Día de vencimiento</dt>
                <dd className="font-medium text-slate-900">Día {rental.due_day}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Vigencia</dt>
                <dd className="font-medium text-slate-900">
                  {formatDate(rental.start_date)} — {formatDate(rental.end_date)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Garantía</dt>
                <dd className="font-medium text-slate-900">
                  {GUARANTEE_TYPE_LABELS[rental.guarantee_type]}
                  {rental.guarantee_details ? ` — ${rental.guarantee_details}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Comisión de administración</dt>
                <dd className="font-medium text-slate-900">
                  {rental.admin_commission_percent !== null
                    ? `${rental.admin_commission_percent} %`
                    : 'Sin comisión configurada'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Reajuste</dt>
                <dd className="font-medium text-slate-900">
                  {rental.adjustment_index
                    ? `${rental.adjustment_index}${rental.adjustment_period_months ? ` cada ${rental.adjustment_period_months} meses` : ''}`
                    : 'Sin reajuste definido'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Regla de mora</dt>
                <dd className="font-medium text-slate-900">
                  {hasLateRule
                    ? [
                        rental.fine_percent !== null ? `Multa ${rental.fine_percent} %` : null,
                        rental.interest_percent_monthly !== null
                          ? `Interés ${rental.interest_percent_monthly} %/mes`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : 'Sin regla de mora configurada'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Saldo pendiente total</dt>
                <dd className="font-medium text-slate-900">{formatBRL(totalPending)}</dd>
              </div>
            </dl>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <label className="text-sm text-slate-600" htmlFor="rental-status">
                Cambiar estado:
              </label>
              <Select
                id="rental-status"
                value={rental.status}
                onChange={(event) => statusMutation.mutate(event.target.value as RentalContractStatus)}
                disabled={statusMutation.isPending}
              >
                {Object.entries(RENTAL_CONTRACT_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
              {statusError && <span className="text-sm text-red-700">{statusError}</span>}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Cargos mensuales" subtitle="Un cargo por mes. El estado se calcula con vencimiento, pagos y saldo pendiente." />
          <CardBody>
            <form onSubmit={chargeForm.handleSubmit(onCreateCharge)} className="mb-4 space-y-3">
              {chargeError && <Alert variant="error">{chargeError}</Alert>}
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Mes (AAAA-MM)" error={chargeForm.formState.errors.reference_month?.message}>
                  <Input
                    placeholder="2026-12"
                    {...chargeForm.register('reference_month', {
                      onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
                        suggestDueDate(event.target.value),
                    })}
                  />
                </Field>
                <Field label="Vencimiento" error={chargeForm.formState.errors.due_date?.message}>
                  <Input type="date" {...chargeForm.register('due_date')} />
                </Field>
                <Field label="Valor esperado (R$)" error={chargeForm.formState.errors.expected_value?.message}>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    {...chargeForm.register('expected_value', { valueAsNumber: true })}
                  />
                </Field>
                <div className="flex items-end">
                  <Button type="submit" loading={chargeForm.formState.isSubmitting}>
                    Generar cargo
                  </Button>
                </div>
              </div>
            </form>
            <Table
              headers={['Mes', 'Vencimiento', 'Esperado', 'Multa / Interés', 'Pagado', 'Pendiente', 'Estado', '']}
              emptyMessage={chargesQuery.isLoading ? 'Cargando…' : 'Todavía no hay cargos para este alquiler.'}
            >
              {charges.map((charge: RentCharge) => {
                const display = getChargeDisplayStatus(charge);
                const pending = computeChargePending({
                  expectedValue: charge.expected_value,
                  fineValue: charge.fine_value,
                  interestValue: charge.interest_value,
                  correctionValue: charge.correction_value,
                  discountValue: charge.discount_value,
                  paidValue: charge.paid_value,
                });
                return (
                  <TableRow key={charge.id}>
                    <TableCell>{charge.reference_month}</TableCell>
                    <TableCell>
                      {formatDate(charge.due_date)}
                      {charge.days_late > 0 && (
                        <span className="block text-xs text-red-700">{charge.days_late} día(s) de atraso</span>
                      )}
                    </TableCell>
                    <TableCell>{formatBRL(charge.expected_value)}</TableCell>
                    <TableCell>
                      {formatBRL(charge.fine_value + charge.interest_value)}
                      {charge.discount_value > 0 && (
                        <span className="block text-xs text-slate-500">
                          Desc. {formatBRL(charge.discount_value)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>{formatBRL(charge.paid_value)}</TableCell>
                    <TableCell>{formatBRL(pending)}</TableCell>
                    <TableCell>
                      <Badge variant={CHARGE_DISPLAY_STATUS_VARIANTS[display]}>
                        {CHARGE_DISPLAY_STATUS_LABELS[display]}
                      </Badge>
                      <span className="block text-xs text-slate-500">
                        {RENT_CHARGE_STATUS_LABELS[charge.status]}
                      </span>
                    </TableCell>
                    <TableCell>
                      {charge.status !== 'cancelled' && pending > 0 && (
                        <Link
                          to={`/alquileres/${rental.id}/pagar/${charge.id}`}
                          className="text-emerald-700 hover:underline"
                        >
                          Registrar pago
                        </Link>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </Table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Pagos registrados" subtitle="Pagos manuales con su comprobante. Un pago erróneo se corrige, nunca se borra." />
          <CardBody>
            <Table
              headers={['Fecha', 'Valor', 'Método', 'Referencia', '']}
              emptyMessage={paymentsQuery.isLoading ? 'Cargando…' : 'Todavía no hay pagos registrados.'}
            >
              {payments.map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell>{formatDate(payment.paid_at)}</TableCell>
                  <TableCell>{formatBRL(payment.value)}</TableCell>
                  <TableCell>
                    {payment.payment_method ? PAYMENT_METHOD_LABELS[payment.payment_method] : '—'}
                  </TableCell>
                  <TableCell>
                    <span className="block max-w-xs truncate" title={payment.reference ?? ''}>
                      {payment.reference ?? '—'}
                    </span>
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="sm" onClick={() => openCorrection(payment)}>
                      Corregir
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </CardBody>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Recibos" subtitle="Un recibo por pago, con su PDF." />
            <CardBody>
              <Table
                headers={['Número', 'Emitido', 'Estado', '']}
                emptyMessage={receiptsQuery.isLoading ? 'Cargando…' : 'Todavía no hay recibos.'}
              >
                {receipts.map((receipt) => (
                  <TableRow key={receipt.id}>
                    <TableCell>{receipt.receipt_number}</TableCell>
                    <TableCell>{formatDate(receipt.issued_at)}</TableCell>
                    <TableCell>
                      <Badge variant={receipt.status === 'issued' ? 'success' : 'default'}>
                        {receipt.status === 'issued' ? 'Emitido' : 'Cancelado'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Link to={`/alquileres/recibos/${receipt.id}`} className="text-emerald-700 hover:underline">
                        Ver recibo
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </Table>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Liquidaciones al propietario" subtitle="Pagado − comisión − gastos = neto a transferir." />
            <CardBody>
              <Table
                headers={['Mes', 'Pagado', 'Comisión', 'Gastos', 'Neto', 'Estado']}
                emptyMessage={settlementsQuery.isLoading ? 'Cargando…' : 'Todavía no hay liquidaciones.'}
              >
                {settlements.map((settlement) => (
                  <TableRow key={settlement.id}>
                    <TableCell>{settlement.reference_month}</TableCell>
                    <TableCell>{formatBRL(settlement.tenant_paid_value)}</TableCell>
                    <TableCell>{formatBRL(settlement.commission_value)}</TableCell>
                    <TableCell>{formatBRL(settlement.expenses_value)}</TableCell>
                    <TableCell className="font-medium">{formatBRL(settlement.net_value)}</TableCell>
                    <TableCell>
                      <Badge variant={settlement.status === 'paid' ? 'success' : 'info'}>
                        {SETTLEMENT_STATUS_LABELS[settlement.status]}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </Table>
              <div className="mt-3">
                <Link to="/alquileres/liquidaciones" className="text-sm text-emerald-700 hover:underline">
                  Ir a la liquidación mensual por propietario y por corredor →
                </Link>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>

      <Modal
        open={correctingPayment !== null}
        title="Corregir pago (con trazabilidad)"
        onClose={() => setCorrectingPayment(null)}
      >
        <form onSubmit={correctionForm.handleSubmit(onCorrectPayment)} className="space-y-4">
          {correctionError && <Alert variant="error">{correctionError}</Alert>}
          <Alert variant="info">
            La corrección no borra el pago: actualiza el registro y deja una nota con la fecha, los
            valores anterior y nuevo, y el motivo en la referencia del pago.
          </Alert>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Valor corregido (R$)" error={correctionForm.formState.errors.value?.message}>
              <Input
                type="number"
                step="0.01"
                min="0"
                {...correctionForm.register('value', { valueAsNumber: true })}
              />
            </Field>
            <Field label="Fecha de pago" error={correctionForm.formState.errors.paid_at?.message}>
              <Input type="date" {...correctionForm.register('paid_at')} />
            </Field>
          </div>
          <Field label="Método de pago" error={correctionForm.formState.errors.payment_method?.message}>
            <Select {...correctionForm.register('payment_method')}>
              <option value="">Selecciona…</option>
              {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Motivo de la corrección (obligatorio)" error={correctionForm.formState.errors.reason?.message}>
            <Input {...correctionForm.register('reason')} placeholder="Ej.: valor digitado incorrectamente" />
          </Field>
          <Button type="submit" loading={correctionForm.formState.isSubmitting}>
            Guardar corrección
          </Button>
        </form>
      </Modal>
    </RequireRole>
  );
}
