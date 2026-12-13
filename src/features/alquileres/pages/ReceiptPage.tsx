import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader } from '@/components/ui';
import { formatBRL, formatDate, formatDateTime } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { buildReceiptBreakdown, computeLateCharges } from '../services/money';
import { cancelReceipt, getPayment, getReceipt } from '../services/payments';
import { buildReceiptPdf, downloadPdf } from '../services/receipts';
import { getCharge, getRental } from '../services/rentals';

/**
 * Recibo de aluguel (Etapa 7): detalhamento completo e download do PDF.
 * O PDF é gerado com pdf-lib a partir dos dados reais do pagamento.
 */
export function ReceiptPage() {
  const { receiptId } = useParams<{ receiptId: string }>();
  const { company, companyId } = useCurrentCompany();
  const queryClient = useQueryClient();
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const receiptQuery = useQuery({
    queryKey: ['company', companyId, 'receipt', receiptId],
    queryFn: () => getReceipt(companyId as string, receiptId as string),
    enabled: Boolean(companyId && receiptId),
  });
  const receipt = receiptQuery.data;

  const paymentQuery = useQuery({
    queryKey: ['company', companyId, 'payment', receipt?.rent_payment_id],
    queryFn: () => getPayment(companyId as string, receipt?.rent_payment_id as string),
    enabled: Boolean(companyId && receipt?.rent_payment_id),
  });
  const payment = paymentQuery.data;

  const chargeQuery = useQuery({
    queryKey: ['company', companyId, 'charge', payment?.rent_charge_id],
    queryFn: () => getCharge(companyId as string, payment?.rent_charge_id as string),
    enabled: Boolean(companyId && payment?.rent_charge_id),
  });
  const charge = chargeQuery.data;

  const rentalQuery = useQuery({
    queryKey: ['company', companyId, 'rental', payment?.rental_contract_id],
    queryFn: () => getRental(companyId as string, payment?.rental_contract_id as string),
    enabled: Boolean(companyId && payment?.rental_contract_id),
  });
  const rental = rentalQuery.data;

  const cancelMutation = useMutation({
    mutationFn: () => cancelReceipt(receiptId as string),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'receipt', receiptId] });
    },
  });

  if (receiptQuery.isLoading || paymentQuery.isLoading || chargeQuery.isLoading || rentalQuery.isLoading) {
    return <p className="text-slate-600">Carregando recibo…</p>;
  }
  if (receiptQuery.isError || !receipt || !payment || !charge || !rental) {
    return <Alert variant="error">Não foi possível carregar o recibo.</Alert>;
  }

  const late = computeLateCharges(charge.expected_value, charge.due_date, payment.paid_at, {
    finePercent: rental.fine_percent,
    interestPercentMonthly: rental.interest_percent_monthly,
  });
  const breakdown = buildReceiptBreakdown({
    receiptNumber: receipt.receipt_number,
    referenceMonth: charge.reference_month,
    tenantName: rental.tenant_name,
    propertyTitle: rental.property_title,
    charge: {
      expectedValue: charge.expected_value,
      fineValue: charge.fine_value,
      interestValue: charge.interest_value,
      correctionValue: charge.correction_value,
      discountValue: charge.discount_value,
      paidValue: charge.paid_value,
      dueDate: charge.due_date,
    },
    paymentValue: payment.value,
    paidAt: payment.paid_at,
    late,
  });

  const receiptNumber = receipt.receipt_number;

  async function onDownloadPdf() {
    setPdfError(null);
    setDownloading(true);
    try {
      const bytes = await buildReceiptPdf(
        breakdown,
        company?.trade_name ?? company?.legal_name ?? 'Imobiliária',
      );
      downloadPdf(bytes, `recibo-${receiptNumber}.pdf`);
    } catch (error) {
      setPdfError(error instanceof Error ? error.message : 'Não foi possível gerar o PDF.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'financial']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Recibo {receipt.receipt_number}</h1>
            <p className="text-slate-600">
              Emitido em {formatDateTime(receipt.issued_at)} · Mês {charge.reference_month}
            </p>
          </div>
          <Badge variant={receipt.status === 'issued' ? 'success' : 'default'}>
            {receipt.status === 'issued' ? 'Emitido' : 'Cancelado'}
          </Badge>
        </div>

        {pdfError && <Alert variant="error">{pdfError}</Alert>}
        {cancelMutation.isError && <Alert variant="error">Não foi possível cancelar o recibo.</Alert>}

        <Card>
          <CardHeader title="Detalhamento do recibo" subtitle={`${rental.tenant_name} · ${rental.property_title}`} />
          <CardBody>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Valor original do aluguel</dt>
                <dd className="font-medium text-slate-900">{formatBRL(breakdown.originalValue)}</dd>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Data de vencimento</dt>
                <dd className="font-medium text-slate-900">{formatDate(breakdown.dueDate)}</dd>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Data efetiva de pagamento</dt>
                <dd className="font-medium text-slate-900">{formatDate(breakdown.paidAt)}</dd>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Dias de atraso</dt>
                <dd className="font-medium text-slate-900">{breakdown.daysLate}</dd>
              </div>
              {breakdown.hasLateRule ? (
                <>
                  <div className="flex justify-between border-b border-slate-100 pb-2">
                    <dt className="text-slate-500">Multa aplicada</dt>
                    <dd className="font-medium text-slate-900">{formatBRL(breakdown.fineValue)}</dd>
                  </div>
                  <div className="flex justify-between border-b border-slate-100 pb-2">
                    <dt className="text-slate-500">Juros aplicados</dt>
                    <dd className="font-medium text-slate-900">{formatBRL(breakdown.interestValue)}</dd>
                  </div>
                </>
              ) : (
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Multa / juros</dt>
                  <dd className="font-medium text-amber-700">Sem regra de mora configurada</dd>
                </div>
              )}
              {breakdown.correctionValue !== 0 && (
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Correção monetária</dt>
                  <dd className="font-medium text-slate-900">{formatBRL(breakdown.correctionValue)}</dd>
                </div>
              )}
              {breakdown.discountValue !== 0 && (
                <div className="flex justify-between border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Desconto autorizado</dt>
                  <dd className="font-medium text-slate-900">− {formatBRL(breakdown.discountValue)}</dd>
                </div>
              )}
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Total a pagar</dt>
                <dd className="font-semibold text-slate-900">{formatBRL(breakdown.totalDue)}</dd>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Total pago</dt>
                <dd className="font-semibold text-slate-900">{formatBRL(breakdown.totalPaid)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Saldo pendente</dt>
                <dd className="font-semibold text-slate-900">{formatBRL(breakdown.pendingBalance)}</dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap gap-2">
              <Button onClick={onDownloadPdf} loading={downloading}>
                Baixar recibo em PDF
              </Button>
              {receipt.status === 'issued' && (
                <Button
                  variant="danger"
                  onClick={() => cancelMutation.mutate()}
                  loading={cancelMutation.isPending}
                >
                  Cancelar recibo
                </Button>
              )}
              <Link to={`/alquileres/${rental.id}`}>
                <Button variant="secondary">Voltar à locação</Button>
              </Link>
            </div>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
