import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Input, Table, TableCell, TableRow } from '@/components/ui';
import { formatBRL, formatDate } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { computeChargePending, computeChargeTotalDue } from '../services/money';
import { getChargeDisplayStatus } from '../services/payments';
import { listChargesByMonth, listRentals } from '../services/rentals';
import { OFFICIAL_INDEX_SOURCES, simulateAdjustment } from '../services/adjustment';
import {
  CHARGE_DISPLAY_STATUS_LABELS, CHARGE_DISPLAY_STATUS_VARIANTS,
  type RentalContractWithRelations,
} from '../types';

/**
 * Calendário mensal de vencimentos (Etapa 7): quem deve pagar, qual
 * imóvel, quanto se espera, quando vence, em que estado está, quantos
 * dias de atraso tem e quanto fica pendente.
 */
export function DueCalendarPage() {
  const { company, companyId } = useCurrentCompany();
  const [referenceMonth, setReferenceMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [simValue, setSimValue] = useState('');
  const [simIndex, setSimIndex] = useState('');
  const simulation = simValue && simIndex ? simulateAdjustment(Number(simValue), Number(simIndex)) : null;

  const chargesQuery = useQuery({
    queryKey: ['company', companyId, 'charges', referenceMonth],
    queryFn: () => listChargesByMonth(companyId as string, referenceMonth),
    enabled: Boolean(companyId),
  });
  const rentalsQuery = useQuery({
    queryKey: ['company', companyId, 'rentals'],
    queryFn: () => listRentals(companyId as string),
    enabled: Boolean(companyId),
  });

  const charges = chargesQuery.data ?? [];
  const rentalById = useMemo(
    () =>
      new Map<string, RentalContractWithRelations>(
        (rentalsQuery.data ?? []).map((rental) => [rental.id, rental]),
      ),
    [rentalsQuery.data],
  );

  const totals = useMemo(() => {
    let expected = 0;
    let paid = 0;
    let pending = 0;
    let overdueCount = 0;
    for (const charge of charges) {
      expected += computeChargeTotalDue({
        expectedValue: charge.expected_value,
        fineValue: charge.fine_value,
        interestValue: charge.interest_value,
        correctionValue: charge.correction_value,
        discountValue: charge.discount_value,
        paidValue: charge.paid_value,
      });
      paid += charge.paid_value;
      pending += computeChargePending({
        expectedValue: charge.expected_value,
        fineValue: charge.fine_value,
        interestValue: charge.interest_value,
        correctionValue: charge.correction_value,
        discountValue: charge.discount_value,
        paidValue: charge.paid_value,
      });
      if (getChargeDisplayStatus(charge) === 'overdue') overdueCount += 1;
    }
    return { expected, paid, pending, overdueCount };
  }, [charges]);

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'financial']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Calendário de vencimentos</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · Mês {referenceMonth}
            </p>
          </div>
          <Link to="/alquileres">
            <Button variant="secondary">Voltar às locações</Button>
          </Link>
        </div>

        <Card><CardHeader title="Simulação de reajuste (IPCA / IGP-M)" subtitle="Informe o índice acumulado da fonte oficial; nada é aplicado sem sua confirmação no contrato." />
          <CardBody className="flex flex-wrap items-end gap-3 text-sm">
            <Field label="Aluguel atual (R$)"><Input type="number" min="0" step="0.01" value={simValue} onChange={(e) => setSimValue(e.target.value)} /></Field>
            <Field label="Índice acumulado (%)"><Input type="number" step="0.01" value={simIndex} onChange={(e) => setSimIndex(e.target.value)} /></Field>
            {simulation && <p>Novo valor: <strong>{formatBRL(simulation.newValue)}</strong> (diferença {formatBRL(simulation.difference)})</p>}
            <p className="w-full text-xs text-slate-500">Fontes oficiais: {OFFICIAL_INDEX_SOURCES.map((s) => (
              <a key={s.index} className="text-emerald-700 hover:underline" href={s.url} target="_blank" rel="noreferrer">{s.index} ({s.source}) </a>))}
            </p>
          </CardBody></Card>

        {(chargesQuery.isError || rentalsQuery.isError) && (
          <Alert variant="error">Não foi possível carregar o calendário de vencimentos.</Alert>
        )}

        <Card>
          <CardHeader title="Vencimentos do mês" subtitle="Quem deve pagar, qual imóvel, quanto, quando e em que estado." />
          <CardBody>
            <div className="mb-4 flex flex-wrap items-end gap-4">
              <div className="max-w-xs flex-1">
                <Field label="Mês (AAAA-MM)">
                  <Input
                    value={referenceMonth}
                    onChange={(event) => setReferenceMonth(event.target.value)}
                    placeholder="2026-12"
                  />
                </Field>
              </div>
              <dl className="flex flex-wrap gap-6 text-sm">
                <div>
                  <dt className="text-slate-500">Total esperado</dt>
                  <dd className="font-medium text-slate-900">{formatBRL(totals.expected)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Cobrado</dt>
                  <dd className="font-medium text-emerald-700">{formatBRL(totals.paid)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Pendente</dt>
                  <dd className="font-medium text-red-700">{formatBRL(totals.pending)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Vencidos</dt>
                  <dd className="font-medium text-slate-900">{totals.overdueCount}</dd>
                </div>
              </dl>
            </div>
            <Table
              headers={['Locatário', 'Imóvel', 'Vencimento', 'Esperado', 'Pago', 'Pendente', 'Dias de atraso', 'Estado', '']}
              emptyMessage={chargesQuery.isLoading ? 'Carregando…' : 'Não há cobranças neste mês.'}
            >
              {charges.map((charge) => {
                const rental = rentalById.get(charge.rental_contract_id);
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
                    <TableCell>{rental?.tenant_name ?? '—'}</TableCell>
                    <TableCell>
                      {rental?.property_title ?? '—'}
                      <span className="block text-xs text-slate-500">{rental?.property_code ?? ''}</span>
                    </TableCell>
                    <TableCell>{formatDate(charge.due_date)}</TableCell>
                    <TableCell>{formatBRL(charge.expected_value)}</TableCell>
                    <TableCell>{formatBRL(charge.paid_value)}</TableCell>
                    <TableCell>{formatBRL(pending)}</TableCell>
                    <TableCell>{display === 'overdue' ? charge.days_late : '—'}</TableCell>
                    <TableCell>
                      <Badge variant={CHARGE_DISPLAY_STATUS_VARIANTS[display]}>
                        {CHARGE_DISPLAY_STATUS_LABELS[display]}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {rental && pending > 0 && (
                        <Link
                          to={`/alquileres/${rental.id}/pagar/${charge.id}`}
                          className="text-emerald-700 hover:underline"
                        >
                          Registrar pagamento
                        </Link>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </Table>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
