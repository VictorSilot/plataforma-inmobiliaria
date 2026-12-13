import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Select,
  Table,
  TableCell,
  TableRow,
} from '@/components/ui';
import { formatBRL, formatDate } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { PAYMENT_METHOD_LABELS } from '@/features/alquileres/types';
import { listActiveAccounts } from '../services/accounts';
import { listCategories } from '../services/categories';
import {
  linkCommission,
  linkOwnerSettlement,
  linkRentPayment,
  linkRepairPayment,
  listPendingLinks,
  type PendingCommission,
  type PendingRentPayment,
  type PendingRepairPayment,
  type PendingSettlement,
} from '../services/reconciliation';

/**
 * Conciliação (Etapa 12, §1.4): vincula a finanças os recebimentos de
 * aluguel, os pagamentos de reparo, as liquidações a proprietários
 * e as comissões de corretores que ainda não têm transação.
 *
 * Cada origem cria UMA única transação (deduplicação por
 * related_entity_type + related_entity_id); se já existe, se
 * reutiliza e não é criada outra. O recebimento de aluguel é dinheiro de
 * terceiros, nunca receita própria; o repasse é saída de terceiros y
 * a comissão de administração é receita própria.
 */
export function ReconciliationPage() {
  const { companyId } = useCurrentCompany();
  const { profile } = useCurrentUser();
  const queryClient = useQueryClient();
  const [accountId, setAccountId] = useState('');
  const [rentCategoryId, setRentCategoryId] = useState('');
  const [repairCategoryId, setRepairCategoryId] = useState('');
  const [repasseCategoryId, setRepasseCategoryId] = useState('');
  const [commissionCategoryId, setCommissionCategoryId] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pendingQuery = useQuery({
    queryKey: ['company', companyId, 'pending-links'],
    queryFn: () => listPendingLinks(companyId as string),
    enabled: Boolean(companyId),
  });
  const accountsQuery = useQuery({
    queryKey: ['company', companyId, 'active-accounts'],
    queryFn: () => listActiveAccounts(companyId as string),
    enabled: Boolean(companyId),
  });
  const categoriesQuery = useQuery({
    queryKey: ['company', companyId, 'financial-categories'],
    queryFn: () => listCategories(companyId as string),
    enabled: Boolean(companyId),
  });

  const pending = pendingQuery.data;
  const accounts = accountsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const selectedAccount = accountId || accounts[0]?.id || '';

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'pending-links'] });
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'transactions'] });
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'accounts-with-balances'] });
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'cash-flow'] });
  };

  const linkRentMutation = useMutation({
    mutationFn: (payment: PendingRentPayment) =>
      linkRentPayment(companyId as string, payment, {
        accountId: selectedAccount,
        categoryId: rentCategoryId || null,
        createdBy: profile?.id ?? null,
      }),
    onSuccess: (tx) => {
      setMessage(`Recebimento vinculado às finanças: ${formatBRL(tx.value)} (dinheiro de terceiros).`);
      setError(null);
      invalidate();
    },
    onError: (err: Error) => setError(err.message),
  });

  const linkRepairMutation = useMutation({
    mutationFn: (payment: PendingRepairPayment) =>
      linkRepairPayment(companyId as string, payment, {
        accountId: selectedAccount,
        categoryId: repairCategoryId || null,
        createdBy: profile?.id ?? null,
      }),
    onSuccess: (tx) => {
      setMessage(`Pagamento de reparo vinculado às finanças: ${formatBRL(tx.value)} (gasto próprio).`);
      setError(null);
      invalidate();
    },
    onError: (err: Error) => setError(err.message),
  });

  const linkSettlementMutation = useMutation({
    mutationFn: (settlement: PendingSettlement) =>
      linkOwnerSettlement(companyId as string, settlement, {
        accountId: selectedAccount,
        categoryId: repasseCategoryId || null,
        commissionCategoryId: commissionCategoryId || null,
        createdBy: profile?.id ?? null,
      }),
    onSuccess: ({ repasse, commission }) => {
      setMessage(
        `Liquidação vinculada: repasse ${formatBRL(repasse.value)} (terceiros)` +
          (commission ? ` e comissão própria ${formatBRL(commission.value)}.` : '.'),
      );
      setError(null);
      invalidate();
    },
    onError: (err: Error) => setError(err.message),
  });

  const linkCommissionMutation = useMutation({
    mutationFn: (commission: PendingCommission) =>
      linkCommission(companyId as string, commission, {
        accountId: selectedAccount,
        categoryId: commissionCategoryId || null,
        createdBy: profile?.id ?? null,
      }),
    onSuccess: (tx) => {
      setMessage(`Comissão vinculada às finanças: ${formatBRL(tx.value)} (gasto próprio).`);
      setError(null);
      invalidate();
    },
    onError: (err: Error) => setError(err.message),
  });

  const isLinking =
    linkRentMutation.isPending ||
    linkRepairMutation.isPending ||
    linkSettlementMutation.isPending ||
    linkCommissionMutation.isPending;

  function categorySelect(
    label: string,
    value: string,
    onChange: (value: string) => void,
  ) {
    return (
      <Field label={label}>
        <Select value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Sem categoria</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </Select>
      </Field>
    );
  }

  return (
    <RequireRole roles={['admin', 'financial']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Conciliação</h1>
          <p className="text-slate-600">
            Vincule às finanças os recebimentos, pagamentos, liquidações e comissões sem transação.
            Cada origem cria uma única transação: se já existir, ela é reutilizada.
          </p>
        </div>

        {message && <Alert variant="success">{message}</Alert>}
        {error && <Alert variant="error">{error}</Alert>}
        {pendingQuery.isError && (
          <Alert variant="error">Não foi possível carregar os pendentes de conciliação.</Alert>
        )}

        <Card>
          <CardHeader
            title="Conta e categorias para os vínculos"
            subtitle="A conta é obrigatória: é onde o dinheiro entra ou sai. As categorias são opcionais."
          />
          <CardBody>
            <div className="flex max-w-4xl flex-wrap gap-4">
              <div className="w-64">
                <Field label="Conta">
                  <Select value={selectedAccount} onChange={(e) => setAccountId(e.target.value)}>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="w-64">
                {categorySelect('Categoria de recebimentos de aluguel', rentCategoryId, setRentCategoryId)}
              </div>
              <div className="w-64">
                {categorySelect('Categoria de reparos', repairCategoryId, setRepairCategoryId)}
              </div>
              <div className="w-64">
                {categorySelect('Categoria de repasses', repasseCategoryId, setRepasseCategoryId)}
              </div>
              <div className="w-64">
                {categorySelect('Categoria de comissões', commissionCategoryId, setCommissionCategoryId)}
              </div>
            </div>
            {accounts.length === 0 && (
              <p className="mt-2 text-sm text-amber-700">
                Não há contas ativas: crie uma conta no painel financeiro antes de conciliar.
              </p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Recebimentos de aluguel sem vincular"
            subtitle="Cada recebimento cria uma transação 'a receber' de terceiros pelo valor recebido. Nunca é receita própria."
          />
          <CardBody>
            <Table
              headers={['Recebimento', 'Inquilino', 'Valor', 'Data de pagamento', '']}
              emptyMessage={
                pendingQuery.isLoading
                  ? 'Carregando…'
                  : 'Não há recebimentos de aluguel pendentes de conciliação.'
              }
            >
              {(pending?.rentPayments ?? []).map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">
                      Aluguel {payment.reference_month ?? 'sem mês'}
                    </span>
                    <span className="block text-xs text-slate-500">
                      Vencia {formatDate(payment.charge_due_date)}
                    </span>
                  </TableCell>
                  <TableCell>{payment.tenant_name ?? '—'}</TableCell>
                  <TableCell>{formatBRL(payment.value)}</TableCell>
                  <TableCell>{formatDate(payment.paid_at)}</TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      loading={isLinking}
                      disabled={!selectedAccount}
                      onClick={() => linkRentMutation.mutate(payment)}
                    >
                      Vincular às finanças
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Pagamentos de reparo sem vincular"
            subtitle="Cada pagamento cria uma transação de despesa própria pelo valor pago."
          />
          <CardBody>
            <Table
              headers={['Pagamento', 'Projeto', 'Valor', 'Data de pagamento', '']}
              emptyMessage={
                pendingQuery.isLoading
                  ? 'Carregando…'
                  : 'Não há pagamentos de reparo pendentes de conciliação.'
              }
            >
              {(pending?.repairPayments ?? []).map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">Pagamento de reparo</span>
                    <span className="block text-xs text-slate-500">
                      {payment.payment_method ? PAYMENT_METHOD_LABELS[payment.payment_method] : 'Sem método informado'}
                    </span>
                  </TableCell>
                  <TableCell>{payment.project_title ?? '—'}</TableCell>
                  <TableCell>{formatBRL(payment.value)}</TableCell>
                  <TableCell>{formatDate(payment.paid_at)}</TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      loading={isLinking}
                      disabled={!selectedAccount}
                      onClick={() => linkRepairMutation.mutate(payment)}
                    >
                      Vincular às finanças
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Liquidações sem vincular"
            subtitle="Cada liquidação cria o repasse (a pagar de terceiros pelo líquido) e, se houver comissão, a receita própria da comissão."
          />
          <CardBody>
            <Table
              headers={['Liquidação', 'Proprietário', 'Líquido a transferir', 'Comissão', 'Status', '']}
              emptyMessage={
                pendingQuery.isLoading
                  ? 'Carregando…'
                  : 'Não há liquidações pendentes de conciliação.'
              }
            >
              {(pending?.settlements ?? []).map((settlement) => (
                <TableRow key={settlement.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">
                      Liquidação {settlement.reference_month}
                    </span>
                    <span className="block text-xs text-slate-500">
                      Pago pelo inquilino {formatBRL(settlement.tenant_paid_value)}
                    </span>
                  </TableCell>
                  <TableCell>{settlement.owner_name ?? '—'}</TableCell>
                  <TableCell>{formatBRL(settlement.net_value)}</TableCell>
                  <TableCell>{formatBRL(settlement.commission_value)}</TableCell>
                  <TableCell>
                    <Badge variant={settlement.status === 'paid' ? 'success' : 'warning'}>
                      {settlement.status === 'paid' ? 'Paga' : settlement.status === 'partially_paid' ? 'Parcial' : 'Pendente'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      loading={isLinking}
                      disabled={!selectedAccount}
                      onClick={() => linkSettlementMutation.mutate(settlement)}
                    >
                      Vincular às finanças
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Comissões pagas sem vincular"
            subtitle="Cada comissão paga cria uma transação de despesa própria pelo seu valor."
          />
          <CardBody>
            <Table
              headers={['Comissão', 'Corretor', 'Valor', 'Data de pagamento', '']}
              emptyMessage={
                pendingQuery.isLoading
                  ? 'Carregando…'
                  : 'Não há comissões pagas pendentes de conciliação.'
              }
            >
              {(pending?.commissions ?? []).map((commission) => (
                <TableRow key={commission.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">
                      {commission.rule_name ?? 'Comissão'}
                    </span>
                    <span className="block text-xs text-slate-500">
                      Base {formatBRL(commission.base_value)} · {commission.percent}%
                    </span>
                  </TableCell>
                  <TableCell>{commission.broker_name ?? '—'}</TableCell>
                  <TableCell>{formatBRL(commission.value)}</TableCell>
                  <TableCell>{formatDate(commission.paid_at)}</TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      loading={isLinking}
                      disabled={!selectedAccount}
                      onClick={() => linkCommissionMutation.mutate(commission)}
                    >
                      Vincular às finanças
                    </Button>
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
