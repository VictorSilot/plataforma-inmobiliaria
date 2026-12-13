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
 * Relatórios financeiros (Etapa 12): fluxo de caixa por período,
 * resultado mensal (próprio e de terceiros por separado) e contas
 * vencidas. O resultado mensal se calcula a partir das movimentações
 * pagos e pode ser guardado em monthly_results (tabela derivada).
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
        `Resultado de ${referenceMonth} recalculado e guardado: líquido próprio ${formatBRL(result.net_result)}.`,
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
          <h1 className="text-2xl font-bold text-slate-900">Relatórios financeiros</h1>
          <p className="text-slate-600">
            {company?.trade_name ?? company?.legal_name ?? ''} · Fluxo de caixa, resultado mensal
            e vencidos. Apenas as movimentações pagas entram no fluxo e no resultado.
          </p>
        </div>

        {recalcMessage && <Alert variant="success">{recalcMessage}</Alert>}
        {recalcError && <Alert variant="error">{recalcError}</Alert>}

        <Card>
          <CardHeader
            title="Resultado mensal"
            subtitle="Receitas e despesas próprias pagas do mês; o dinheiro de terceiros é informado à parte e nunca faz parte do resultado próprio."
          />
          <CardBody>
            <div className="mb-4 flex flex-wrap items-end gap-4">
              <div className="w-40">
                <Field label="Mês (AAAA-MM)">
                  <Input
                    value={referenceMonth}
                    onChange={(e) => setReferenceMonth(e.target.value)}
                    placeholder="2026-02"
                  />
                </Field>
              </div>
              <Button variant="secondary" size="sm" onClick={applyMonthToPeriod}>
                Usar este mês no fluxo de caixa
              </Button>
              <Button
                size="sm"
                loading={recalcMutation.isPending}
                onClick={() => recalcMutation.mutate()}
              >
                Recalcular e guardar o mês
              </Button>
            </div>
            {monthlyQuery.isLoading ? (
              <p className="text-sm text-slate-500">Carregando…</p>
            ) : monthlyQuery.isError ? (
              <Alert variant="error">Não foi possível calcular o resultado do mês.</Alert>
            ) : monthly ? (
              <Table
                headers={['Concepto', 'Valor']}
                emptyMessage={undefined}
              >
                <TableRow>
                  <TableCell>Receitas próprias</TableCell>
                  <TableCell>{formatBRL(monthly.total_income)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Despesas próprias</TableCell>
                  <TableCell>{formatBRL(monthly.total_expense)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>
                    <span className="font-medium text-slate-900">Resultado próprio (líquido)</span>
                  </TableCell>
                  <TableCell>
                    <span className="font-medium text-slate-900">{formatBRL(monthly.net_result)}</span>
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Entradas de terceiros</TableCell>
                  <TableCell>{formatBRL(monthly.total_third_party_in)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Saídas para terceiros</TableCell>
                  <TableCell>{formatBRL(monthly.total_third_party_out)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Líquido de terceiros em trânsito</TableCell>
                  <TableCell>
                    {formatBRL(monthly.total_third_party_in - monthly.total_third_party_out)}
                  </TableCell>
                </TableRow>
              </Table>
            ) : null}
            <p className="mt-2 text-xs text-slate-500">
              monthly_results é uma tabela derivada: é recalculada a partir das movimentações, não é a
              fonte de verdade.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Fluxo de caixa por período"
            subtitle="Movimentações pagas com data de pagamento dentro do período. Pendentes e canceladas não entram."
          />
          <CardBody>
            <div className="mb-4 flex flex-wrap items-end gap-4">
              <div className="w-44">
                <Field label="Desde">
                  <Input type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
                </Field>
              </div>
              <div className="w-44">
                <Field label="Até">
                  <Input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
                </Field>
              </div>
            </div>
            {cashFlowQuery.isLoading ? (
              <p className="text-sm text-slate-500">Carregando…</p>
            ) : cashFlowQuery.isError ? (
              <Alert variant="error">Não foi possível calcular o fluxo de caixa.</Alert>
            ) : cashFlow ? (
              <Table headers={['Concepto', 'Valor']} emptyMessage={undefined}>
                <TableRow>
                  <TableCell>Receitas próprias</TableCell>
                  <TableCell>{formatBRL(cashFlow.ownIncome)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Despesas próprias</TableCell>
                  <TableCell>{formatBRL(cashFlow.ownExpense)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>
                    <span className="font-medium text-slate-900">Líquido próprio</span>
                  </TableCell>
                  <TableCell>
                    <span className="font-medium text-slate-900">{formatBRL(cashFlow.netOwn)}</span>
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Entradas de terceiros</TableCell>
                  <TableCell>{formatBRL(cashFlow.thirdPartyIn)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Saídas para terceiros</TableCell>
                  <TableCell>{formatBRL(cashFlow.thirdPartyOut)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Líquido de terceiros</TableCell>
                  <TableCell>{formatBRL(cashFlow.netThirdParty)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>
                    <span className="font-medium text-slate-900">Líquido total de caixa</span>
                  </TableCell>
                  <TableCell>
                    <span className="font-medium text-slate-900">{formatBRL(cashFlow.netTotal)}</span>
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Movimentações incluídas</TableCell>
                  <TableCell>{cashFlow.movementCount}</TableCell>
                </TableRow>
              </Table>
            ) : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Resultados mensais guardados"
            subtitle="Resumos derivados guardados por mês, do mais recente ao mais antigo."
          />
          <CardBody>
            <Table
              headers={['Mês', 'Receitas próprias', 'Despesas próprias', 'Resultado próprio', 'Terceiros (in/out)', 'Calculado']}
              emptyMessage={
                savedResultsQuery.isLoading ? 'Carregando…' : 'Ainda não há resultados guardados.'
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
            title="A receber vencidas"
            subtitle="Contas a receber cujo vencimento já passou."
          />
          <CardBody>
            <Table
              headers={['Movimentação', 'Conta', 'Dinheiro', 'Valor', 'Vencimento', 'Atraso']}
              emptyMessage={
                overdueReceivablesQuery.isLoading ? 'Carregando…' : 'Não há contas a receber vencidas.'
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
                      {transaction.money_type === 'third_party' ? 'De terceiros' : 'Próprio'}
                    </Badge>
                  </TableCell>
                  <TableCell>{formatBRL(transaction.value)}</TableCell>
                  <TableCell>{formatDate(transaction.due_date)}</TableCell>
                  <TableCell>
                    <span className="font-medium text-red-700">{days} dia(s)</span>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="A pagar vencidas"
            subtitle="Contas a pagar (incluídos repasses e gastos) cujo vencimento já passou."
          />
          <CardBody>
            <Table
              headers={['Movimentação', 'Conta', 'Dinheiro', 'Valor', 'Vencimento', 'Atraso']}
              emptyMessage={
                overduePayablesQuery.isLoading ? 'Carregando…' : 'Não há contas a pagar vencidas.'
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
                      {transaction.money_type === 'third_party' ? 'De terceiros' : 'Próprio'}
                    </Badge>
                  </TableCell>
                  <TableCell>{formatBRL(transaction.value)}</TableCell>
                  <TableCell>{formatDate(transaction.due_date)}</TableCell>
                  <TableCell>
                    <span className="font-medium text-red-700">{days} dia(s)</span>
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
