import { useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  Field,
  Input,
} from '@/components/ui';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { cn } from '@/lib/utils';
import {
  REQUIREMENT_LABELS,
  buildChecklistRunSteps,
  documentChecklists,
  searchChecklists,
  type ChecklistRequirement,
  type DocumentChecklist,
} from '../content';
import { useProcedureRuns } from '../hooks';
import { LegislacaoHeader, PersistenceNotice } from '../components/shared';

interface ItemState {
  id: string;
  label: string;
  requirement: ChecklistRequirement;
  hint?: string;
  included: boolean;
  done: boolean;
  custom?: boolean;
}

function initialItems(checklist: DocumentChecklist): ItemState[] {
  return checklist.itens.map((item) => ({ ...item, included: true, done: false }));
}

export function ChecklistsPage() {
  const { companyId } = useCurrentCompany();
  const { user } = useCurrentUser();
  const runs = useProcedureRuns(companyId, user?.id ?? null);

  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(documentChecklists[0]?.id ?? '');
  const [itemsByChecklist, setItemsByChecklist] = useState<Record<string, ItemState[]>>({});
  const [customLabel, setCustomLabel] = useState('');
  const [runTitle, setRunTitle] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const visibleChecklists = useMemo(() => searchChecklists(query), [query]);
  const selected =
    documentChecklists.find((checklist) => checklist.id === selectedId) ??
    documentChecklists[0];
  const items = selected
    ? (itemsByChecklist[selected.id] ?? initialItems(selected))
    : [];
  const includedItems = items.filter((item) => item.included);
  const doneItems = includedItems.filter((item) => item.done);

  const updateItems = (next: ItemState[]) => {
    if (!selected) return;
    setItemsByChecklist((prev) => ({ ...prev, [selected.id]: next }));
  };

  const patchItem = (id: string, patch: Partial<ItemState>) => {
    updateItems(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const addCustomItem = () => {
    const label = customLabel.trim();
    if (!label) return;
    updateItems([
      ...items,
      {
        id: `custom-${Date.now()}`,
        label,
        requirement: 'recomendado',
        included: true,
        done: false,
        custom: true,
      },
    ]);
    setCustomLabel('');
  };

  const copySummary = async () => {
    if (!selected) return;
    const lines = [
      `${selected.titulo} — ${doneItems.length}/${includedItems.length} documentos recebidos`,
      ...includedItems.map(
        (item) =>
          `${item.done ? '[x]' : '[ ]'} ${item.label} (${REQUIREMENT_LABELS[item.requirement]})`,
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setMessage('Resumo copiado. Cole onde precisar (WhatsApp, e-mail, documento).');
    } catch {
      setMessage('Não foi possível copiar automaticamente neste navegador.');
    }
  };

  const saveAsRun = async () => {
    if (!selected || includedItems.length === 0) return;
    setCreating(true);
    setMessage(null);
    const persisted = await runs.createRun(
      `checklist:${selected.id}`,
      runTitle.trim() || selected.titulo,
      buildChecklistRunSteps(
        includedItems.map((item) => ({ label: item.label, done: item.done })),
      ),
    );
    setCreating(false);
    setMessage(
      persisted
        ? 'Checklist salvo como expediente. Acompanhe em Procedimentos → Meus expedientes.'
        : 'Sem salvamento disponível, o expediente não fica guardado. Use “Copiar resumo” para registrar o estado atual.',
    );
  };

  return (
    <div className="space-y-6">
      <LegislacaoHeader subtitle="Checklists documentais por operação. Ajuste os itens ao caso concreto: desative o que não se aplica, adicione itens próprios e marque o que já foi recebido." />
      <PersistenceNotice canPersist={runs.canPersist} />
      {runs.error && <Alert variant="error">{runs.error}</Alert>}
      <Alert variant="info">
        “Exigido na prática” significa que bancos, cartórios e o mercado costumam exigir o
        documento para concluir a operação — não é uma afirmação de obrigação legal em todos
        os casos. “Recomendado” é boa prática para reduzir risco.
      </Alert>

      <Card>
        <CardBody className="space-y-4">
          <Field label="Buscar checklist">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Ex.: rural, condomínio, pessoa jurídica, fiador…"
              aria-label="Buscar checklists"
            />
          </Field>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Tipos de checklist">
            {visibleChecklists.map((checklist) => (
              <Button
                key={checklist.id}
                variant={checklist.id === selected?.id ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setSelectedId(checklist.id)}
                aria-pressed={checklist.id === selected?.id}
              >
                {checklist.titulo}
              </Button>
            ))}
          </div>
          {visibleChecklists.length === 0 && (
            <p className="text-sm text-slate-500">Nenhum checklist encontrado para essa busca.</p>
          )}
        </CardBody>
      </Card>

      {selected && (
        <Card>
          <CardBody className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">{selected.titulo}</h2>
                <p className="mt-1 text-sm text-slate-600">{selected.descricao}</p>
                <p className="text-xs text-slate-500">Operação: {selected.operacao}</p>
              </div>
              <Badge variant={doneItems.length === includedItems.length && includedItems.length > 0 ? 'success' : 'info'}>
                {doneItems.length}/{includedItems.length} recebidos
              </Badge>
            </div>

            <div
              className="h-2 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuenow={doneItems.length}
              aria-valuemax={includedItems.length}
              aria-label="Progresso do checklist"
            >
              <div
                className="h-full bg-emerald-600 transition-all"
                style={{
                  width: includedItems.length
                    ? `${(doneItems.length / includedItems.length) * 100}%`
                    : '0%',
                }}
              />
            </div>

            <ul className="divide-y divide-slate-100">
              {items.map((item) => (
                <li key={item.id} className="space-y-1 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex min-w-52 flex-1 items-start gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={item.done}
                        disabled={!item.included}
                        onChange={(event) => patchItem(item.id, { done: event.target.checked })}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300"
                        aria-label={`Documento recebido: ${item.label}`}
                      />
                      <span
                        className={cn(
                          item.done && item.included && 'text-slate-400 line-through',
                          !item.included && 'text-slate-400',
                        )}
                      >
                        {item.label}
                      </span>
                    </label>
                    <Badge
                      variant={item.requirement === 'exigido-na-pratica' ? 'warning' : 'default'}
                    >
                      {REQUIREMENT_LABELS[item.requirement]}
                    </Badge>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => patchItem(item.id, { included: !item.included })}
                      aria-pressed={item.included}
                    >
                      {item.included ? 'Desativar' : 'Ativar'}
                    </Button>
                    {item.custom && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => updateItems(items.filter((i) => i.id !== item.id))}
                      >
                        Remover
                      </Button>
                    )}
                  </div>
                  {item.hint && <p className="pl-6 text-xs text-slate-500">{item.hint}</p>}
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap gap-2">
              <div className="min-w-52 flex-1">
                <Input
                  value={customLabel}
                  onChange={(event) => setCustomLabel(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addCustomItem();
                    }
                  }}
                  placeholder="Adicionar documento próprio deste caso…"
                  aria-label="Novo item do checklist"
                />
              </div>
              <Button variant="secondary" size="sm" onClick={addCustomItem}>
                Adicionar item
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => updateItems(initialItems(selected))}
              >
                Restaurar padrão
              </Button>
            </div>

            <div className="space-y-2 rounded-lg bg-slate-50 p-3">
              <h3 className="text-sm font-semibold text-slate-900">Salvar e compartilhar</h3>
              <div className="flex flex-wrap gap-2">
                <div className="min-w-52 flex-1">
                  <Input
                    value={runTitle}
                    onChange={(event) => setRunTitle(event.target.value)}
                    placeholder={`Título do expediente (ex.: ${selected.titulo} — cliente Silva)`}
                    aria-label="Título do expediente do checklist"
                  />
                </div>
                <Button
                  size="sm"
                  loading={creating}
                  disabled={includedItems.length === 0}
                  onClick={() => void saveAsRun()}
                >
                  Salvar como expediente
                </Button>
                <Button variant="secondary" size="sm" onClick={() => void copySummary()}>
                  Copiar resumo
                </Button>
              </div>
              {message && (
                <p className="text-sm font-medium text-emerald-700" aria-live="polite">
                  {message}
                </p>
              )}
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
