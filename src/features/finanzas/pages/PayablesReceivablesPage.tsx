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
  Table,
  TableCell,
  TableRow,
} from '@/components/ui';
import { formatBRL, formatDate } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { cancelTransaction, listTransactions, markTransactionAsPaid } from '../services/transactions';
import { daysOverdue, isOverdueTransaction } from '../services/money';
import { MONEY_TYPE_LABELS, type FinancialTransactionWithRelations } from '../types';

/**
 * Contas a receber e a pagar (Etapa 12).
 *
 * A receber: movimentações 'receivable' pendentes, parcialmente
 * pagos ou vencidos. A pagar: movimentações 'payable' e 'expense'
 * nos mesmos status. Uma movimentação vencida é marcada como tal
 * quando seu vencimento já passou (derivado, não guardado) e mostra
 * seus dias de atraso. O dinheiro de terceiros se distingue sempre.
 */
export function PayablesReceivablesPage() {
  const { company, companyId } = useCurrentCompany();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  const receivablesQuery = useQuery({
    queryKey: ['company', companyId, 'receivables'],
    queryFn: () => listTransactions(companyId as string, { transactionType: 'receivable' }),
    enabled: Boolean(companyId),
  });
  const payablesQuery = useQuery({
    queryKey: ['company', companyId, 'payables'],
    queryFn: () => listTransactions(companyId as string, { transactionType: 'payable' }),
    enabled: Boolean(companyId),
  });
  const expensesQuery = useQuery({
    queryKey: ['company', companyId, 'expenses-pending'],
    queryFn: () => listTransactions(companyId as string, { transactionType: 'expense' }),
    enabled: Boolean(companyId),
  });

  const openStatuses = new Set(['pending', 'partially_paid', 'overdue']);
  const receivables = (receivablesQuery.data ?? []).filter((tx) => openStatuses.has(tx.status));
  const payables = [
    ...(payablesQuery.data ?? []),
    ...(expensesQuery.data ?? []),
  ].filter((tx) => openStatuses.has(tx.status));

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'receivables'] });
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'payables'] });
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'expenses-pending'] });
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'transactions'] });
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'accounts-with-balances'] });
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

  function renderRows(items: FinancialTransactionWithRelations[]) {
    return items.map((tx) => {
      const overdue = isOverdueTransaction(tx, today);
      const days = daysOverdue(tx.due_date, today);
      return (
        <TableRow key={tx.id}>
          <TableCell>
            <span className="font-medium text-slate-900">{tx.description}</span>
            <span className="block text-xs text-slate-500">
              {tx.category_name ?? 'Sem categoria'}
              {tx.contact_name ? ` · ${tx.contact_name}` : ''}
            </span>
          </TableCell>
          <TableCell>{tx.account_name}</TableCell>
          <TableCell>
            <Badge variant={tx.money_type === 'third_party' ? 'info' : 'default'}>
              {MONEY_TYPE_LABELS[tx.money_type]}
            </Badge>
          </TableCell>
          <TableCell>{formatBRL(tx.value)}</TableCell>
          <TableCell>
            {formatDate(tx.due_date)}
            {overdue && <span className="block text-xs font-medium text-red-700">{days} dia(s) de atraso</span>}
          </TableCell>
          <TableCell>
            <Badge variant={overdue ? 'danger' : 'warning'}>
              {overdue ? 'Vencido' : 'Pendente'}
            </Badge>
          </TableCell>
          <TableCell>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                loading={markPaidMutation.isPending}
                onClick={() => markPaidMutation.mutate(tx.id)}
              >
                Marcar como pago hoje
              </Button>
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
            </div>
          </TableCell>
        </TableRow>
      );
    });
  }

  const receivablesTotal = receivables.reduce((acc, tx) => acc + tx.value, 0);
  const payablesTotal = payables.reduce((acc, tx) => acc + tx.value, 0);

  return (
    <RequireRole roles={['admin', 'financial']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Contas a receber e a pagar</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · A receber{' '}
              {formatBRL(receivablesTotal)} · A pagar {formatBRL(payablesTotal)}
            </p>
          </div>
          <Link to="/finanzas/movimientos/nuevo">
            <Button>Nova movimentação</Button>
          </Link>
        </div>

        {actionError && <Alert variant="error">{actionError}</Alert>}

        <Card>
          <CardHeader
            title="A receber"
            subtitle="Movimentações 'receivable' pendentes ou vencidas. Um recebimento de aluguel é dinheiro de terceiros, nunca receita própria."
          />
          <CardBody>
            <Table
              headers={['Movimentação', 'Conta', 'Dinheiro', 'Valor', 'Vencimento', 'Status', '']}
              emptyMessage={
                receivablesQuery.isLoading ? 'Carregando…' : 'Não há contas a receber pendentes.'
              }
            >
              {renderRows(receivables)}
            </Table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="A pagar"
            subtitle="Movimentações 'payable' e 'expense' pendentes ou vencidas: repasses a proprietários, gastos e comissões."
          />
          <CardBody>
            <Table
              headers={['Movimentação', 'Conta', 'Dinheiro', 'Valor', 'Vencimento', 'Status', '']}
              emptyMessage={
                payablesQuery.isLoading ? 'Carregando…' : 'Não há contas a pagar pendentes.'
              }
            >
              {renderRows(payables)}
            </Table>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
