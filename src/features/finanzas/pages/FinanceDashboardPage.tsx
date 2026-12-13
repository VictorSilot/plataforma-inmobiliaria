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
import { listAccountsWithBalances, createAccount, setAccountActive } from '../services/accounts';
import { createCategory, listCategories } from '../services/categories';
import { listTransactions } from '../services/transactions';
import { listPendingLinks } from '../services/reconciliation';
import { buildDashboardSummary, getCashFlow, listOverduePayables, listOverdueReceivables } from '../services/reports';
import { isOverdueTransaction } from '../services/money';
import {
  ACCOUNT_TYPE_LABELS,
  FINANCIAL_STATUS_LABELS,
  MONEY_TYPE_LABELS,
  TRANSACTION_TYPE_LABELS,
  type FinancialStatus,
} from '../types';
import { AccountForm } from '../components/AccountForm';
import { CategoryForm } from '../components/CategoryForm';

const statusBadge: Record<FinancialStatus, 'success' | 'info' | 'default' | 'warning' | 'danger'> = {
  pending: 'warning',
  paid: 'success',
  partially_paid: 'info',
  overdue: 'danger',
  cancelled: 'default',
};

function currentMonthRange(): { start: string; end: string; label: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const monthStr = String(month).padStart(2, '0');
  const lastDay = new Date(year, month, 0).getDate();
  return {
    start: `${year}-${monthStr}-01`,
    end: `${year}-${monthStr}-${String(lastDay).padStart(2, '0')}`,
    label: `${monthStr}/${year}`,
  };
}

/**
 * Painel financeiro (Etapa 12): saldos por conta (com o dinheiro de
 * terceiros separado do próprio), fluxo do mês atual, vencidos y
 * vínculos de conciliação pendentes. Também gestionàs contas
 * e as categorias da empresa.
 */
