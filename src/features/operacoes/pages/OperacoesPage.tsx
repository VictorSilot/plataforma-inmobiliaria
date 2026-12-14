import { useMemo, useState } from 'react';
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
  Modal,
  Select,
  Table,
  TableCell,
  TableRow,
  Textarea,
} from '@/components/ui';
import { errorMessage, formatBRL, formatDate } from '@/lib/utils';
import {
  useBrokerOptions,
  useContactOptions,
  useOperationMutations,
  useOperations,
  usePartners,
  usePropertyOptions,
} from '../hooks';
import {
  aggregateMonthly,
  computeCommission,
  computeParticipants,
  round2,
} from '../services/calc';
import type { OperationInput } from '../services/operacoes';
import {
  COMMISSION_STATUS_LABELS,
  OPERATION_TYPE_LABELS,
  type CommissionStatus,
  type OperationType,
  type SalesOperation,
} from '../types';
import {
  MonthlyBarChart,
  NoCompanyAlert,
  PageShell,
  numberToInput,
  parseNumberInput,
} from '../components/shared';

const STATUS_VARIANT: Record<CommissionStatus, 'success' | 'warning' | 'default' | 'danger' | 'info'> = {
  estimada: 'default',
  contratada: 'info',
  devengada: 'warning',
  parcialmente_recebida: 'warning',
  recebida: 'success',
  pendente: 'danger',
  cancelada: 'danger',
};

interface FormState {
  operationType: OperationType;
  propertyId: string;
  buyerId: string;
  sellerId: string;
  brokerId: string;
  partnerCompanyId: string;
  propertyValue: string;
  commissionPercent: string;
  commissionStatus: CommissionStatus;
  expenses: string;
  amountReceived: string;
  monthlyRent: string;
  adminPercent: string;
  closedAt: string;
  expectedPaymentAt: string;
  notes: string;
  participants: Array<{ name: string; percent: string }>;
}

const EMPTY_FORM: FormState = {
  operationType: 'venda',
  propertyId: '',
  buyerId: '',
  sellerId: '',
  brokerId: '',
  partnerCompanyId: '',
  propertyValue: '',
  commissionPercent: '',
  commissionStatus: 'estimada',
  expenses: '',
  amountReceived: '',
  monthlyRent: '',
  adminPercent: '',
  closedAt: '',
  expectedPaymentAt: '',
  notes: '',
  participants: [],
};

function formFromOperation(op: SalesOperation): FormState {
  return {
    operationType: op.operation_type,
    propertyId: op.property_id ?? '',
    buyerId: op.buyer_id ?? '',
    sellerId: op.seller_id ?? '',
    brokerId: op.broker_id ?? '',
    partnerCompanyId: op.partner_company_id ?? '',
    propertyValue: numberToInput(op.property_value),
    commissionPercent: numberToInput(op.commission_percent),
    commissionStatus: op.commission_status,
    expenses: numberToInput(op.expenses),
    amountReceived: numberToInput(op.amount_received),
    monthlyRent: numberToInput(op.monthly_rent),
    adminPercent: numberToInput(op.admin_percent),
    closedAt: op.closed_at ?? '',
    expectedPaymentAt: op.expected_payment_at ?? '',
    notes: op.notes ?? '',
    participants: op.participants.map((p) => ({
      name: p.name,
      percent: numberToInput(p.percent),
    })),
  };
}

