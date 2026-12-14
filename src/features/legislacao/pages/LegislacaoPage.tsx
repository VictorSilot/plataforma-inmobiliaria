import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Badge, Card, CardBody, Field, Input, Select } from '@/components/ui';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import {
  KIND_LABELS,
  TOPIC_LABELS,
  searchLegalEntries,
  type LegalEntry,
  type LegalKind,
  type LegalTopic,
} from '../content';
import { useLegalBookmarks } from '../hooks';
import { FavoriteButton, LegislacaoHeader, NoteEditor, PersistenceNotice } from '../components/shared';

function entryTitle(entry: LegalEntry): string {
  const number = entry.numero ? ` ${entry.numero}` : '';
  const year = entry.ano ? `/${entry.ano}` : '';
  return `${entry.nome}${entry.numero ? ` — nº${number}${year}` : ''}`;
}

export function LegislacaoPage() {
  const { companyId } = useCurrentCompany();
  const { user } = useCurrentUser();
  const bookmarks = useLegalBookmarks(companyId, user?.id ?? null);
  const [searchParams] = useSearchParams();

  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [tema, setTema] = useState<LegalTopic | ''>('');
  const [tipo, setTipo] = useState<LegalKind | ''>('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const results = useMemo(
    () =>
      searchLegalEntries({
        query,
        tema,
        tipo,
        onlyFavorites,
        favoriteIds: bookmarks.favoriteIds,
      }),
    [query, tema, tipo, onlyFavorites, bookmarks.favoriteIds],
  );

  return (
    <div className="space-y-6">
      <LegislacaoHeader subtitle="Fichas práticas das normas e órgãos que mais aparecem no trabalho imobiliário, com link para a fonte oficial." />
      <PersistenceNotice canPersist={bookmarks.canPersist} />
      {bookmarks.error && <Alert variant="error">{bookmarks.error}</Alert>}

      <Card>
        <CardBody className="space-y-4">
          <Field label="Buscar por texto">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Ex.: inquilinato, garantia, condomínio, LGPD, 8.245…"
              aria-label="Buscar na legislação"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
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
            <Field label="Tipo">
              <Select
                value={tipo}
                onChange={(event) => setTipo(event.target.value as LegalKind | '')}
              >
                <option value="">Todos os tipos</option>
                {(Object.keys(KIND_LABELS) as LegalKind[]).map((key) => (
                  <option key={key} value={key}>
                    {KIND_LABELS[key]}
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
              ? '1 ficha encontrada.'
              : `${results.length} fichas encontradas.`}
          </p>
        </CardBody>
      </Card>

      {results.length === 0 ? (
        <Alert variant="warning">
          Nenhuma ficha encontrada com esses filtros. Tente outro termo ou limpe tema/tipo.
        </Alert>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {results.map((entry) => {
            const isFavorite = bookmarks.favoriteIds.has(entry.id);
            return (
              <Card key={entry.id} className="flex flex-col">
                <CardBody className="flex flex-1 flex-col space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-900">
                      {entryTitle(entry)}
                    </h2>
                    <Badge variant="info">{KIND_LABELS[entry.tipo]}</Badge>
                  </div>
                  <p className="text-xs text-slate-500">Órgão: {entry.orgao}</p>
                  <p className="text-sm text-slate-700">{entry.resumo}</p>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Na prática
                    </p>
                    <p className="mt-1 text-sm text-slate-700">{entry.aplicacaoPratica}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {entry.temas.map((topic) => (
                      <Badge key={topic}>{TOPIC_LABELS[topic]}</Badge>
                    ))}
                    {entry.vigenciaVerificada ? (
                      <Badge variant="success">Vigência verificada</Badge>
                    ) : (
                      <Badge variant="warning">Confirmar vigência na fonte</Badge>
                    )}
                  </div>
                  {entry.vigenciaNota && (
                    <p className="text-xs text-slate-500">{entry.vigenciaNota}</p>
                  )}
                  <p className="text-xs text-slate-500">Revisado em {entry.revisadoEm}.</p>
                  <div className="mt-auto space-y-3 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <FavoriteButton
                        active={isFavorite}
                        onToggle={() => bookmarks.toggleFavorite(entry.id)}
                        itemLabel={entry.nome}
                      />
                      <a
                        href={entry.fonteUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm font-medium text-emerald-700 hover:underline"
                      >
                        Fonte oficial: {entry.fonteLabel} ↗
                      </a>
                    </div>
                    <NoteEditor
                      key={entry.id}
                      initialNote={bookmarks.notes[entry.id] ?? ''}
                      onSave={(note) => bookmarks.saveNote(entry.id, note)}
                    />
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
