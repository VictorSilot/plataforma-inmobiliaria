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
import {
  CHARGE_DISPLAY_STATUS_LABELS, CHARGE_DISPLAY_STATUS_VARIANTS,
  type RentalContractWithRelations,
} from '../types';

/**
 * Calendario mensual de vencimientos (Etapa 7): quién debe pagar, qué
 * inmueble, cuánto se espera, cuándo vence, en qué estado está, cuántos
 * días de atraso lleva y cuánto queda pendiente.
 */
export function DueCalendarPage() {
  const { company, companyId } = useCurrentCompany();
  const [referenceMonth, setReferenceMonth] = useState(() => new Date().toISOString().slice(0, 7));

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
            <h1 className="text-2xl font-bold text-slate-900">Calendario de vencimientos</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · Mes {referenceMonth}
            </p>
          </div>
          <Link to="/alquileres">
            <Button variant="secondary">Volver a alquileres</Button>
          </Link>
        </div>

        {(chargesQuery.isError || rentalsQuery.isError) && (
          <Alert variant="error">No se pudo cargar el calendario de vencimientos.</Alert>
        )}

        <Card>
          <CardHeader title="Vencimientos del mes" subtitle="Quién debe pagar, qué inmueble, cuánto, cuándo y en qué estado." />
          <CardBody>
            <div className="mb-4 flex flex-wrap items-end gap-4">
              <div className="max-w-xs flex-1">
                <Field label="Mes (AAAA-MM)">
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
                  <dt className="text-slate-500">Pendiente</dt>
                  <dd className="font-medium text-red-700">{formatBRL(totals.pending)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Vencidos</dt>
                  <dd className="font-medium text-slate-900">{totals.overdueCount}</dd>
                </div>
              </dl>
            </div>
            <Table
              headers={['Inquilino', 'Inmueble', 'Vencimiento', 'Esperado', 'Pagado', 'Pendiente', 'Días atraso', 'Estado', '']}
              emptyMessage={chargesQuery.isLoading ? 'Cargando…' : 'No hay cargos en este mes.'}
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
      </div>
    </RequireRole>
  );
}
