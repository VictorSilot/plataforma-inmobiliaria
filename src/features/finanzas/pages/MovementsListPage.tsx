import { useState } from 'react';
import { Link } from 'react-router-dom';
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
  Select,
  Table,
  TableCell,
  TableRow,
} from '@/components/ui';
import { formatBRL, formatDate } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import {
  cancelTransaction,
  listFinanceOptions,
  listTransactions,
  markTransactionAsPaid,
} from '../services/transactions';
import { isOverdueTransaction } from '../services/money';
import {
  FINANCIAL_STATUS_LABELS,
  MONEY_TYPE_LABELS,
  TRANSACTION_TYPE_LABELS,
  type FinancialStatus,
  type MoneyType,
  type TransactionType,
} from '../types';

const statusBadge: Record<FinancialStatus, 'success' | 'info' | 'default' | 'warning' | 'danger'> = {
  pending: 'warning',
  paid: 'success',
  partially_paid: 'info',
  overdue: 'danger',
  cancelled: 'default',
};

/**
 * Lista de movimentações financeiras (Etapa 12), com filtros por
 * conta, categoria, tipo, dinheiro (próprio/de terceiros), status y
 * período de vencimento. Daqui marca-se uma movimentação como
 * pago (com a data de hoje) ou cancela-se uma pendente.
 */
export function MovementsListPage() {
  const { company, companyId } = useCurrentCompany();
  const queryClient = useQueryClient();
  const [accountFilter, setAccountFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [moneyFilter, setMoneyFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const optionsQuery = useQuery({
    queryKey: ['company', companyId, 'finance-options'],
    queryFn: () => listFinanceOptions(companyId as string),
    enabled: Boolean(companyId),
  });

  const movementsQuery = useQuery({
    queryKey: [
      'company',
      companyId,
      'transactions',
      accountFilter,
      categoryFilter,
      typeFilter,
      moneyFilter,
      statusFilter,
      startDate,
      endDate,
    ],
    queryFn: () =>
      listTransactions(companyId as string, {
        accountId: accountFilter || undefined,
        categoryId: categoryFilter || undefined,
        transactionType: (typeFilter as TransactionType) || undefined,
        moneyType: (moneyFilter as MoneyType) || undefined,
        status: (statusFilter as FinancialStatus) || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      }),
    enabled: Boolean(companyId),
  });

  const movements = movementsQuery.data ?? [];
  const options = optionsQuery.data;

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'transactions'] });
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'accounts-with-balances'] });
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'cash-flow'] });
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'overdue-receivables'] });
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'overdue-payables'] });
  };

  const markPaidMutation = useMutation({
    mutationFn: (id: string) => markTransactionAsPaid(companyId as string, id, today),
    onSuccess: () => {
      setActionError(null);
      invalidate();
    },
    onError: (error: Error) => setActionError(error.message),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => cancelTransaction(companyId as string, id),
    onSuccess: () => {
      setActionError(null);
      invalidate();
    },
    onError: (error: Error) => setActionError(error.message),
  });

  return (
    <RequireRole roles={['admin', 'financial']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Movimentações</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · {movements.length} movimentação(ões)
            </p>
          </div>
          <Link to="/finanzas/movimientos/nuevo">
            <Button>Nova movimentação</Button>
          </Link>
        </div>

        {movementsQuery.isError && (
          <Alert variant="error">Não foi possível carregar as movimentações da empresa.</Alert>
        )}
        {actionError && <Alert variant="error">{actionError}</Alert>}

        <Card>
          <CardHeader
            title="Movimentações financeiras"
            subtitle="Fonte de verdade do caixa. O dinheiro de terceiros (recebimentos de aluguel, repasses) é sempre distinguido do dinheiro próprio. Somente as movimentações pagas movimentam o saldo."
          />
          <CardBody>
            <div className="mb-4 flex max-w-4xl flex-wrap gap-4">
              <div className="w-48">
                <Field label="Conta">
                  <Select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)}>
                    <option value="">Todas</option>
                    {(options?.accounts ?? []).map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="w-48">
                <Field label="Categoria">
                  <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                    <option value="">Todas</option>
                    {(options?.categories ?? []).map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="w-40">
                <Field label="Tipo">
                  <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                    <option value="">Todos</option>
                    {Object.entries(TRANSACTION_TYPE_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="w-40">
                <Field label="Dinheiro">
                  <Select value={moneyFilter} onChange={(e) => setMoneyFilter(e.target.value)}>
                    <option value="">Todos</option>
                    {Object.entries(MONEY_TYPE_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="w-40">
                <Field label="Status">
                  <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                    <option value="">Todos</option>
                    {Object.entries(FINANCIAL_STATUS_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="w-40">
                <Field label="Vence a partir de">
                  <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                </Field>
              </div>
              <div className="w-40">
                <Field label="Vence até">
                  <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                </Field>
              </div>
            </div>
            <Table
              headers={['Movimentação', 'Conta', 'Tipo', 'Dinheiro', 'Valor', 'Vencimento', 'Status', '']}
              emptyMessage={movementsQuery.isLoading ? 'Carregando…' : 'Não há movimentações com esse filtro.'}
            >
              {movements.map((tx) => {
                const overdue = isOverdueTransaction(tx, today);
                const canPay = tx.status === 'pending' || tx.status === 'partially_paid' || tx.status === 'overdue';
                return (
                  <TableRow key={tx.id}>
                    <TableCell>
                      <span className="font-medium text-slate-900">{tx.description}</span>
                      <span className="block text-xs text-slate-500">
                        {tx.category_name ?? 'Sem categoria'}
                        {tx.contact_name ? ` · ${tx.contact_name}` : ''}
                        {tx.paid_at ? ` · pago ${formatDate(tx.paid_at)}` : ''}
                      </span>
                    </TableCell>
                    <TableCell>{tx.account_name}</TableCell>
                    <TableCell>{TRANSACTION_TYPE_LABELS[tx.transaction_type]}</TableCell>
                    <TableCell>
                      <Badge variant={tx.money_type === 'third_party' ? 'info' : 'default'}>
                        {MONEY_TYPE_LABELS[tx.money_type]}
                      </Badge>
                    </TableCell>
                    <TableCell>{formatBRL(tx.value)}</TableCell>
                    <TableCell>{formatDate(tx.due_date)}</TableCell>
                    <TableCell>
                      <Badge variant={overdue ? 'danger' : statusBadge[tx.status]}>
                        {overdue ? 'Vencido' : FINANCIAL_STATUS_LABELS[tx.status]}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        {canPay && (
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={markPaidMutation.isPending}
                            onClick={() => markPaidMutation.mutate(tx.id)}
                          >
                            Marcar como pago hoje
                          </Button>
                        )}
                        {tx.status !== 'paid' && tx.status !== 'cancelled' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            loading={cancelMutation.isPending}
                            onClick={() => {
                              if (window.confirm('Cancelar esta movimentação? Ela não é apagada: fica como cancelada.')) {
                                cancelMutation.mutate(tx.id);
                              }
                            }}
                          >
                            Cancelar
                          </Button>
                        )}
                      </div>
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
