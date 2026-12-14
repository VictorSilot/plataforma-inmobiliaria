import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/lib/utils';
import type { ProcedureRunStep } from './content';
import {
  createProcedureRun,
  isPersistenceAvailable,
  listBookmarks,
  listProcedureRuns,
  removeBookmark,
  updateProcedureRun,
  upsertBookmark,
  type ProcedureRun,
  type ProcedureRunStatus,
} from './services/bookmarks';

/**
 * Favoritos/notas e expedientes com degradação graciosa:
 * o estado local sempre funciona; quando há Supabase + empresa + usuário,
 * cada mudança também é persistida (legal_bookmarks / procedure_runs).
 * Se a persistência falhar ou não estiver disponível, a tela avisa e
 * nada quebra.
 */

export interface LegalBookmarksState {
  favoriteIds: ReadonlySet<string>;
  notes: Readonly<Record<string, string>>;
  isLoading: boolean;
  /** true quando favorito/nota serão salvos no banco. */
  canPersist: boolean;
  error: string | null;
  toggleFavorite: (itemId: string) => void;
  saveNote: (itemId: string, note: string) => void;
}

export function useLegalBookmarks(
  companyId: string | null,
  userId: string | null,
): LegalBookmarksState {
  const canPersist = isPersistenceAvailable() && Boolean(companyId && userId);
  const [favoriteIds, setFavoriteIds] = useState<ReadonlySet<string>>(new Set());
  const [notes, setNotes] = useState<Readonly<Record<string, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const seededFor = useRef<string | null>(null);

  const query = useQuery({
    queryKey: ['legislacao', 'bookmarks', companyId, userId],
    queryFn: () => listBookmarks(companyId as string, userId as string),
    enabled: canPersist,
  });

  // Semeia o estado local uma vez por empresa+usuário, sem apagar o que
  // a pessoa já marcou nesta tela.
  useEffect(() => {
    const key = companyId && userId ? `${companyId}:${userId}` : null;
    if (!key || !query.data || seededFor.current === key) return;
    seededFor.current = key;
    setFavoriteIds(new Set(query.data.map((bookmark) => bookmark.item_id)));
    setNotes(
      Object.fromEntries(
        query.data
          .filter((bookmark) => bookmark.note)
          .map((bookmark) => [bookmark.item_id, bookmark.note as string]),
      ),
    );
  }, [companyId, userId, query.data]);

  const persist = (action: Promise<unknown>) => {
    action.catch((err: unknown) => setError(errorMessage(err)));
  };

  const toggleFavorite = (itemId: string) => {
    setError(null);
    if (favoriteIds.has(itemId)) {
      setFavoriteIds((prev) => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
      setNotes((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      if (canPersist) {
        persist(removeBookmark(companyId as string, userId as string, itemId));
      }
    } else {
      setFavoriteIds((prev) => new Set(prev).add(itemId));
      if (canPersist) {
        persist(
          upsertBookmark(companyId as string, userId as string, itemId, notes[itemId] ?? null),
        );
      }
    }
  };

  const saveNote = (itemId: string, note: string) => {
    setError(null);
    const trimmed = note.trim();
    setNotes((prev) => ({ ...prev, [itemId]: trimmed }));
    // Salvar uma nota também marca o item como favorito (é a mesma linha).
    setFavoriteIds((prev) => new Set(prev).add(itemId));
    if (canPersist) {
      persist(upsertBookmark(companyId as string, userId as string, itemId, trimmed || null));
    }
  };

  return {
    favoriteIds,
    notes,
    isLoading: canPersist && query.isLoading,
    canPersist,
    error: error ?? (query.isError ? errorMessage(query.error) : null),
    toggleFavorite,
    saveNote,
  };
}

export interface ProcedureRunsState {
  runs: ProcedureRun[];
  isLoading: boolean;
  canPersist: boolean;
  error: string | null;
  /** Cria o expediente; devolve true se foi salvo no banco. */
  createRun: (
    procedureId: string,
    title: string,
    steps: ProcedureRunStep[],
  ) => Promise<boolean>;
  updateRun: (run: ProcedureRun, steps: ProcedureRunStep[], status: ProcedureRunStatus) => void;
}

function localRunId(): string {
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useProcedureRuns(
  companyId: string | null,
  userId: string | null,
): ProcedureRunsState {
  const canPersist = isPersistenceAvailable() && Boolean(companyId);
  const [runs, setRuns] = useState<ProcedureRun[]>([]);
  const [error, setError] = useState<string | null>(null);
  const seededFor = useRef<string | null>(null);

  const query = useQuery({
    queryKey: ['legislacao', 'procedure-runs', companyId],
    queryFn: () => listProcedureRuns(companyId as string),
    enabled: canPersist,
  });

  useEffect(() => {
    if (!companyId || !query.data || seededFor.current === companyId) return;
    seededFor.current = companyId;
    setRuns(query.data);
  }, [companyId, query.data]);

  const createRun = async (
    procedureId: string,
    title: string,
    steps: ProcedureRunStep[],
  ): Promise<boolean> => {
    setError(null);
    if (canPersist) {
      try {
        const saved = await createProcedureRun(
          companyId as string,
          procedureId,
          title,
          steps,
          userId,
        );
        if (saved) {
          setRuns((prev) => [saved, ...prev]);
          return true;
        }
      } catch (err) {
        setError(errorMessage(err));
      }
    }
    // Sem persistência (ou se ela falhou): expediente só nesta sessão.
    const now = new Date().toISOString();
    setRuns((prev) => [
      {
        id: localRunId(),
        company_id: companyId ?? '',
        procedure_id: procedureId,
        title,
        steps,
        status: 'em_andamento',
        created_at: now,
        updated_at: now,
      },
      ...prev,
    ]);
    return false;
  };

  const updateRun = (
    run: ProcedureRun,
    steps: ProcedureRunStep[],
    status: ProcedureRunStatus,
  ) => {
    setError(null);
    setRuns((prev) =>
      prev.map((item) =>
        item.id === run.id ? { ...item, steps, status, updated_at: new Date().toISOString() } : item,
      ),
    );
    if (canPersist && !run.id.startsWith('local-')) {
      updateProcedureRun(run.id, steps, status).catch((err: unknown) =>
        setError(errorMessage(err)),
      );
    }
  };

  return {
    runs,
    isLoading: canPersist && query.isLoading,
    canPersist,
    error: error ?? (query.isError ? errorMessage(query.error) : null),
    createRun,
    updateRun,
  };
}
