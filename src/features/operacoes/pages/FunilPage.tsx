import { useEffect, useMemo, useState } from 'react';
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
} from '@/components/ui';
import { errorMessage, formatDateTime } from '@/lib/utils';
import {
  useBrokerOptions,
  useContactOptions,
  useFunnelContacts,
  useFunnelMutations,
  useRodizioAssignments,
  useRodizioConfig,
  useUnassignedContacts,
} from '../hooks';
import {
  FUNNEL_OPERATIONS,
  FUNNEL_OPERATION_LABELS,
  FUNNEL_STAGES,
  FUNNEL_STAGE_LABELS,
  type FunnelContact,
  type FunnelOperation,
  type FunnelStage,
} from '../types';
import { NoCompanyAlert, PageShell } from '../components/shared';

export function FunilPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const [operation, setOperation] = useState<FunnelOperation>('venda');
  const funnel = useFunnelContacts(companyId, operation);
  const unassigned = useUnassignedContacts(companyId);
  const brokers = useBrokerOptions(companyId);
  const contacts = useContactOptions(companyId);
  const rodizioConfig = useRodizioConfig(companyId);
  const assignments = useRodizioAssignments(companyId);
  const mutations = useFunnelMutations(companyId);

  const [moveTarget, setMoveTarget] = useState<{
    contact: FunnelContact;
    toStage: FunnelStage;
  } | null>(null);
  const [moveReason, setMoveReason] = useState('');
  const [contactToAdd, setContactToAdd] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Configuração do rodízio (estado local, sincronizado com o banco).
  const [rodizioBrokers, setRodizioBrokers] = useState<string[]>([]);
  const [rodizioActive, setRodizioActive] = useState(false);
  const [alertHours, setAlertHours] = useState('');
  useEffect(() => {
    if (rodizioConfig.data) {
      setRodizioBrokers(rodizioConfig.data.broker_ids);
      setRodizioActive(rodizioConfig.data.is_active);
      setAlertHours(
        rodizioConfig.data.alert_hours == null ? '' : String(rodizioConfig.data.alert_hours),
      );
    }
  }, [rodizioConfig.data]);

  const brokerName = useMemo(
    () => new Map((brokers.data ?? []).map((b) => [b.id, b.full_name])),
    [brokers.data],
  );
  const contactName = useMemo(
    () => new Map((contacts.data ?? []).map((c) => [c.id, c.full_name])),
    [contacts.data],
  );

  const funnelContacts = funnel.data ?? [];
  const byStage = useMemo(() => {
    const map = new Map<string, FunnelContact[]>();
    for (const stage of FUNNEL_STAGES) map.set(stage, []);
    for (const contact of funnelContacts) {
      const stage = contact.funnel_stage ?? 'novo_contato';
      const list = map.get(stage) ?? [];
      list.push(contact);
      map.set(stage, list);
    }
    return map;
  }, [funnelContacts]);

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) return <NoCompanyAlert />;

  const run = async (action: () => Promise<string>) => {
    setMessage(null);
    setActionError(null);
    try {
      setMessage(await action());
    } catch (error) {
      setActionError(errorMessage(error));
    }
  };

  const confirmMove = () =>
    run(async () => {
      if (!moveTarget) return '';
      await mutations.move.mutateAsync({
        contact: moveTarget.contact,
        operation,
        toStage: moveTarget.toStage,
        reason: moveReason.trim(),
      });
      const text = `${moveTarget.contact.full_name} movido para "${FUNNEL_STAGE_LABELS[moveTarget.toStage]}".`;
      setMoveTarget(null);
      setMoveReason('');
      return text;
    });

  const distribute = () =>
    run(async () => {
      const result = await mutations.distribute.mutateAsync(operation);
      if (!result) return 'Não há contato sem responsável aguardando distribuição.';
      return `${result.contact.full_name} foi distribuído para ${brokerName.get(result.brokerId) ?? 'o próximo corretor do rodízio'}.`;
    });

  const saveRodizio = () =>
    run(async () => {
      await mutations.saveRodizio.mutateAsync({
        brokerIds: rodizioBrokers,
        isActive: rodizioActive,
        alertHours: alertHours.trim() ? Number(alertHours) : null,
      });
      return 'Configuração do rodízio salva.';
    });

  const addToFunnel = () =>
    run(async () => {
      if (!contactToAdd) return '';
      await mutations.add.mutateAsync({
        contactId: contactToAdd,
        operation,
        stage: 'novo_contato',
      });
      const name = contactName.get(contactToAdd) ?? 'Contato';
      setContactToAdd('');
      return `${name} entrou no funil de ${FUNNEL_OPERATION_LABELS[operation].toLowerCase()} como novo contato.`;
    });

  const toggleRodizioBroker = (brokerId: string) =>
    setRodizioBrokers((prev) =>
      prev.includes(brokerId) ? prev.filter((id) => id !== brokerId) : [...prev, brokerId],
    );

  return (
    <PageShell
      title="Funil de atendimento e rodízio"
      subtitle="Acompanhe cada contato por etapa, separando venda, locação, regularização e financiamento. Toda mudança de etapa fica registrada com o motivo. O rodízio distribui os contatos sem responsável entre os corretores, um de cada vez."
    >
      {message && <Alert variant="success">{message}</Alert>}
      {actionError && <Alert variant="error">{actionError}</Alert>}
      {funnel.isError && <Alert variant="error">{errorMessage(funnel.error)}</Alert>}

      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Tipo de operação">
        {FUNNEL_OPERATIONS.map((op) => (
          <button
            key={op}
            type="button"
            role="tab"
            aria-selected={operation === op}
            onClick={() => setOperation(op)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
              operation === op
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {FUNNEL_OPERATION_LABELS[op]}
          </button>
        ))}
      </div>

      <Card>
        <CardHeader
          title={`Funil de ${FUNNEL_OPERATION_LABELS[operation].toLowerCase()}`}
          subtitle={`${funnelContacts.length} contato(s) neste funil`}
          actions={
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Adicionar contato ao funil">
                <Select value={contactToAdd} onChange={(e) => setContactToAdd(e.target.value)}>
                  <option value="">— Selecione um contato —</option>
                  {(contacts.data ?? []).map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.full_name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button
                size="sm"
                disabled={!contactToAdd}
                loading={mutations.add.isPending}
                onClick={() => void addToFunnel()}
              >
                Adicionar
              </Button>
            </div>
          }
        />
        <CardBody>
          {funnel.isLoading ? (
            <p className="text-sm text-slate-500">Carregando funil…</p>
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-2">
              {FUNNEL_STAGES.map((stage) => {
                const stageContacts = byStage.get(stage) ?? [];
                return (
                  <div
                    key={stage}
                    className="w-60 shrink-0 rounded-xl border border-slate-200 bg-slate-50"
                  >
                    <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
                      <h3 className="text-sm font-semibold text-slate-800">
                        {FUNNEL_STAGE_LABELS[stage]}
                      </h3>
                      <Badge variant={stage === 'fechado' ? 'success' : stage === 'perdido' ? 'danger' : 'default'}>
                        {stageContacts.length}
                      </Badge>
                    </div>
                    <div className="space-y-2 p-2">
                      {stageContacts.length === 0 && (
                        <p className="px-1 py-2 text-xs text-slate-400">Nenhum contato</p>
                      )}
                      {stageContacts.map((contact) => (
                        <div
                          key={contact.id}
                          className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm"
                        >
                          <p className="text-sm font-medium text-slate-900">{contact.full_name}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {[contact.whatsapp, contact.phone, contact.email]
                              .filter(Boolean)
                              .join(' · ') || 'Sem telefone/e-mail'}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Responsável:{' '}
                            {contact.responsible_broker_id
                              ? (brokerName.get(contact.responsible_broker_id) ?? 'Corretor')
                              : 'sem responsável'}
                          </p>
                          <Select
                            className="mt-2 text-xs"
                            aria-label={`Mover ${contact.full_name} de etapa`}
                            value={stage}
                            onChange={(e) => {
                              const toStage = e.target.value as FunnelStage;
                              if (toStage !== stage) {
                                setMoveReason('');
                                setMoveTarget({ contact, toStage });
                              }
                            }}
                          >
                            {FUNNEL_STAGES.map((option) => (
                              <option key={option} value={option}>
                                {option === stage
                                  ? FUNNEL_STAGE_LABELS[option]
                                  : `Mover para ${FUNNEL_STAGE_LABELS[option]}`}
                              </option>
                            ))}
                          </Select>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Rodízio de corretores"
            subtitle="Ordem de distribuição dos contatos novos sem responsável."
          />
          <CardBody className="space-y-4">
            {(brokers.data ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">
                Nenhum corretor cadastrado. Cadastre corretores no módulo de corretores para usar o
                rodízio.
              </p>
            ) : (
              <div className="space-y-2">
                {(brokers.data ?? []).map((broker) => {
                  const position = rodizioBrokers.indexOf(broker.id);
                  return (
                    <label
                      key={broker.id}
                      className="flex items-center gap-2 text-sm text-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={position >= 0}
                        onChange={() => toggleRodizioBroker(broker.id)}
                      />
                      <span>
                        {broker.full_name} (CRECI {broker.creci})
                        {position >= 0 && (
                          <span className="text-slate-500"> — {position + 1}º na fila</span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            <div className="flex flex-wrap items-end gap-4">
              <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={rodizioActive}
                  onChange={(e) => setRodizioActive(e.target.checked)}
                />
                Rodízio ativo
              </label>
              <Field label="Alertar após (horas)" hint="Sem primeiro contato do responsável.">
                <Input
                  className="w-32"
                  inputMode="numeric"
                  value={alertHours}
                  onChange={(e) => setAlertHours(e.target.value)}
                />
              </Field>
              <Button
                variant="secondary"
                onClick={() => void saveRodizio()}
                loading={mutations.saveRodizio.isPending}
              >
                Salvar configuração
              </Button>
            </div>
            <div className="rounded-lg bg-slate-50 px-4 py-3">
              <p className="text-sm text-slate-700">
                Contatos sem responsável aguardando:{' '}
                <strong>{(unassigned.data ?? []).length}</strong>
                {(unassigned.data ?? [])[0] && (
                  <>
                    {' '}
                    · Próximo da fila: <strong>{(unassigned.data ?? [])[0].full_name}</strong>
                  </>
                )}
              </p>
              <Button
                className="mt-2"
                onClick={() => void distribute()}
                loading={mutations.distribute.isPending}
                disabled={(unassigned.data ?? []).length === 0}
              >
                Distribuir próximo contato
              </Button>
              {!rodizioConfig.data?.is_active && (
                <p className="mt-2 text-xs text-amber-700">
                  O rodízio está inativo: selecione os corretores, marque "Rodízio ativo" e salve
                  antes de distribuir.
                </p>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Últimas distribuições" subtitle="Histórico do rodízio." />
          <CardBody>
            {(assignments.data ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">Nenhuma distribuição registrada ainda.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {(assignments.data ?? []).map((assignment) => (
                  <li
                    key={assignment.id}
                    className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-2 last:border-0"
                  >
                    <span>
                      <strong>{contactName.get(assignment.contact_id) ?? 'Contato'}</strong>
                      {' → '}
                      {assignment.broker_id
                        ? (brokerName.get(assignment.broker_id) ?? 'Corretor')
                        : '—'}
                      {assignment.reason && (
                        <span className="block text-xs text-slate-500">{assignment.reason}</span>
                      )}
                    </span>
                    <span className="text-xs text-slate-500">
                      {formatDateTime(assignment.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <Modal
        open={moveTarget !== null}
        title="Mover contato de etapa"
        onClose={() => setMoveTarget(null)}
      >
        {moveTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              Mover <strong>{moveTarget.contact.full_name}</strong> para{' '}
              <strong>{FUNNEL_STAGE_LABELS[moveTarget.toStage]}</strong> no funil de{' '}
              {FUNNEL_OPERATION_LABELS[operation].toLowerCase()}. A mudança fica registrada no
              histórico do contato.
            </p>
            <Field
              label={
                moveTarget.toStage === 'perdido'
                  ? 'Motivo da perda'
                  : 'Motivo da mudança (opcional)'
              }
            >
              <Input
                value={moveReason}
                onChange={(e) => setMoveReason(e.target.value)}
                placeholder={
                  moveTarget.toStage === 'perdido'
                    ? 'Ex.: comprou com outra imobiliária, preço, sem retorno…'
                    : 'Ex.: visita realizada, proposta enviada…'
                }
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setMoveTarget(null)}>
                Cancelar
              </Button>
              <Button onClick={() => void confirmMove()} loading={mutations.move.isPending}>
                Confirmar mudança
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </PageShell>
  );
}
