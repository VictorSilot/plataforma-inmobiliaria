import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
  Table,
  TableCell,
  TableRow,
} from '@/components/ui';
import { formatBRL, formatDate } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import {
  getCashFlow,
  getMonthlyResult,
  listMonthlyResults,
  listOverduePayables,
  listOverdueReceivables,
  recalculateMonthlyResult,
} from '../services/reports';

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function monthRange(referenceMonth: string): { start: string; end: string } {
  const [year, month] = referenceMonth.split('-');
  const lastDay = new Date(Number(year), Number(month), 0).getDate();
  return {
    start: `${year}-${month}-01`,
    end: `${year}-${month}-${String(lastDay).padStart(2, '0')}`,
  };
}

/**
 * Reportes financieros (Etapa 12): flujo de caja por período,
 * resultado mensual (propio y de terceros por separado) y cuentas
 * vencidas. El resultado mensual se calcula desde los movimientos
 * pagados y se puede guardar en monthly_results (tabla derivada).
 */
export function ReportsPage() {
  const { company, companyId } = useCurrentCompany();
  const queryClient = useQueryClient();
  const [referenceMonth, setReferenceMonth] = useState(currentMonth());
  const [periodStart, setPeriodStart] = useState(() => monthRange(currentMonth()).start);
  const [periodEnd, setPeriodEnd] = useState(() => monthRange(currentMonth()).end);
  const [recalcMessage, setRecalcMessage] = useState<string | null>(null);
  const [recalcError, setRecalcError] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const month = monthRange(referenceMonth);

  const monthlyQuery = useQuery({
    queryKey: ['company', companyId, 'monthly-result', referenceMonth],
    queryFn: () => getMonthlyResult(companyId as string, referenceMonth),
    enabled: Boolean(companyId),
  });
  const cashFlowQuery = useQuery({
    queryKey: ['company', companyId, 'cash-flow', periodStart, periodEnd],
    queryFn: () => getCashFlow(companyId as string, periodStart, periodEnd),
    enabled: Boolean(companyId && periodStart && periodEnd && periodStart <= periodEnd),
  });
  const savedResultsQuery = useQuery({
    queryKey: ['company', companyId, 'monthly-results'],
    queryFn: () => listMonthlyResults(companyId as string),
    enabled: Boolean(companyId),
  });
  const overdueReceivablesQuery = useQuery({
    queryKey: ['company', companyId, 'overdue-receivables'],
    queryFn: () => listOverdueReceivables(companyId as string, today),
    enabled: Boolean(companyId),
  });
  const overduePayablesQuery = useQuery({
    queryKey: ['company', companyId, 'overdue-payables'],
    queryFn: () => listOverduePayables(companyId as string, today),
    enabled: Boolean(companyId),
  });

  const monthly = monthlyQuery.data;
  const cashFlow = cashFlowQuery.data;
  const savedResults = savedResultsQuery.data ?? [];
  const overdueReceivables = overdueReceivablesQuery.data ?? [];
  const overduePayables = overduePayablesQuery.data ?? [];

  const recalcMutation = useMutation({
    mutationFn: () => recalculateMonthlyResult(companyId as string, referenceMonth),
    onSuccess: (result) => {
      setRecalcMessage(
        `Resultado de ${referenceMonth} recalculado y guardado: neto propio ${formatBRL(result.net_result)}.`,
      );
      setRecalcError(null);
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'monthly-results'] });
    },
    onError: (error: Error) => setRecalcError(error.message),
  });

  function applyMonthToPeriod() {
    setPeriodStart(month.start);
    setPeriodEnd(month.end);
  }

  return (
    <RequireRole roles={['admin', 'financial']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reportes financieros</h1>
          <p className="text-slate-600">
            {company?.trade_name ?? company?.legal_name ?? ''} · Flujo de caja, resultado mensual
            y vencidos. Solo los movimientos pagados entran en el flujo y en el resultado.
          </p>
        </div>

        {recalcMessage && <Alert variant="success">{recalcMessage}</Alert>}
        {recalcError && <Alert variant="error">{recalcError}</Alert>}

        <Card>
          <CardHeader
            title="Resultado mensual"
            subtitle="Ingresos y egresos propios pagados del mes; el dinero de terceros se informa aparte y nunca forma parte del resultado propio."
          />
          <CardBody>
            <div className="mb-4 flex flex-wrap items-end gap-4">
              <div className="w-40">
                <Field label="Mes (AAAA-MM)">
                  <Input
                    value={referenceMonth}
                    onChange={(e) => setReferenceMonth(e.target.value)}
                    placeholder="2026-02"
                  />
                </Field>
              </div>
              <Button variant="secondary" size="sm" onClick={applyMonthToPeriod}>
                Usar este mes en el flujo de caja
              </Button>
              <Button
                size="sm"
                loading={recalcMutation.isPending}
                onClick={() => recalcMutation.mutate()}
              >
                Recalcular y guardar el mes
              </Button>
            </div>
            {monthlyQuery.isLoading ? (
              <p className="text-sm text-slate-500">Cargando…</p>
            ) : monthlyQuery.isError ? (
              <Alert variant="error">No se pudo calcular el resultado del mes.</Alert>
            ) : monthly ? (
              <Table
                headers={['Concepto', 'Valor']}
                emptyMessage={undefined}
              >
                <TableRow>
                  <TableCell>Ingresos propios</TableCell>
                  <TableCell>{formatBRL(monthly.total_income)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Egresos propios</TableCell>
                  <TableCell>{formatBRL(monthly.total_expense)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>
                    <span className="font-medium text-slate-900">Resultado propio (neto)</span>
                  </TableCell>
                  <TableCell>
                    <span className="font-medium text-slate-900">{formatBRL(monthly.net_result)}</span>
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Entradas de terceros</TableCell>
                  <TableCell>{formatBRL(monthly.total_third_party_in)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Salidas a terceros</TableCell>
                  <TableCell>{formatBRL(monthly.total_third_party_out)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Neto de terceros en tránsito</TableCell>
                  <TableCell>
                    {formatBRL(monthly.total_third_party_in - monthly.total_third_party_out)}
                  </TableCell>
                </TableRow>
              </Table>
            ) : null}
            <p className="mt-2 text-xs text-slate-500">
              monthly_results es una tabla derivada: se recalcula desde los movimientos, no es la
              fuente de verdad.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Flujo de caja por período"
            subtitle="Movimientos pagados con fecha de pago dentro del período. Pendientes y cancelados no entran."
          />
          <CardBody>
            <div className="mb-4 flex flex-wrap items-end gap-4">
              <div className="w-44">
                <Field label="Desde">
                  <Input type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
                </Field>
              </div>
              <div className="w-44">
                <Field label="Hasta">
                  <Input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
                </Field>
              </div>
            </div>
            {cashFlowQuery.isLoading ? (
              <p className="text-sm text-slate-500">Cargando…</p>
            ) : cashFlowQuery.isError ? (
              <Alert variant="error">No se pudo calcular el flujo de caja.</Alert>
            ) : cashFlow ? (
              <Table headers={['Concepto', 'Valor']} emptyMessage={undefined}>
                <TableRow>
                  <TableCell>Ingresos propios</TableCell>
                  <TableCell>{formatBRL(cashFlow.ownIncome)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Egresos propios</TableCell>
                  <TableCell>{formatBRL(cashFlow.ownExpense)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>
                    <span className="font-medium text-slate-900">Neto propio</span>
                  </TableCell>
                  <TableCell>
                    <span className="font-medium text-slate-900">{formatBRL(cashFlow.netOwn)}</span>
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Entradas de terceros</TableCell>
                  <TableCell>{formatBRL(cashFlow.thirdPartyIn)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Salidas a terceros</TableCell>
                  <TableCell>{formatBRL(cashFlow.thirdPartyOut)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Neto de terceros</TableCell>
                  <TableCell>{formatBRL(cashFlow.netThirdParty)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>
                    <span className="font-medium text-slate-900">Neto total de caja</span>
                  </TableCell>
                  <TableCell>
                    <span className="font-medium text-slate-900">{formatBRL(cashFlow.netTotal)}</span>
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Movimientos incluidos</TableCell>
                  <TableCell>{cashFlow.movementCount}</TableCell>
                </TableRow>
              </Table>
            ) : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Resultados mensuales guardados"
            subtitle="Resúmenes derivados guardados por mes, del más reciente al más antiguo."
          />
          <CardBody>
            <Table
              headers={['Mes', 'Ingresos propios', 'Egresos propios', 'Resultado propio', 'Terceros (in/out)', 'Calculado']}
              emptyMessage={
                savedResultsQuery.isLoading ? 'Cargando…' : 'No hay resultados guardados todavía.'
              }
            >
              {savedResults.map((result) => (
                <TableRow key={result.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">{result.reference_month}</span>
                  </TableCell>
                  <TableCell>{formatBRL(result.total_income)}</TableCell>
                  <TableCell>{formatBRL(result.total_expense)}</TableCell>
                  <TableCell>{formatBRL(result.net_result)}</TableCell>
                  <TableCell>
                    {formatBRL(result.total_third_party_in)} / {formatBRL(result.total_third_party_out)}
                  </TableCell>
                  <TableCell>{formatDate(result.calculated_at)}</TableCell>
                </TableRow>
              ))}
            </Table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Por cobrar vencidas"
            subtitle="Cuentas por cobrar cuyo vencimiento ya pasó."
          />
          <CardBody>
            <Table
              headers={['Movimiento', 'Cuenta', 'Dinero', 'Valor', 'Vencimiento', 'Atraso']}
              emptyMessage={
                overdueReceivablesQuery.isLoading ? 'Cargando…' : 'No hay cuentas por cobrar vencidas.'
              }
            >
              {overdueReceivables.map(({ transaction, daysOverdue: days }) => (
                <TableRow key={transaction.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">{transaction.description}</span>
                    <span className="block text-xs text-slate-500">
                      {transaction.contact_name ?? ''}
                    </span>
                  </TableCell>
                  <TableCell>{transaction.account_name}</TableCell>
                  <TableCell>
                    <Badge variant={transaction.money_type === 'third_party' ? 'info' : 'default'}>
                      {transaction.money_type === 'third_party' ? 'De terceros' : 'Propio'}
                    </Badge>
                  </TableCell>
                  <TableCell>{formatBRL(transaction.value)}</TableCell>
                  <TableCell>{formatDate(transaction.due_date)}</TableCell>
                  <TableCell>
                    <span className="font-medium text-red-700">{days} día(s)</span>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Por pagar vencidas"
            subtitle="Cuentas por pagar (incluidos repasses y gastos) cuyo vencimiento ya pasó."
          />
          <CardBody>
            <Table
              headers={['Movimiento', 'Cuenta', 'Dinero', 'Valor', 'Vencimiento', 'Atraso']}
              emptyMessage={
                overduePayablesQuery.isLoading ? 'Cargando…' : 'No hay cuentas por pagar vencidas.'
              }
            >
              {overduePayables.map(({ transaction, daysOverdue: days }) => (
                <TableRow key={transaction.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">{transaction.description}</span>
                    <span className="block text-xs text-slate-500">
                      {transaction.contact_name ?? ''}
                    </span>
                  </TableCell>
                  <TableCell>{transaction.account_name}</TableCell>
                  <TableCell>
                    <Badge variant={transaction.money_type === 'third_party' ? 'info' : 'default'}>
                      {transaction.money_type === 'third_party' ? 'De terceros' : 'Propio'}
                    </Badge>
                  </TableCell>
                  <TableCell>{formatBRL(transaction.value)}</TableCell>
                  <TableCell>{formatDate(transaction.due_date)}</TableCell>
                  <TableCell>
                    <span className="font-medium text-red-700">{days} día(s)</span>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
