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
import { errorMessage, formatBRL, formatDate, formatDateTime } from '@/lib/utils';
import {
  useContactOptions,
  usePropertyOptions,
  useRegularizationCases,
  useRegularizationMutations,
} from '../hooks';
import { deadlineAlert, round2 } from '../services/calc';
import type { RegularizationInput } from '../services/operacoes';
import {
  REGULARIZATION_STAGES,
  REGULARIZATION_STAGE_LABELS,
  type RegularizationCase,
  type RegularizationStage,
} from '../types';
import {
  NoCompanyAlert,
  PageShell,
  numberToInput,
  parseNumberInput,
} from '../components/shared';

interface FormState {
  contactId: string;
  propertyId: string;
  procedureType: string;
  matricula: string;
  registryOffice: string;
  escritura: string;
  iptu: string;
  documentsAvailable: string;
  pendencies: string;
  agencies: string;
  professionals: string;
  costs: string;
  fees: string;
  amountPaid: string;
  deadline: string;
  stage: RegularizationStage;
  nextActions: string;
}

const EMPTY_FORM: FormState = {
  contactId: '',
  propertyId: '',
  procedureType: '',
  matricula: '',
  registryOffice: '',
  escritura: '',
  iptu: '',
  documentsAvailable: '',
  pendencies: '',
  agencies: '',
  professionals: '',
  costs: '',
  fees: '',
  amountPaid: '',
  deadline: '',
  stage: 'recepcao',
  nextActions: '',
};

