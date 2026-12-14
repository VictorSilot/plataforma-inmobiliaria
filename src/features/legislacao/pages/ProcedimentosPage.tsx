import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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
} from '@/components/ui';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { formatDate } from '@/lib/utils';
import {
  TOPIC_LABELS,
  buildProcedureRunSteps,
  legalEntriesByIds,
  searchProcedures,
  type LegalTopic,
  type Procedure,
} from '../content';
import { useLegalBookmarks, useProcedureRuns } from '../hooks';
import { RUN_STATUS_LABELS, type ProcedureRun, type ProcedureRunStatus } from '../services/bookmarks';
import { FavoriteButton, LegislacaoHeader, NoteEditor, PersistenceNotice } from '../components/shared';

function ProcedureCard({
  procedure,
  isFavorite,
  note,
  onToggleFavorite,
  onSaveNote,
  onCreateRun,
}: {
  procedure: Procedure;
  isFavorite: boolean;
  note: string;
  onToggleFavorite: () => void;
  onSaveNote: (note: string) => void;
  onCreateRun: (title: string) => Promise<boolean>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [runTitle, setRunTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [createdMessage, setCreatedMessage] = useState<string | null>(null);
  const baseLegal = legalEntriesByIds(procedure.baseLegalIds);

  const create = async () => {
    setCreating(true);
    setCreatedMessage(null);
    const persisted = await onCreateRun(runTitle.trim() || procedure.titulo);
    setCreating(false);
    setCreatedMessage(
      persisted
        ? 'Expediente criado e salvo. Acompanhe em “Meus expedientes” abaixo.'
        : 'Expediente criado só nesta sessão (sem salvamento). Veja em “Meus expedientes” abaixo.',
    );
  };

  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{procedure.titulo}</h2>
            <p className="mt-1 text-sm text-slate-600">{procedure.objetivo}</p>
          </div>
          <Badge variant="info">{TOPIC_LABELS[procedure.tema]}</Badge>
        </div>
        <p className="text-sm text-slate-600">
          <span className="font-medium text-slate-700">Quando usar:</span> {procedure.quandoUsar}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setExpanded((v) => !v)}>
            {expanded ? 'Ocultar passo a passo' : 'Ver passo a passo'}
          </Button>
          <FavoriteButton
            active={isFavorite}
            onToggle={onToggleFavorite}
            itemLabel={procedure.titulo}
          />
        </div>

        {expanded && (
          <div className="space-y-4 border-t border-slate-100 pt-4">
            <section>
              <h3 className="text-sm font-semibold text-slate-900">Documentos</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {procedure.documentos.map((doc) => (
                  <li key={doc}>{doc}</li>
                ))}
              </ul>
            </section>
            <section>
              <h3 className="text-sm font-semibold text-slate-900">Etapas</h3>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-slate-700">
                {procedure.etapas.map((etapa) => (
                  <li key={etapa}>{etapa}</li>
                ))}
              </ol>
            </section>
            <section>
              <h3 className="text-sm font-semibold text-slate-900">Erros a evitar</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {procedure.errosEvitar.map((erro) => (
                  <li key={erro}>{erro}</li>
                ))}
              </ul>
            </section>
            <section>
              <h3 className="text-sm font-semibold text-slate-900">Checklist rápido</h3>
              <ul className="mt-1 space-y-1 text-sm text-slate-700">
                {procedure.checklist.map((item) => (
                  <li key={item}>☐ {item}</li>
                ))}
              </ul>
            </section>
            <section>
              <h3 className="text-sm font-semibold text-slate-900">Base legal</h3>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {baseLegal.map((entry) => (
                  <Link
                    key={entry.id}
                    to={`/legislacao?q=${encodeURIComponent(entry.nome)}`}
                    className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50"
                  >
                    {entry.nome}
                    {entry.numero ? ` ${entry.numero}` : ''}
                  </Link>
                ))}
              </div>
            </section>
            <section className="space-y-2 rounded-lg bg-slate-50 p-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Transformar em expediente
              </h3>
              <p className="text-sm text-slate-600">
                Cria um acompanhamento com as etapas deste procedimento para um caso concreto
                (cliente/imóvel).
              </p>
              <div className="flex flex-wrap gap-2">
                <div className="min-w-52 flex-1">
                  <Input
                    value={runTitle}
                    onChange={(event) => setRunTitle(event.target.value)}
                    placeholder={`Título do expediente (ex.: ${procedure.titulo} — cliente Silva)`}
                    aria-label="Título do expediente"
                  />
                </div>
                <Button size="sm" loading={creating} onClick={() => void create()}>
                  Criar expediente
                </Button>
              </div>
              {createdMessage && (
                <p className="text-sm font-medium text-emerald-700" aria-live="polite">
                  {createdMessage}
                </p>
              )}
            </section>
            <NoteEditor initialNote={note} onSave={onSaveNote} />
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function RunCard({
  run,
  onUpdate,
}: {
  run: ProcedureRun;
  onUpdate: (run: ProcedureRun, steps: ProcedureRun['steps'], status: ProcedureRunStatus) => void;
}) {
  const doneCount = run.steps.filter((step) => step.done).length;
  const toggleStep = (index: number) => {
    const steps = run.steps.map((step, i) =>
      i === index ? { ...step, done: !step.done } : step,
    );
    const status: ProcedureRunStatus =
      steps.length > 0 && steps.every((step) => step.done) ? 'concluido' : 'em_andamento';
    onUpdate(run, steps, run.status === 'cancelado' ? 'cancelado' : status);
  };

  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{run.title}</h3>
            <p className="text-xs text-slate-500">
              Criado em {formatDate(run.created_at)} · {doneCount}/{run.steps.length} etapas
              {run.id.startsWith('local-') ? ' · só nesta sessão' : ''}
            </p>
          </div>
          <div className="w-44">
            <Select
              value={run.status}
              onChange={(event) =>
                onUpdate(run, run.steps, event.target.value as ProcedureRunStatus)
              }
              aria-label={`Status do expediente ${run.title}`}
            >
              {(Object.keys(RUN_STATUS_LABELS) as ProcedureRunStatus[]).map((status) => (
                <option key={status} value={status}>
                  {RUN_STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-valuenow={doneCount}
          aria-valuemax={run.steps.length}
          aria-label="Progresso do expediente"
        >
          <div
            className="h-full bg-emerald-600 transition-all"
            style={{
              width: run.steps.length ? `${(doneCount / run.steps.length) * 100}%` : '0%',
            }}
          />
        </div>
        <ul className="space-y-1.5">
          {run.steps.map((step, index) => (
            <li key={`${run.id}-${index}`}>
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={step.done}
                  onChange={() => toggleStep(index)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                />
                <span className={step.done ? 'text-slate-400 line-through' : undefined}>
                  {step.label}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

export function ProcedimentosPage() {
  const { companyId } = useCurrentCompany();
  const { user } = useCurrentUser();
  const userId = user?.id ?? null;
  const bookmarks = useLegalBookmarks(companyId, userId);
  const runs = useProcedureRuns(companyId, userId);

  const [query, setQuery] = useState('');
  const [tema, setTema] = useState<LegalTopic | ''>('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const results = useMemo(
    () =>
      searchProcedures({ query, tema, onlyFavorites, favoriteIds: bookmarks.favoriteIds }),
    [query, tema, onlyFavorites, bookmarks.favoriteIds],
  );

  return (
    <div className="space-y-6">
      <LegislacaoHeader subtitle="Procedimentos passo a passo das operações mais comuns, com documentos, erros a evitar e base legal. Transforme um procedimento em expediente para acompanhar um caso." />
      <PersistenceNotice canPersist={bookmarks.canPersist && runs.canPersist} />
      {bookmarks.error && <Alert variant="error">{bookmarks.error}</Alert>}
      {runs.error && <Alert variant="error">{runs.error}</Alert>}

      <Card>
        <CardBody className="space-y-4">
          <Field label="Buscar procedimento">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Ex.: captação, rescisão, reajuste, financiamento…"
              aria-label="Buscar procedimentos"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tema">
              <Select
                value={tema}
                onChange={(event) => setTema(event.target.value as LegalTopic | '')}
              >
                <option value="">Todos os temas</option>
                {(Object.keys(TOPIC_LABELS) as LegalTopic[]).map((key) => (
                  <option key={key} value={key}>
                    {TOPIC_LABELS[key]}
                  </option>
                ))}
              </Select>
            </Field>
            <label className="flex items-end gap-2 pb-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={onlyFavorites}
                onChange={(event) => setOnlyFavorites(event.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Só favoritos
            </label>
          </div>
          <p className="text-sm text-slate-500" aria-live="polite">
            {results.length === 1
              ? '1 procedimento encontrado.'
              : `${results.length} procedimentos encontrados.`}
          </p>
        </CardBody>
      </Card>

      {results.length === 0 ? (
        <Alert variant="warning">Nenhum procedimento encontrado com esses filtros.</Alert>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {results.map((procedure) => (
            <ProcedureCard
              key={procedure.id}
              procedure={procedure}
              isFavorite={bookmarks.favoriteIds.has(procedure.id)}
              note={bookmarks.notes[procedure.id] ?? ''}
              onToggleFavorite={() => bookmarks.toggleFavorite(procedure.id)}
              onSaveNote={(note) => bookmarks.saveNote(procedure.id, note)}
              onCreateRun={(title) =>
                runs.createRun(procedure.id, title, buildProcedureRunSteps(procedure))
              }
            />
          ))}
        </div>
      )}

      <section className="space-y-4">
        <Card>
          <CardHeader
            title="Meus expedientes"
            subtitle="Acompanhamentos criados a partir dos procedimentos e checklists."
          />
          <CardBody>
            {runs.isLoading ? (
              <p className="text-sm text-slate-500">Carregando expedientes…</p>
            ) : runs.runs.length === 0 ? (
              <p className="text-sm text-slate-500">
                Nenhum expediente ainda. Abra um procedimento acima e use “Criar expediente”.
              </p>
            ) : (
              <p className="text-sm text-slate-500">
                {runs.runs.length === 1
                  ? '1 expediente.'
                  : `${runs.runs.length} expedientes.`}{' '}
                Marque as etapas conforme avançar; ao concluir todas, o status muda para
                “Concluído”.
              </p>
            )}
          </CardBody>
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          {runs.runs.map((run) => (
            <RunCard key={run.id} run={run} onUpdate={runs.updateRun} />
          ))}
        </div>
      </section>
    </div>
  );
}
