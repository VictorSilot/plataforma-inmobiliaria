import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Alert, Button, Textarea } from '@/components/ui';
import { cn } from '@/lib/utils';
import { CONTENT_REVIEWED_AT } from '../content';

const TABS = [
  { to: '/legislacao', label: 'Legislação' },
  { to: '/legislacao/procedimentos', label: 'Procedimentos' },
  { to: '/legislacao/checklists', label: 'Checklists' },
];

/** Cabeçalho comum das três telas da biblioteca jurídica. */
export function LegislacaoHeader({ subtitle }: { subtitle: string }) {
  const { pathname } = useLocation();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Biblioteca jurídica</h1>
        <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
      </div>
      <nav aria-label="Seções da biblioteca jurídica" className="flex flex-wrap gap-2">
        {TABS.map((tab) => {
          const active = pathname === tab.to;
          return (
            <Link
              key={tab.to}
              to={tab.to}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'rounded-lg border px-3 py-1.5 text-sm font-medium',
                active
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      <Alert variant="info">
        Conteúdo informativo de apoio ao trabalho, revisado em {CONTENT_REVIEWED_AT}. Não
        substitui a leitura da fonte oficial nem a orientação de um advogado no caso concreto.
      </Alert>
    </div>
  );
}

/** Aviso quando favoritos/expedientes não serão persistidos. */
export function PersistenceNotice({ canPersist }: { canPersist: boolean }) {
  if (canPersist) return null;
  return (
    <Alert variant="warning">
      Favoritos, notas e expedientes estão funcionando só nesta sessão: para salvá-los é
      preciso estar logado, com empresa ativa e o Supabase configurado.
    </Alert>
  );
}

export function FavoriteButton({
  active,
  onToggle,
  itemLabel,
}: {
  active: boolean;
  onToggle: () => void;
  itemLabel: string;
}) {
  return (
    <Button
      variant={active ? 'primary' : 'secondary'}
      size="sm"
      onClick={onToggle}
      aria-pressed={active}
      aria-label={`${active ? 'Remover dos favoritos' : 'Favoritar'}: ${itemLabel}`}
    >
      <span aria-hidden="true">{active ? '★' : '☆'}</span>
      {active ? 'Favorito' : 'Favoritar'}
    </Button>
  );
}

/** Editor de nota pessoal de um item (ficha ou procedimento). */
export function NoteEditor({
  initialNote,
  onSave,
}: {
  initialNote: string;
  onSave: (note: string) => void;
}) {
  const [open, setOpen] = useState(Boolean(initialNote));
  const [draft, setDraft] = useState(initialNote);
  const [saved, setSaved] = useState(false);
  // A nota pode chegar depois (carregamento do banco): sincroniza sem
  // remontar o editor, para não perder o retorno "Nota salva".
  const lastInitial = useRef(initialNote);
  useEffect(() => {
    if (initialNote !== lastInitial.current) {
      lastInitial.current = initialNote;
      setDraft(initialNote);
      if (initialNote) setOpen(true);
    }
  }, [initialNote]);

  if (!open) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Adicionar nota pessoal
      </Button>
    );
  }

  return (
    <div className="space-y-2">
      <Textarea
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          setSaved(false);
        }}
        placeholder="Sua nota sobre este item (ex.: usar no contrato da Rua X)…"
        aria-label="Nota pessoal"
        rows={2}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          onClick={() => {
            onSave(draft);
            setSaved(true);
          }}
        >
          Salvar nota
        </Button>
        {saved && <span className="text-xs font-medium text-emerald-700">Nota salva.</span>}
      </div>
    </div>
  );
}
