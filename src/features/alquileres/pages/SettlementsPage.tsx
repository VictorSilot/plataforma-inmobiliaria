import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import {
  Alert, Badge, Button, Card, CardBody, CardHeader, Field, Input, Select,
  Table, TableCell, TableRow,
} from '@/components/ui';
import { formatBRL } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { computeCommission } from '../services/money';
import { listPaymentsByRental, listRentalOptions, listRentals } from '../services/rentals';
import {
  computeMonthlySettlement, createCommission, createSettlementForRental,
  listCommissionsByMonth, listCommissionRules, listSettlementsByMonth,
  markSettlementPaid, setCommissionStatus,
} from '../services/settlements';
import {
  COMMISSION_RULE_TYPE_LABELS, COMMISSION_STATUS_LABELS, SETTLEMENT_STATUS_LABELS,
} from '../types';
import { commissionSchema, type CommissionFormValues } from '../validation';
import { z } from 'zod';

/**
 * Repasse mensal (Etapa 7): por proprietário e por corretor.
 *
 * Por proprietário: o pago pelo locatário no mês, menos a
 * comissão de administração do contrato, menos as despesas
 * autorizadas = líquido a transferir. Distingue-se dinheiro recebido
 * (pago pelo locatário), dinheiro retido (comissão) e dinheiro
 * transferido (líquido, com data e estado de transferência).
 *
 * Por corretor: comissões do mês segundo as regras configuradas, com
 * seu estado (pendente / aprovada / paga / cancelada).
 */

const settlementFormSchema = z.object({
  rental_contract_id: z.string().uuid('Selecione a locação.'),
  reference_month: z.string().regex(/^\d{4}-\d{2}$/, 'O mês deve ter o formato AAAA-MM.'),
  expenses_value: z.number().min(0, 'As despesas não podem ser negativas.'),
});

type SettlementFormInput = z.infer<typeof settlementFormSchema>;