function linesToList(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function formFromCase(item: RegularizationCase): FormState {
  return {
    contactId: item.contact_id ?? '',
    propertyId: item.property_id ?? '',
    procedureType: item.procedure_type,
    matricula: item.matricula ?? '',
    registryOffice: item.registry_office ?? '',
    escritura: item.escritura ?? '',
    iptu: item.iptu ?? '',
    documentsAvailable: item.documents_available.join('\n'),
    pendencies: item.pendencies.join('\n'),
    agencies: item.agencies ?? '',
    professionals: item.professionals ?? '',
    costs: numberToInput(item.costs),
    fees: numberToInput(item.fees),
    amountPaid: numberToInput(item.amount_paid),
    deadline: item.deadline ?? '',
    stage: item.stage,
    nextActions: item.next_actions ?? '',
  };
}

function DeadlineBadge({ deadline, stage }: { deadline: string | null; stage: RegularizationStage }) {
  if (stage === 'conclusao') return <Badge variant="success">Concluído</Badge>;
  const { level, days } = deadlineAlert(deadline);
  if (level === 'sem_prazo') return <Badge>Sem prazo</Badge>;
  if (level === 'vencido')
    return <Badge variant="danger">Vencido há {Math.abs(days ?? 0)} dia(s)</Badge>;
  if (level === 'critico') return <Badge variant="danger">Vence em {days} dia(s)</Badge>;
  if (level === 'atencao') return <Badge variant="warning">Vence em {days} dia(s)</Badge>;
  return <Badge variant="info">Vence em {days} dia(s)</Badge>;
}

export function RegularizacaoPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const cases = useRegularizationCases(companyId);
  const contacts = useContactOptions(companyId);
  const properties = usePropertyOptions(companyId);
  const mutations = useRegularizationMutations(companyId);

  const [stageFilter, setStageFilter] = useState<RegularizationStage | ''>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RegularizationCase | null>(null);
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

  const all = cases.data ?? [];
  const filtered = all.filter((item) => !stageFilter || item.stage === stageFilter);
  const overdue = all.filter(
    (item) => item.stage !== 'conclusao' && deadlineAlert(item.deadline).level === 'vencido',
  );
  const critical = all.filter(
    (item) => item.stage !== 'conclusao' && deadlineAlert(item.deadline).level === 'critico',
  );

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) return <NoCompanyAlert />;

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (item: RegularizationCase) => {
    setEditing(item);
    setForm(formFromCase(item));
    setFormError(null);
    setModalOpen(true);
  };

  const submit = async () => {
    setFormError(null);
    const input: RegularizationInput = {
      contactId: form.contactId || null,
      propertyId: form.propertyId || null,
      procedureType: form.procedureType.trim() || 'geral',
      matricula: form.matricula,
      registryOffice: form.registryOffice,
      escritura: form.escritura,
      iptu: form.iptu,
      documentsAvailable: linesToList(form.documentsAvailable),
      pendencies: linesToList(form.pendencies),
      agencies: form.agencies,
      professionals: form.professionals,
      costs: parseNumberInput(form.costs),
      fees: parseNumberInput(form.fees),
      amountPaid: parseNumberInput(form.amountPaid) ?? 0,
      deadline: form.deadline || null,
      stage: form.stage,
      nextActions: form.nextActions,
    };
    try {
      if (editing) await mutations.update.mutateAsync({ input, previous: editing });
      else await mutations.create.mutateAsync(input);
      setModalOpen(false);
    } catch (error) {
      setFormError(errorMessage(error));
    }
  };

  return (
    <PageShell
      title="Regularização de imóveis"
      subtitle="Expedientes de regularização documental, da recepção à conclusão, com pendências, órgãos envolvidos, custos e alertas de prazo."
      actions={<Button onClick={openCreate}>Novo expediente</Button>}
    >
      {cases.isError && <Alert variant="error">{errorMessage(cases.error)}</Alert>}
      {overdue.length > 0 && (
        <Alert variant="error">
          {overdue.length} expediente(s) com prazo vencido. Verifique as pendências e os próximos
          passos.
        </Alert>
      )}
      {critical.length > 0 && (
        <Alert variant="warning">
          {critical.length} expediente(s) vencem em até 7 dias.
        </Alert>
      )}

      <Card>
        <CardHeader title="Fluxo por etapas" subtitle="Quantidade de expedientes em cada etapa." />
        <CardBody>
          <div className="flex flex-wrap items-center gap-1.5">
            {REGULARIZATION_STAGES.map((stage, index) => {
              const count = all.filter((item) => item.stage === stage).length;
              return (
                <span key={stage} className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStageFilter(stageFilter === stage ? '' : stage)}
                    className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                      stageFilter === stage
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {REGULARIZATION_STAGE_LABELS[stage]} · {count}
                  </button>
                  {index < REGULARIZATION_STAGES.length - 1 && (
                    <span className="text-slate-400">→</span>
                  )}
                </span>
              );
            })}
            {stageFilter && (
              <Button variant="ghost" size="sm" onClick={() => setStageFilter('')}>
                Limpar filtro
              </Button>
            )}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Expedientes" subtitle={`${filtered.length} expediente(s)`} />
        <CardBody>
          {cases.isLoading ? (
            <p className="text-sm text-slate-500">Carregando expedientes…</p>
          ) : (
            <Table
              headers={['Cliente / imóvel', 'Procedimento', 'Etapa', 'Pendências', 'Valores', 'Prazo', '']}
              emptyMessage={
                filtered.length === 0 ? 'Nenhum expediente nesta etapa.' : undefined
              }
            >
              {filtered.map((item) => {
                const total = round2((item.costs ?? 0) + (item.fees ?? 0));
                const balance = round2(total - item.amount_paid);
                return (
                  <TableRow key={item.id}>
                    <TableCell>
                      <span className="block font-medium">
                        {item.contact_id
                          ? (contactName.get(item.contact_id) ?? 'Cliente')
                          : 'Sem cliente'}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {item.property_id
                          ? (propertyLabel.get(item.property_id) ?? 'Imóvel')
                          : 'Sem imóvel vinculado'}
                        {item.matricula ? ` · Matrícula ${item.matricula}` : ''}
                        {item.registry_office ? ` · ${item.registry_office}` : ''}
                        {item.iptu ? ` · IPTU ${item.iptu}` : ''}
                      </span>
                      {item.next_actions && (
                        <span className="block text-xs text-slate-600">
                          Próximo passo: {item.next_actions}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="block">{item.procedure_type}</span>
                      <span className="block text-xs text-slate-500">
                        {[item.agencies, item.professionals].filter(Boolean).join(' · ')}
                      </span>
                      {item.documents_available.length > 0 && (
                        <span className="block text-xs text-slate-500">
                          Documentos: {item.documents_available.join(', ')}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Select
                        aria-label="Alterar etapa do expediente"
                        value={item.stage}
                        onChange={(e) =>
                          mutations.setStage.mutate({
                            current: item,
                            stage: e.target.value as RegularizationStage,
                          })
                        }
                      >
                        {REGULARIZATION_STAGES.map((stage) => (
                          <option key={stage} value={stage}>
                            {REGULARIZATION_STAGE_LABELS[stage]}
                          </option>
                        ))}
                      </Select>
                      {item.history.length > 0 && (
                        <span className="mt-1 block text-xs text-slate-500">
                          Última mudança:{' '}
                          {formatDateTime(item.history[item.history.length - 1].at)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {item.pendencies.length === 0 ? (
                        <span className="text-slate-500">Nenhuma</span>
                      ) : (
                        <ul className="list-inside list-disc text-sm text-amber-800">
                          {item.pendencies.map((pendency, index) => (
                            <li key={index}>{pendency}</li>
                          ))}
                        </ul>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="block text-xs text-slate-500">
                        Custos {item.costs != null ? formatBRL(item.costs) : '—'} · Honorários{' '}
                        {item.fees != null ? formatBRL(item.fees) : '—'}
                      </span>
                      <span className="block">
                        Pago {formatBRL(item.amount_paid)} · Saldo {formatBRL(balance)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="block">{formatDate(item.deadline)}</span>
                      <DeadlineBadge deadline={item.deadline} stage={item.stage} />
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(item)}>
                          Editar
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (window.confirm('Excluir este expediente?')) {
                              mutations.remove.mutate(item.id);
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
        title={editing ? 'Editar expediente' : 'Novo expediente de regularização'}
        onClose={() => setModalOpen(false)}
      >
        <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
          {formError && <Alert variant="error">{formError}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Cliente">
              <Select value={form.contactId} onChange={(e) => set('contactId', e.target.value)}>
                <option value="">— Não informado —</option>
                {(contacts.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Imóvel">
              <Select value={form.propertyId} onChange={(e) => set('propertyId', e.target.value)}>
                <option value="">— Não informado —</option>
                {(properties.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.commercial_code ?? p.code} — {p.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tipo de procedimento" hint="Ex.: averbação, usucapião, inventário, REURB…">
              <Input
                value={form.procedureType}
                onChange={(e) => set('procedureType', e.target.value)}
              />
            </Field>
            <Field label="Etapa">
              <Select
                value={form.stage}
                onChange={(e) => set('stage', e.target.value as RegularizationStage)}
              >
                {REGULARIZATION_STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {REGULARIZATION_STAGE_LABELS[stage]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Matrícula">
              <Input value={form.matricula} onChange={(e) => set('matricula', e.target.value)} />
            </Field>
            <Field label="Cartório de registro">
              <Input
                value={form.registryOffice}
                onChange={(e) => set('registryOffice', e.target.value)}
              />
            </Field>
            <Field label="Escritura">
              <Input value={form.escritura} onChange={(e) => set('escritura', e.target.value)} />
            </Field>
            <Field label="IPTU (inscrição)">
              <Input value={form.iptu} onChange={(e) => set('iptu', e.target.value)} />
            </Field>
            <Field label="Órgãos envolvidos" hint="Ex.: cartório, prefeitura, INCRA…">
              <Input value={form.agencies} onChange={(e) => set('agencies', e.target.value)} />
            </Field>
            <Field label="Profissionais" hint="Ex.: advogado, engenheiro, topógrafo…">
              <Input
                value={form.professionals}
                onChange={(e) => set('professionals', e.target.value)}
              />
            </Field>
            <Field label="Custos estimados (R$)">
              <Input
                inputMode="decimal"
                value={form.costs}
                onChange={(e) => set('costs', e.target.value)}
              />
            </Field>
            <Field label="Honorários (R$)">
              <Input
                inputMode="decimal"
                value={form.fees}
                onChange={(e) => set('fees', e.target.value)}
              />
            </Field>
            <Field label="Valor já pago pelo cliente (R$)">
              <Input
                inputMode="decimal"
                value={form.amountPaid}
                onChange={(e) => set('amountPaid', e.target.value)}
              />
            </Field>
            <Field label="Prazo">
              <Input
                type="date"
                value={form.deadline}
                onChange={(e) => set('deadline', e.target.value)}
              />
            </Field>
          </div>
          <Field label="Documentos disponíveis" hint="Um por linha.">
            <Textarea
              value={form.documentsAvailable}
              onChange={(e) => set('documentsAvailable', e.target.value)}
              placeholder={'Escritura antiga\nIPTU 2026\nRG e CPF do proprietário'}
            />
          </Field>
          <Field label="Pendências" hint="Uma por linha.">
            <Textarea
              value={form.pendencies}
              onChange={(e) => set('pendencies', e.target.value)}
              placeholder={'Certidão negativa de débitos\nAssinatura do cônjuge'}
            />
          </Field>
          <Field label="Próximas ações">
            <Textarea
              value={form.nextActions}
              onChange={(e) => set('nextActions', e.target.value)}
            />
          </Field>
          {editing && editing.history.length > 0 && (
            <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm">
              <h3 className="mb-1 font-semibold text-slate-800">Histórico de etapas</h3>
              <ul className="space-y-0.5 text-slate-600">
                {editing.history.map((entry, index) => (
                  <li key={index}>
                    {formatDateTime(entry.at)} —{' '}
                    {entry.from_stage
                      ? `${REGULARIZATION_STAGE_LABELS[entry.from_stage as RegularizationStage] ?? entry.from_stage} → `
                      : ''}
                    {REGULARIZATION_STAGE_LABELS[entry.to_stage as RegularizationStage] ??
                      entry.to_stage}
                    {entry.note ? ` (${entry.note})` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void submit()}
              loading={mutations.create.isPending || mutations.update.isPending}
            >
              {editing ? 'Salvar alterações' : 'Criar expediente'}
            </Button>
          </div>
        </div>
      </Modal>
    </PageShell>
  );
}