export function OperacoesPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const operations = useOperations(companyId);
  const contacts = useContactOptions(companyId);
  const properties = usePropertyOptions(companyId);
  const brokers = useBrokerOptions(companyId);
  const partners = usePartners(companyId);
  const mutations = useOperationMutations(companyId);

  const [year, setYear] = useState(new Date().getFullYear());
  const [typeFilter, setTypeFilter] = useState<OperationType | ''>('');
  const [statusFilter, setStatusFilter] = useState<CommissionStatus | ''>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SalesOperation | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const contactName = useMemo(
    () => new Map((contacts.data ?? []).map((c) => [c.id, c.full_name])),
    [contacts.data],
  );
  const propertyLabel = useMemo(
    () =>
      new Map(
        (properties.data ?? []).map((p) => [p.id, `${p.commercial_code ?? p.code} — ${p.title}`]),
      ),
    [properties.data],
  );
  const brokerName = useMemo(
    () => new Map((brokers.data ?? []).map((b) => [b.id, b.full_name])),
    [brokers.data],
  );
  const partnerName = useMemo(
    () => new Map((partners.data ?? []).map((p) => [p.id, p.name])),
    [partners.data],
  );

  const all = operations.data ?? [];
  const filtered = all.filter(
    (op) =>
      (!typeFilter || op.operation_type === typeFilter) &&
      (!statusFilter || op.commission_status === statusFilter),
  );
  const monthly = useMemo(() => aggregateMonthly(all, year), [all, year]);
  const totals = useMemo(() => {
    const active = all.filter((op) => op.commission_status !== 'cancelada');
    return {
      generated: round2(active.reduce((s, op) => s + (op.commission_total ?? 0), 0)),
      received: round2(active.reduce((s, op) => s + op.amount_received, 0)),
      balance: round2(
        active.reduce((s, op) => s + ((op.commission_net ?? 0) - op.amount_received), 0),
      ),
    };
  }, [all]);

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) return <NoCompanyAlert />;

  const preview = computeCommission({
    operationType: form.operationType,
    propertyValue: parseNumberInput(form.propertyValue),
    commissionPercent: parseNumberInput(form.commissionPercent),
    monthlyRent: parseNumberInput(form.monthlyRent),
    adminPercent: parseNumberInput(form.adminPercent),
    expenses: parseNumberInput(form.expenses) ?? 0,
    amountReceived: parseNumberInput(form.amountReceived) ?? 0,
  });
  const participantsPreview = computeParticipants(
    form.participants
      .filter((p) => p.name.trim() || p.percent.trim())
      .map((p) => ({ name: p.name, percent: parseNumberInput(p.percent) ?? 0 })),
    preview.commissionNet,
  );

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (op: SalesOperation) => {
    setEditing(op);
    setForm(formFromOperation(op));
    setFormError(null);
    setModalOpen(true);
  };

  const submit = async () => {
    setFormError(null);
    if (!participantsPreview.valid) {
      setFormError(participantsPreview.errors.join(' '));
      return;
    }
    const input: OperationInput = {
      operationType: form.operationType,
      propertyId: form.propertyId || null,
      buyerId: form.buyerId || null,
      sellerId: form.sellerId || null,
      brokerId: form.brokerId || null,
      partnerCompanyId: form.partnerCompanyId || null,
      propertyValue: parseNumberInput(form.propertyValue),
      commissionPercent: parseNumberInput(form.commissionPercent),
      commissionStatus: form.commissionStatus,
      participants: participantsPreview.participants.map((p) => ({
        name: p.name,
        percent: p.percent,
      })),
      expenses: parseNumberInput(form.expenses) ?? 0,
      amountReceived: parseNumberInput(form.amountReceived) ?? 0,
      monthlyRent: parseNumberInput(form.monthlyRent),
      adminPercent: parseNumberInput(form.adminPercent),
      closedAt: form.closedAt || null,
      expectedPaymentAt: form.expectedPaymentAt || null,
      notes: form.notes,
    };
    try {
      if (editing) await mutations.update.mutateAsync({ id: editing.id, input });
      else await mutations.create.mutateAsync(input);
      setModalOpen(false);
    } catch (error) {
      setFormError(errorMessage(error));
    }
  };

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <PageShell
      title="Operações e comissões"
      subtitle="Vendas, locações e regularizações fechadas, com comissão total, líquida, participações e saldo a receber. Os percentuais são os que você informar em cada operação — o sistema não presume nenhum."
      actions={<Button onClick={openCreate}>Nova operação</Button>}
    >
      {operations.isError && (
        <Alert variant="error">{errorMessage(operations.error)}</Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500">Comissões geradas</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{formatBRL(totals.generated)}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500">Comissões recebidas</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">{formatBRL(totals.received)}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500">Saldo a receber (líquida − recebido)</p>
            <p className="mt-1 text-2xl font-bold text-amber-700">{formatBRL(totals.balance)}</p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title={`Movimento de ${year}`}
          subtitle="Pela data de fechamento de cada operação (canceladas fora)."
          actions={
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setYear((y) => y - 1)}>
                ← {year - 1}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setYear((y) => y + 1)}>
                {year + 1} →
              </Button>
            </div>
          }
        />
        <CardBody className="grid gap-8 lg:grid-cols-2">
          <div>
            <h3 className="mb-3 text-sm font-semibold text-slate-800">Vendas por mês (valor dos imóveis)</h3>
            <MonthlyBarChart
              data={monthly}
              primary={(m) => m.salesValue}
              primaryLabel="Valor vendido"
            />
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold text-slate-800">Comissões geradas vs. recebidas</h3>
            <MonthlyBarChart
              data={monthly}
              primary={(m) => m.commissionGenerated}
              secondary={(m) => m.commissionReceived}
              primaryLabel="Geradas"
              secondaryLabel="Recebidas"
            />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Operações" subtitle={`${filtered.length} operação(ões)`} />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <Field label="Tipo">
              <Select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as OperationType | '')}
              >
                <option value="">Todos</option>
                {(Object.keys(OPERATION_TYPE_LABELS) as OperationType[]).map((type) => (
                  <option key={type} value={type}>
                    {OPERATION_TYPE_LABELS[type]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status da comissão">
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as CommissionStatus | '')}
              >
                <option value="">Todos</option>
                {(Object.keys(COMMISSION_STATUS_LABELS) as CommissionStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {COMMISSION_STATUS_LABELS[status]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {operations.isLoading ? (
            <p className="text-sm text-slate-500">Carregando operações…</p>
          ) : (
            <Table
              headers={['Fechamento', 'Tipo', 'Imóvel / partes', 'Valor', 'Comissão', 'Saldo', 'Status', '']}
              emptyMessage={filtered.length === 0 ? 'Nenhuma operação registrada.' : undefined}
            >
              {filtered.map((op) => {
                const balance =
                  op.commission_net == null ? null : round2(op.commission_net - op.amount_received);
                return (
                  <TableRow key={op.id}>
                    <TableCell>{formatDate(op.closed_at)}</TableCell>
                    <TableCell>{OPERATION_TYPE_LABELS[op.operation_type]}</TableCell>
                    <TableCell>
                      <span className="block font-medium">
                        {op.property_id ? (propertyLabel.get(op.property_id) ?? 'Imóvel') : '—'}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {[
                          op.seller_id ? `Vendedor: ${contactName.get(op.seller_id) ?? '—'}` : null,
                          op.buyer_id ? `Comprador: ${contactName.get(op.buyer_id) ?? '—'}` : null,
                          op.broker_id ? `Corretor: ${brokerName.get(op.broker_id) ?? '—'}` : null,
                          op.partner_company_id
                            ? `Associada: ${partnerName.get(op.partner_company_id) ?? '—'}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Sem partes vinculadas'}
                      </span>
                      {op.participants.length > 0 && (
                        <span className="block text-xs text-slate-500">
                          Participações:{' '}
                          {op.participants
                            .map((p) => `${p.name} ${p.percent}% (${formatBRL(p.amount)})`)
                            .join(', ')}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {op.operation_type === 'locacao' && op.monthly_rent != null
                        ? `${formatBRL(op.monthly_rent)}/mês`
                        : op.property_value != null
                          ? formatBRL(op.property_value)
                          : '—'}
                    </TableCell>
                    <TableCell>
                      <span className="block">
                        {op.commission_total != null ? formatBRL(op.commission_total) : '—'}
                        {op.commission_percent != null && (
                          <span className="text-xs text-slate-500"> ({op.commission_percent}%)</span>
                        )}
                        {op.admin_percent != null && (
                          <span className="text-xs text-slate-500"> (adm. {op.admin_percent}%)</span>
                        )}
                      </span>
                      <span className="block text-xs text-slate-500">
                        Líquida: {op.commission_net != null ? formatBRL(op.commission_net) : '—'} ·
                        Recebido: {formatBRL(op.amount_received)}
                      </span>
                    </TableCell>
                    <TableCell>{balance != null ? formatBRL(balance) : '—'}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_VARIANT[op.commission_status]}>
                        {COMMISSION_STATUS_LABELS[op.commission_status]}
                      </Badge>
                      <Select
                        className="mt-1.5 text-xs"
                        aria-label="Alterar status da comissão"
                        value={op.commission_status}
                        onChange={(e) =>
                          mutations.setStatus.mutate({
                            id: op.id,
                            status: e.target.value as CommissionStatus,
                          })
                        }
                      >
                        {(Object.keys(COMMISSION_STATUS_LABELS) as CommissionStatus[]).map(
                          (status) => (
                            <option key={status} value={status}>
                              {COMMISSION_STATUS_LABELS[status]}
                            </option>
                          ),
                        )}
                      </Select>
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(op)}>
                          Editar
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (window.confirm('Excluir esta operação?')) {
                              mutations.remove.mutate(op.id);
                            }
                          }}
                        >
                          Excluir
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </Table>
          )}
        </CardBody>
      </Card>

      <Modal
        open={modalOpen}
        title={editing ? 'Editar operação' : 'Nova operação'}
        onClose={() => setModalOpen(false)}
      >
        <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
          {formError && <Alert variant="error">{formError}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo de operação">
              <Select
                value={form.operationType}
                onChange={(e) => set('operationType', e.target.value as OperationType)}
              >
                {(Object.keys(OPERATION_TYPE_LABELS) as OperationType[]).map((type) => (
                  <option key={type} value={type}>
                    {OPERATION_TYPE_LABELS[type]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status da comissão">
              <Select
                value={form.commissionStatus}
                onChange={(e) => set('commissionStatus', e.target.value as CommissionStatus)}
              >
                {(Object.keys(COMMISSION_STATUS_LABELS) as CommissionStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {COMMISSION_STATUS_LABELS[status]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Imóvel">
              <Select value={form.propertyId} onChange={(e) => set('propertyId', e.target.value)}>
                <option value="">— Sem imóvel —</option>
                {(properties.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.commercial_code ?? p.code} — {p.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Empresa associada">
              <Select
                value={form.partnerCompanyId}
                onChange={(e) => set('partnerCompanyId', e.target.value)}
              >
                <option value="">— Nenhuma —</option>
                {(partners.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={form.operationType === 'locacao' ? 'Locatário' : 'Comprador'}>
              <Select value={form.buyerId} onChange={(e) => set('buyerId', e.target.value)}>
                <option value="">— Não informado —</option>
                {(contacts.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={form.operationType === 'locacao' ? 'Locador' : 'Vendedor'}>
              <Select value={form.sellerId} onChange={(e) => set('sellerId', e.target.value)}>
                <option value="">— Não informado —</option>
                {(contacts.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Corretor">
              <Select value={form.brokerId} onChange={(e) => set('brokerId', e.target.value)}>
                <option value="">— Não informado —</option>
                {(brokers.data ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.full_name} (CRECI {b.creci})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Data de fechamento">
              <Input
                type="date"
                value={form.closedAt}
                onChange={(e) => set('closedAt', e.target.value)}
              />
            </Field>
            <Field label="Valor do imóvel (R$)" hint="Base da comissão na venda.">
              <Input
                inputMode="decimal"
                placeholder="Ex.: 500000"
                value={form.propertyValue}
                onChange={(e) => set('propertyValue', e.target.value)}
              />
            </Field>
            <Field label="Comissão (%)" hint="Percentual combinado — informe o seu.">
              <Input
                inputMode="decimal"
                placeholder="Ex.: 6"
                value={form.commissionPercent}
                onChange={(e) => set('commissionPercent', e.target.value)}
              />
            </Field>
            {form.operationType === 'locacao' && (
              <>
                <Field label="Aluguel mensal (R$)">
                  <Input
                    inputMode="decimal"
                    value={form.monthlyRent}
                    onChange={(e) => set('monthlyRent', e.target.value)}
                  />
                </Field>
                <Field label="Administração (%)" hint="Sobre o aluguel mensal.">
                  <Input
                    inputMode="decimal"
                    value={form.adminPercent}
                    onChange={(e) => set('adminPercent', e.target.value)}
                  />
                </Field>
              </>
            )}
            <Field label="Despesas (R$)">
              <Input
                inputMode="decimal"
                value={form.expenses}
                onChange={(e) => set('expenses', e.target.value)}
              />
            </Field>
            <Field label="Valor já recebido (R$)">
              <Input
                inputMode="decimal"
                value={form.amountReceived}
                onChange={(e) => set('amountReceived', e.target.value)}
              />
            </Field>
            <Field label="Previsão de pagamento">
              <Input
                type="date"
                value={form.expectedPaymentAt}
                onChange={(e) => set('expectedPaymentAt', e.target.value)}
              />
            </Field>
          </div>

          <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm">
            <p>
              Comissão total:{' '}
              <strong>
                {preview.commissionTotal != null ? formatBRL(preview.commissionTotal) : '— informe valor e percentual'}
              </strong>
            </p>
            <p>
              Comissão líquida (total − despesas):{' '}
              <strong>{preview.commissionNet != null ? formatBRL(preview.commissionNet) : '—'}</strong>
            </p>
            <p>
              Saldo a receber (líquida − recebido):{' '}
              <strong>{preview.balance != null ? formatBRL(preview.balance) : '—'}</strong>
            </p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-800">
                Participações na comissão líquida
              </h3>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  set('participants', [...form.participants, { name: '', percent: '' }])
                }
              >
                Adicionar participante
              </Button>
            </div>
            {form.participants.length === 0 && (
              <p className="text-sm text-slate-500">
                Sem participações registradas. Adicione quem divide a comissão e o percentual de
                cada um.
              </p>
            )}
            <div className="space-y-2">
              {form.participants.map((participant, index) => (
                <div key={index} className="flex flex-wrap items-end gap-2">
                  <Field label="Nome">
                    <Input
                      value={participant.name}
                      onChange={(e) => {
                        const next = [...form.participants];
                        next[index] = { ...next[index], name: e.target.value };
                        set('participants', next);
                      }}
                    />
                  </Field>
                  <Field label="%">
                    <Input
                      className="w-24"
                      inputMode="decimal"
                      value={participant.percent}
                      onChange={(e) => {
                        const next = [...form.participants];
                        next[index] = { ...next[index], percent: e.target.value };
                        set('participants', next);
                      }}
                    />
                  </Field>
                  <span className="pb-2 text-sm text-slate-600">
                    {formatBRL(participantsPreview.participants[index]?.amount ?? 0)}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      set(
                        'participants',
                        form.participants.filter((_, i) => i !== index),
                      )
                    }
                  >
                    Remover
                  </Button>
                </div>
              ))}
            </div>
            {form.participants.length > 0 && (
              <p className="mt-2 text-sm text-slate-600">
                Soma: {participantsPreview.totalPercent}% · Restante:{' '}
                {participantsPreview.remainingPercent}%
              </p>
            )}
            {!participantsPreview.valid && (
              <Alert variant="warning" className="mt-2">
                {participantsPreview.errors.join(' ')}
              </Alert>
            )}
          </div>

          <Field label="Observações">
            <Textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} />
          </Field>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void submit()}
              loading={mutations.create.isPending || mutations.update.isPending}
            >
              {editing ? 'Salvar alterações' : 'Criar operação'}
            </Button>
          </div>
        </div>
      </Modal>
    </PageShell>
  );
}