export function FinanceDashboardPage() {
  const { company, companyId } = useCurrentCompany();
  const queryClient = useQueryClient();
  const [accountError, setAccountError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [showCategoryForm, setShowCategoryForm] = useState(false);

  const month = currentMonthRange();
  const today = new Date().toISOString().slice(0, 10);

  const accountsQuery = useQuery({
    queryKey: ['company', companyId, 'accounts-with-balances'],
    queryFn: () => listAccountsWithBalances(companyId as string),
    enabled: Boolean(companyId),
  });
  const categoriesQuery = useQuery({
    queryKey: ['company', companyId, 'financial-categories'],
    queryFn: () => listCategories(companyId as string),
    enabled: Boolean(companyId),
  });
  const cashFlowQuery = useQuery({
    queryKey: ['company', companyId, 'cash-flow', month.start, month.end],
    queryFn: () => getCashFlow(companyId as string, month.start, month.end),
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
  const pendingLinksQuery = useQuery({
    queryKey: ['company', companyId, 'pending-links'],
    queryFn: () => listPendingLinks(companyId as string),
    enabled: Boolean(companyId),
  });
  const recentQuery = useQuery({
    queryKey: ['company', companyId, 'recent-transactions'],
    queryFn: () => listTransactions(companyId as string),
    enabled: Boolean(companyId),
  });

  const accounts = accountsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const cashFlow = cashFlowQuery.data;
  const overdueReceivables = overdueReceivablesQuery.data ?? [];
  const overduePayables = overduePayablesQuery.data ?? [];
  const pendingLinks = pendingLinksQuery.data;
  const recent = (recentQuery.data ?? []).slice(0, 10);

  const totalBalance = accounts.reduce((acc, a) => acc + a.current_balance, 0);
  const ownBalance = accounts.reduce((acc, a) => acc + a.own_balance, 0);
  const thirdPartyBalance = accounts.reduce((acc, a) => acc + a.third_party_balance, 0);
  const summary = cashFlow
    ? buildDashboardSummary({
        totalBalance,
        ownBalance,
        thirdPartyBalance,
        currentMonth: cashFlow,
        overdueReceivables,
        overduePayables,
        pendingLinks: pendingLinks?.total ?? 0,
      })
    : null;

  const createAccountMutation = useMutation({
    mutationFn: (values: Parameters<typeof createAccount>[1]) =>
      createAccount(companyId as string, values),
    onSuccess: () => {
      setAccountError(null);
      setShowAccountForm(false);
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'accounts-with-balances'] });
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'finance-options'] });
    },
    onError: (error: Error) => setAccountError(error.message),
  });

  const createCategoryMutation = useMutation({
    mutationFn: (values: Parameters<typeof createCategory>[1]) =>
      createCategory(companyId as string, values),
    onSuccess: () => {
      setCategoryError(null);
      setShowCategoryForm(false);
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'financial-categories'] });
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'finance-options'] });
    },
    onError: (error: Error) => setCategoryError(error.message),
  });

  const toggleAccountMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      setAccountActive(companyId as string, id, isActive),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'accounts-with-balances'] });
    },
  });

  const isLoading =
    accountsQuery.isLoading ||
    cashFlowQuery.isLoading ||
    overdueReceivablesQuery.isLoading ||
    overduePayablesQuery.isLoading ||
    pendingLinksQuery.isLoading;

  return (
    <RequireRole roles={['admin', 'financial']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Finanças</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · Painel financeiro
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/finanzas/movimientos/nuevo">
              <Button>Nova movimentação</Button>
            </Link>
            <Link to="/finanzas/conciliacion">
              <Button variant="secondary">Conciliação</Button>
            </Link>
            <Link to="/finanzas/reportes">
              <Button variant="secondary">Relatórios</Button>
            </Link>
          </div>
        </div>

        {(accountsQuery.isError || cashFlowQuery.isError) && (
          <Alert variant="error">Não foi possível carregar os dados financeiros da empresa.</Alert>
        )}

        {isLoading ? (
          <p className="text-sm text-slate-500">Carregando…</p>
        ) : (
          summary && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardBody>
                  <p className="text-sm text-slate-500">Saldo total em caixa</p>
                  <p className="text-2xl font-bold text-slate-900">{formatBRL(summary.totalBalance)}</p>
                  <p className="text-xs text-slate-500">
                    Próprio {formatBRL(summary.ownBalance)} · De terceiros{' '}
                    {formatBRL(summary.thirdPartyBalance)}
                  </p>
                </CardBody>
              </Card>
              <Card>
                <CardBody>
                  <p className="text-sm text-slate-500">Resultado próprio — {month.label}</p>
                  <p className="text-2xl font-bold text-slate-900">{formatBRL(summary.currentMonth.netOwn)}</p>
                  <p className="text-xs text-slate-500">
                    Receitas {formatBRL(summary.currentMonth.ownIncome)} · Despesas{' '}
                    {formatBRL(summary.currentMonth.ownExpense)}
                  </p>
                </CardBody>
              </Card>
              <Card>
                <CardBody>
                  <p className="text-sm text-slate-500">Dinheiro de terceiros em trânsito — {month.label}</p>
                  <p className="text-2xl font-bold text-slate-900">
                    {formatBRL(summary.currentMonth.netThirdParty)}
                  </p>
                  <p className="text-xs text-slate-500">
                    Entradas {formatBRL(summary.currentMonth.thirdPartyIn)} · Saídas{' '}
                    {formatBRL(summary.currentMonth.thirdPartyOut)}
                  </p>
                </CardBody>
              </Card>
              <Card>
                <CardBody>
                  <p className="text-sm text-slate-500">Vencidos</p>
                  <p className="text-2xl font-bold text-slate-900">
                    {summary.overdueReceivablesCount + summary.overduePayablesCount}
                  </p>
                  <p className="text-xs text-slate-500">
                    A receber {formatBRL(summary.overdueReceivablesTotal)} · A pagar{' '}
                    {formatBRL(summary.overduePayablesTotal)}
                  </p>
                </CardBody>
              </Card>
            </div>
          )
        )}

        {(pendingLinks?.total ?? 0) > 0 && (
          <Alert variant="warning" title="Conciliação pendente">
            Há {pendingLinks?.total} registro(s) de aluguéis, reparos, liquidações ou
            comissões sem vincular às finanças.{' '}
            <Link to="/finanzas/conciliacion" className="font-medium text-amber-800 underline">
              Ir para a conciliação
            </Link>
          </Alert>
        )}

        <Card>
          <CardHeader
            title="Saldos por conta"
            subtitle="Saldo inicial + movimentações pagas. As pendentes não movimentam o saldo. O dinheiro de terceiros (aluguéis recebidos antes do repasse) é mostrado separado do próprio."
          />
          <CardBody>
            <Table
              headers={['Conta', 'Tipo', 'Saldo inicial', 'Próprio', 'De terceiros', 'Saldo atual', '']}
              emptyMessage={accountsQuery.isLoading ? 'Carregando…' : 'Ainda não há contas.'}
            >
              {accounts.map((account) => (
                <TableRow key={account.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">{account.name}</span>
                    <span className="block text-xs text-slate-500">
                      {account.bank_name ?? ''}
                      {!account.is_active ? ' · Inativa' : ''}
                    </span>
                  </TableCell>
                  <TableCell>{ACCOUNT_TYPE_LABELS[account.type]}</TableCell>
                  <TableCell>{formatBRL(account.initial_balance)}</TableCell>
                  <TableCell>{formatBRL(account.own_balance)}</TableCell>
                  <TableCell>{formatBRL(account.third_party_balance)}</TableCell>
                  <TableCell>
                    <span className="font-medium text-slate-900">{formatBRL(account.current_balance)}</span>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        toggleAccountMutation.mutate({
                          id: account.id,
                          isActive: !account.is_active,
                        })
                      }
                    >
                      {account.is_active ? 'Desativar' : 'Ativar'}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
            <div className="mt-4">
              {showAccountForm ? (
                <AccountForm
                  onSubmit={(values) => createAccountMutation.mutate(values)}
                  submitting={createAccountMutation.isPending}
                  submitError={accountError}
                />
              ) : (
                <Button variant="secondary" size="sm" onClick={() => setShowAccountForm(true)}>
                  Nova conta
                </Button>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Movimentações recentes"
            subtitle="As 10 movimentações mais recentes. O dinheiro de terceiros (recebimentos de aluguel) nunca é mostrado como receita própria."
          />
          <CardBody>
            <Table
              headers={['Movimentação', 'Conta', 'Tipo', 'Dinheiro', 'Valor', 'Status', '']}
              emptyMessage={recentQuery.isLoading ? 'Carregando…' : 'Ainda não há movimentações.'}
            >
              {recent.map((tx) => {
                const overdue = isOverdueTransaction(tx, today);
                return (
                  <TableRow key={tx.id}>
                    <TableCell>
                      <span className="font-medium text-slate-900">{tx.description}</span>
                      <span className="block text-xs text-slate-500">
                        {tx.category_name ?? 'Sem categoria'} ·{' '}
                        {tx.paid_at ? `pago ${formatDate(tx.paid_at)}` : `vence ${formatDate(tx.due_date)}`}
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
                    <TableCell>
                      <Badge variant={overdue ? 'danger' : statusBadge[tx.status]}>
                        {overdue ? 'Vencido' : FINANCIAL_STATUS_LABELS[tx.status]}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Link to="/finanzas/movimientos" className="text-emerald-700 hover:underline">
                        Ver
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })}
            </Table>
            <div className="mt-4">
              <Link to="/finanzas/movimientos">
                <Button variant="secondary" size="sm">
                  Ver todas as movimentações
                </Button>
              </Link>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Categorias"
            subtitle="Cada empresa define suas categorias. Não há categorias padrão no sistema; estas são as da sua empresa."
          />
          <CardBody>
            {categories.length === 0 ? (
              <p className="text-sm text-slate-500">
                Ainda não há categorias. Crie a primeira abaixo.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {categories.map((category) => (
                  <Badge key={category.id} variant="default">
                    {category.name} · {category.type === 'income' ? 'Receita' : category.type === 'expense' ? 'Despesa' : 'Transferência'}
                  </Badge>
                ))}
              </div>
            )}
            <div className="mt-4">
              {showCategoryForm ? (
                <CategoryForm
                  categories={categories}
                  onSubmit={(values) => createCategoryMutation.mutate(values)}
                  submitting={createCategoryMutation.isPending}
                  submitError={categoryError}
                />
              ) : (
                <Button variant="secondary" size="sm" onClick={() => setShowCategoryForm(true)}>
                  Nova categoria
                </Button>
              )}
            </div>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
