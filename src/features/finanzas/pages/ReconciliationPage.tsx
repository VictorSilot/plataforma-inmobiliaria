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
 * Conciliación (Etapa 12, §1.4): vincula a finanzas los cobros de
 * alquiler, los pagos de reparación, las liquidaciones a propietarios
 * y las comisiones de corredores que aún no tienen transacción.
 *
 * Cada origen crea UNA sola transacción (deduplicación por
 * related_entity_type + related_entity_id); si ya existe, se
 * reutiliza y no se crea otra. El cobro de alquiler es dinero de
 * terceros, nunca ingreso propio; el repasse es salida de terceros y
 * la comisión de administración es ingreso propio.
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
      setMessage(`Cobro vinculado a finanzas: ${formatBRL(tx.value)} (dinero de terceros).`);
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
      setMessage(`Pago de reparación vinculado a finanzas: ${formatBRL(tx.value)} (gasto propio).`);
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
        `Liquidación vinculada: repasse ${formatBRL(repasse.value)} (terceros)` +
          (commission ? ` y comisión propia ${formatBRL(commission.value)}.` : '.'),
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
      setMessage(`Comisión vinculada a finanzas: ${formatBRL(tx.value)} (gasto propio).`);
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
          <option value="">Sin categoría</option>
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
          <h1 className="text-2xl font-bold text-slate-900">Conciliación</h1>
          <p className="text-slate-600">
            Vincula a finanzas los cobros, pagos, liquidaciones y comisiones sin transacción.
            Cada origen crea una sola transacción: si ya existe, se reutiliza.
          </p>
        </div>

        {message && <Alert variant="success">{message}</Alert>}
        {error && <Alert variant="error">{error}</Alert>}
        {pendingQuery.isError && (
          <Alert variant="error">No se pudieron cargar los pendientes de conciliación.</Alert>
        )}

        <Card>
          <CardHeader
            title="Cuenta y categorías para los enlaces"
            subtitle="La cuenta es obligatoria: es donde entra o sale el dinero. Las categorías son opcionales."
          />
          <CardBody>
            <div className="flex max-w-4xl flex-wrap gap-4">
              <div className="w-64">
                <Field label="Cuenta">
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
                {categorySelect('Categoría de cobros de alquiler', rentCategoryId, setRentCategoryId)}
              </div>
              <div className="w-64">
                {categorySelect('Categoría de reparaciones', repairCategoryId, setRepairCategoryId)}
              </div>
              <div className="w-64">
                {categorySelect('Categoría de repasses', repasseCategoryId, setRepasseCategoryId)}
              </div>
              <div className="w-64">
                {categorySelect('Categoría de comisiones', commissionCategoryId, setCommissionCategoryId)}
              </div>
            </div>
            {accounts.length === 0 && (
              <p className="mt-2 text-sm text-amber-700">
                No hay cuentas activas: crea una cuenta en el panel financiero antes de conciliar.
              </p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Cobros de alquiler sin vincular"
            subtitle="Cada cobro crea una transacción 'por cobrar' de terceros por el valor cobrado. Nunca es ingreso propio."
          />
          <CardBody>
            <Table
              headers={['Cobro', 'Inquilino', 'Valor', 'Fecha de pago', '']}
              emptyMessage={
                pendingQuery.isLoading
                  ? 'Cargando…'
                  : 'No hay cobros de alquiler pendientes de conciliar.'
              }
            >
              {(pending?.rentPayments ?? []).map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">
                      Alquiler {payment.reference_month ?? 'sin mes'}
                    </span>
                    <span className="block text-xs text-slate-500">
                      Vencía {formatDate(payment.charge_due_date)}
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
                      Vincular a finanzas
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Pagos de reparación sin vincular"
            subtitle="Cada pago crea una transacción de egreso propio por el valor pagado."
          />
          <CardBody>
            <Table
              headers={['Pago', 'Proyecto', 'Valor', 'Fecha de pago', '']}
              emptyMessage={
                pendingQuery.isLoading
                  ? 'Cargando…'
                  : 'No hay pagos de reparación pendientes de conciliar.'
              }
            >
              {(pending?.repairPayments ?? []).map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">Pago de reparación</span>
                    <span className="block text-xs text-slate-500">
                      {payment.payment_method ? PAYMENT_METHOD_LABELS[payment.payment_method] : 'Sin método informado'}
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
                      Vincular a finanzas
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Liquidaciones sin vincular"
            subtitle="Cada liquidación crea el repasse (por pagar de terceros por el neto) y, si hay comisión, el ingreso propio de la comisión."
          />
          <CardBody>
            <Table
              headers={['Liquidación', 'Propietario', 'Neto a transferir', 'Comisión', 'Estado', '']}
              emptyMessage={
                pendingQuery.isLoading
                  ? 'Cargando…'
                  : 'No hay liquidaciones pendientes de conciliar.'
              }
            >
              {(pending?.settlements ?? []).map((settlement) => (
                <TableRow key={settlement.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">
                      Liquidación {settlement.reference_month}
                    </span>
                    <span className="block text-xs text-slate-500">
                      Pagado por el inquilino {formatBRL(settlement.tenant_paid_value)}
                    </span>
                  </TableCell>
                  <TableCell>{settlement.owner_name ?? '—'}</TableCell>
                  <TableCell>{formatBRL(settlement.net_value)}</TableCell>
                  <TableCell>{formatBRL(settlement.commission_value)}</TableCell>
                  <TableCell>
                    <Badge variant={settlement.status === 'paid' ? 'success' : 'warning'}>
                      {settlement.status === 'paid' ? 'Pagada' : settlement.status === 'partially_paid' ? 'Parcial' : 'Pendiente'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      loading={isLinking}
                      disabled={!selectedAccount}
                      onClick={() => linkSettlementMutation.mutate(settlement)}
                    >
                      Vincular a finanzas
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Comisiones pagadas sin vincular"
            subtitle="Cada comisión pagada crea una transacción de egreso propio por su valor."
          />
          <CardBody>
            <Table
              headers={['Comisión', 'Corredor', 'Valor', 'Fecha de pago', '']}
              emptyMessage={
                pendingQuery.isLoading
                  ? 'Cargando…'
                  : 'No hay comisiones pagadas pendientes de conciliar.'
              }
            >
              {(pending?.commissions ?? []).map((commission) => (
                <TableRow key={commission.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">
                      {commission.rule_name ?? 'Comisión'}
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
                      Vincular a finanzas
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