export function SettlementsPage() {
  const { company, companyId } = useCurrentCompany();
  const queryClient = useQueryClient();
  const [referenceMonth, setReferenceMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [settlementError, setSettlementError] = useState<string | null>(null);
  const [settlementOk, setSettlementOk] = useState<string | null>(null);
  const [commissionError, setCommissionError] = useState<string | null>(null);
  const [commissionOk, setCommissionOk] = useState<string | null>(null);
  const [transferDateById, setTransferDateById] = useState<Record<string, string>>({});

  const rentalsQuery = useQuery({
    queryKey: ['company', companyId, 'rentals'],
    queryFn: () => listRentals(companyId as string),
    enabled: Boolean(companyId),
  });
  const optionsQuery = useQuery({
    queryKey: ['company', companyId, 'rental-options'],
    queryFn: () => listRentalOptions(companyId as string),
    enabled: Boolean(companyId),
  });
  const rulesQuery = useQuery({
    queryKey: ['company', companyId, 'commission-rules'],
    queryFn: () => listCommissionRules(companyId as string),
    enabled: Boolean(companyId),
  });
  const settlementsQuery = useQuery({
    queryKey: ['company', companyId, 'settlements', referenceMonth],
    queryFn: () => listSettlementsByMonth(companyId as string, referenceMonth),
    enabled: Boolean(companyId),
  });
  const commissionsQuery = useQuery({
    queryKey: ['company', companyId, 'commissions', referenceMonth],
    queryFn: () => listCommissionsByMonth(companyId as string, referenceMonth),
    enabled: Boolean(companyId),
  });

  const rentals = rentalsQuery.data ?? [];
  const settlements = settlementsQuery.data ?? [];
  const commissions = commissionsQuery.data ?? [];
  const rules = (rulesQuery.data ?? []).filter((rule) => rule.is_active);
  const brokers = optionsQuery.data?.brokers ?? [];

  const settlementForm = useForm<SettlementFormInput>({
    resolver: zodResolver(settlementFormSchema),
    defaultValues: { rental_contract_id: '', reference_month: referenceMonth, expenses_value: 0 },
  });
  const selectedRentalId = settlementForm.watch('rental_contract_id');
  const watchedExpenses = settlementForm.watch('expenses_value');
  const selectedRental = rentals.find((rental) => rental.id === selectedRentalId);

  const rentalPaymentsQuery = useQuery({
    queryKey: ['company', companyId, 'rental', selectedRentalId, 'payments'],
    queryFn: () => listPaymentsByRental(companyId as string, selectedRentalId as string),
    enabled: Boolean(companyId && selectedRentalId),
  });
  const settlementPreview = useMemo(() => {
    if (!selectedRental) return null;
    return computeMonthlySettlement(
      rentalPaymentsQuery.data ?? [],
      referenceMonth,
      selectedRental,
      watchedExpenses ?? 0,
    );
  }, [selectedRental, rentalPaymentsQuery.data, referenceMonth, watchedExpenses]);

  const commissionForm = useForm<CommissionFormValues>({
    resolver: zodResolver(commissionSchema),
    defaultValues: {
      broker_id: '',
      commission_rule_id: '',
      source_type: 'rent',
      source_id: '',
      base_value: undefined,
    },
  });
  const selectedRule = rules.find((rule) => rule.id === commissionForm.watch('commission_rule_id'));
  const watchedBaseValue = commissionForm.watch('base_value');
  const commissionPreview = useMemo(() => {
    if (!selectedRule || !watchedBaseValue) return null;
    return computeCommission(watchedBaseValue, {
      percent: selectedRule.percent,
      minValue: selectedRule.min_value,
      maxValue: selectedRule.max_value,
    });
  }, [selectedRule, watchedBaseValue]);

  const settlementTotals = useMemo(() => {
    return settlements.reduce(
      (acc, settlement) => ({
        paid: acc.paid + settlement.tenant_paid_value,
        commission: acc.commission + settlement.commission_value,
        expenses: acc.expenses + settlement.expenses_value,
        net: acc.net + settlement.net_value,
      }),
      { paid: 0, commission: 0, expenses: 0, net: 0 },
    );
  }, [settlements]);

  const commissionTotals = useMemo(() => {
    return commissions.reduce(
      (acc, commission) => ({
        total: acc.total + commission.value,
        pending: acc.pending + (commission.status === 'pending' ? commission.value : 0),
        paid: acc.paid + (commission.status === 'paid' ? commission.value : 0),
      }),
      { total: 0, pending: 0, paid: 0 },
    );
  }, [commissions]);

  const markPaidMutation = useMutation({
    mutationFn: ({ id, date }: { id: string; date: string }) => markSettlementPaid(id, date),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'settlements', referenceMonth] });
    },
  });
  const commissionStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'approved' | 'paid' | 'cancelled' }) =>
      setCommissionStatus(id, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'commissions', referenceMonth] });
    },
  });

  async function onCreateSettlement(values: SettlementFormInput) {
    if (!companyId || !selectedRental || !settlementPreview) return;
    setSettlementError(null);
    setSettlementOk(null);
    try {
      await createSettlementForRental(companyId, selectedRental, {
        reference_month: values.reference_month,
        tenantPaidValue: settlementPreview.tenantPaidValue,
        expensesValue: values.expenses_value,
      });
      setSettlementOk(
        `Repasse criado: líquido a transferir ${formatBRL(settlementPreview.netValue)}.`,
      );
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'settlements', referenceMonth] });
    } catch (error) {
      setSettlementError(error instanceof Error ? error.message : 'Não foi possível criar o repasse.');
    }
  }

  async function onCreateCommission(values: CommissionFormValues) {
    if (!companyId) return;
    setCommissionError(null);
    setCommissionOk(null);
    try {
      const commission = await createCommission(companyId, values);
      setCommissionOk(`Comissão registrada: ${formatBRL(commission.value)}.`);
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'commissions', referenceMonth] });
    } catch (error) {
      setCommissionError(error instanceof Error ? error.message : 'Não foi possível registrar a comissão.');
    }
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'financial']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Repasse mensal</h1>
          <p className="text-slate-600">
            {company?.trade_name ?? company?.legal_name ?? ''} · Por proprietário e por corretor.
          </p>
        </div>

        <Card>
          <CardHeader title="Mês de repasse" subtitle="Os repasses e comissões são agrupados por mês de referência." />
          <CardBody>
            <div className="max-w-xs">
              <Field label="Mês (AAAA-MM)">
                <Input
                  value={referenceMonth}
                  onChange={(event) => {
                    setReferenceMonth(event.target.value);
                    settlementForm.setValue('reference_month', event.target.value);
                  }}
                  placeholder="2026-12"
                />
              </Field>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Por proprietário"
            subtitle="Dinheiro recebido (locatário) − dinheiro retido (comissão) − despesas autorizadas = dinheiro a transferir (líquido)."
          />
          <CardBody>
            <dl className="mb-4 flex flex-wrap gap-6 text-sm">
              <div>
                <dt className="text-slate-500">Recebido de locatários</dt>
                <dd className="font-medium text-slate-900">{formatBRL(settlementTotals.paid)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Retido (comissões)</dt>
                <dd className="font-medium text-slate-900">{formatBRL(settlementTotals.commission)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Despesas descontadas</dt>
                <dd className="font-medium text-slate-900">{formatBRL(settlementTotals.expenses)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Líquido a transferir</dt>
                <dd className="font-medium text-emerald-700">{formatBRL(settlementTotals.net)}</dd>
              </div>
            </dl>

            <Table
              headers={['Proprietário', 'Imóvel', 'Recebido', 'Comissão', 'Despesas', 'Líquido', 'Transferência', 'Estado', '']}
              emptyMessage={settlementsQuery.isLoading ? 'Carregando…' : 'Não há repasses neste mês.'}
            >
              {settlements.map((settlement) => (
                <TableRow key={settlement.id}>
                  <TableCell>{settlement.owner_name}</TableCell>
                  <TableCell>{settlement.property_title}</TableCell>
                  <TableCell>{formatBRL(settlement.tenant_paid_value)}</TableCell>
                  <TableCell>{formatBRL(settlement.commission_value)}</TableCell>
                  <TableCell>{formatBRL(settlement.expenses_value)}</TableCell>
                  <TableCell className="font-medium">{formatBRL(settlement.net_value)}</TableCell>
                  <TableCell>
                    {settlement.transfer_date
                      ? settlement.transfer_date
                      : 'Sem data de transferência'}
                  </TableCell>
                  <TableCell>
                    <Badge variant={settlement.status === 'paid' ? 'success' : 'info'}>
                      {SETTLEMENT_STATUS_LABELS[settlement.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {settlement.status === 'pending' && (
                      <span className="flex items-center gap-1">
                        <Input
                          type="date"
                          aria-label="Data de transferência"
                          className="w-36"
                          value={transferDateById[settlement.id] ?? ''}
                          onChange={(event) =>
                            setTransferDateById((prev) => ({ ...prev, [settlement.id]: event.target.value }))
                          }
                        />
                        <Button
                          size="sm"
                          disabled={!transferDateById[settlement.id] || markPaidMutation.isPending}
                          onClick={() =>
                            markPaidMutation.mutate({
                              id: settlement.id,
                              date: transferDateById[settlement.id],
                            })
                          }
                        >
                          Marcar como pago
                        </Button>
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </Table>

            <form onSubmit={settlementForm.handleSubmit(onCreateSettlement)} className="mt-6 space-y-3 border-t border-slate-200 pt-4">
              <h3 className="font-semibold text-slate-900">Criar repasse do mês</h3>
              {settlementError && <Alert variant="error">{settlementError}</Alert>}
              {settlementOk && <Alert variant="success">{settlementOk}</Alert>}
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Locação" error={settlementForm.formState.errors.rental_contract_id?.message}>
                  <Select {...settlementForm.register('rental_contract_id')}>
                    <option value="">Selecione…</option>
                    {rentals.map((rental) => (
                      <option key={rental.id} value={rental.id}>
                        {rental.property_title} — {rental.tenant_name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Despesas autorizadas (R$)" error={settlementForm.formState.errors.expenses_value?.message}>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    {...settlementForm.register('expenses_value', { valueAsNumber: true })}
                  />
                </Field>
                <div className="flex items-end">
                  <Button type="submit" loading={settlementForm.formState.isSubmitting} disabled={!settlementPreview}>
                    Criar repasse
                  </Button>
                </div>
              </div>
              {settlementPreview && selectedRental && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
                  <p>
                    Pago pelo locatário em {referenceMonth}:{' '}
                    <strong>{formatBRL(settlementPreview.tenantPaidValue)}</strong> · Comissão (
                    {selectedRental.admin_commission_percent !== null
                      ? `${selectedRental.admin_commission_percent} %`
                      : 'sem comissão configurada'}
                    ): <strong>{formatBRL(settlementPreview.commissionValue)}</strong> · Despesas:{' '}
                    <strong>{formatBRL(settlementPreview.expensesValue)}</strong> · Líquido a transferir:{' '}
                    <strong>{formatBRL(settlementPreview.netValue)}</strong>
                  </p>
                </div>
              )}
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Por corretor" subtitle="Comissões do mês segundo as regras configuradas pela empresa." />
          <CardBody>
            <dl className="mb-4 flex flex-wrap gap-6 text-sm">
              <div>
                <dt className="text-slate-500">Total de comissões</dt>
                <dd className="font-medium text-slate-900">{formatBRL(commissionTotals.total)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Pendentes</dt>
                <dd className="font-medium text-amber-700">{formatBRL(commissionTotals.pending)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Pagas</dt>
                <dd className="font-medium text-emerald-700">{formatBRL(commissionTotals.paid)}</dd>
              </div>
            </dl>

            <Table
              headers={['Corretor', 'Regra', 'Origem', 'Base', '%', 'Comissão', 'Estado', '']}
              emptyMessage={commissionsQuery.isLoading ? 'Carregando…' : 'Não há comissões neste mês.'}
            >
              {commissions.map((commission) => (
                <TableRow key={commission.id}>
                  <TableCell>{commission.broker_name}</TableCell>
                  <TableCell>{commission.rule_name ?? '—'}</TableCell>
                  <TableCell>
                    {COMMISSION_RULE_TYPE_LABELS[commission.source_type as keyof typeof COMMISSION_RULE_TYPE_LABELS] ?? commission.source_type}
                  </TableCell>
                  <TableCell>{formatBRL(commission.base_value)}</TableCell>
                  <TableCell>{commission.percent} %</TableCell>
                  <TableCell className="font-medium">{formatBRL(commission.value)}</TableCell>
                  <TableCell>
                    <Badge variant={commission.status === 'paid' ? 'success' : commission.status === 'cancelled' ? 'default' : 'info'}>
                      {COMMISSION_STATUS_LABELS[commission.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <span className="flex gap-1">
                      {commission.status === 'pending' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => commissionStatusMutation.mutate({ id: commission.id, status: 'approved' })}
                        >
                          Aprobar
                        </Button>
                      )}
                      {commission.status === 'approved' && (
                        <Button
                          size="sm"
                          onClick={() => commissionStatusMutation.mutate({ id: commission.id, status: 'paid' })}
                        >
                          Marcar como paga
                        </Button>
                      )}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </Table>

            <form onSubmit={commissionForm.handleSubmit(onCreateCommission)} className="mt-6 space-y-3 border-t border-slate-200 pt-4">
              <h3 className="font-semibold text-slate-900">Registrar comissão</h3>
              {commissionError && <Alert variant="error">{commissionError}</Alert>}
              {commissionOk && <Alert variant="success">{commissionOk}</Alert>}
              {rules.length === 0 && (
                <Alert variant="warning">
                  Não há regras de comissão ativas. Crie uma regra em{' '}
                  <a href="/alquileres/reglas-comision" className="font-medium text-emerald-700 hover:underline">
                    Regras de comissão
                  </a>{' '}
                  antes de registrar comissões.
                </Alert>
              )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Corretor" error={commissionForm.formState.errors.broker_id?.message}>
                  <Select {...commissionForm.register('broker_id')}>
                    <option value="">Selecione…</option>
                    {brokers.map((broker) => (
                      <option key={broker.id} value={broker.id}>
                        {broker.full_name} · CRECI {broker.creci}/{broker.creci_state}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Regra de comissão" error={commissionForm.formState.errors.commission_rule_id?.message}>
                  <Select {...commissionForm.register('commission_rule_id')}>
                    <option value="">Selecione…</option>
                    {rules.map((rule) => (
                      <option key={rule.id} value={rule.id}>
                        {rule.name} ({rule.percent} %)
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Locação de origem" error={commissionForm.formState.errors.source_id?.message}>
                  <Select {...commissionForm.register('source_id')}>
                    <option value="">Selecione…</option>
                    {rentals.map((rental) => (
                      <option key={rental.id} value={rental.id}>
                        {rental.property_title} — {rental.tenant_name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Base de cálculo (R$)" error={commissionForm.formState.errors.base_value?.message}>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    {...commissionForm.register('base_value', { valueAsNumber: true })}
                  />
                </Field>
              </div>
              {commissionPreview !== null && selectedRule && (
                <p className="text-sm text-slate-700">
                  Comissão calculada com a regra «{selectedRule.name}» ({selectedRule.percent} %):{' '}
                  <strong>{formatBRL(commissionPreview)}</strong>
                </p>
              )}
              <Button type="submit" loading={commissionForm.formState.isSubmitting} disabled={rules.length === 0}>
                Registrar comissão
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}

// Fim da página de repasse mensal.