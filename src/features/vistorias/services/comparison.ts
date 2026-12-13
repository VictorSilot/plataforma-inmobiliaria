import type { InspectionItem, ItemCondition } from '../types';

/**
 * Comparação entrada/saída (Etapa 8).
 *
 * Lógica pura, sem acesso à base de dados: pareia os itens da
 * vistoria de entrada com os da de saída por (ambiente, elemento)
 * e marca as diferenças item por item.
 *
 * A comparação SÓ registra fatos: o estado na entrada, o
 * estado na saída e se mudou. NÃO conclui nada por si só:
 * - Não distingue automaticamente entre desgaste normal, dano
 *   preexistente e dano posterior: essa classificação exige julgamento
 *   humano e vive em `comparison_note`, que só uma pessoa escreve
 *   (na vistoria de saída) e fica vazia até então.
 * - Não avalia danos em dinheiro: isso é a Etapa 9 (reparação /
 *   reembolso).
 * - Um item "danificado" na entrada e "danificado" na saída é "sem
 *   alteração": o dano já existia antes da locação.
 */

export type ComparisonStatus = 'same' | 'changed' | 'only_entry' | 'only_exit';

export const COMPARISON_STATUS_LABELS: Record<ComparisonStatus, string> = {
  same: 'Sem alteração',
  changed: 'Diferença',
  only_entry: 'Só na entrada',
  only_exit: 'Só na saída',
};

export interface ComparisonRow {
  room: string;
  element: string;
  entryItemId: string | null;
  exitItemId: string | null;
  entryCondition: ItemCondition | null;
  exitCondition: ItemCondition | null;
  entryDescription: string | null;
  exitDescription: string | null;
  entryPhotos: string[];
  exitPhotos: string[];
  /** Nota humana sobre a diferença (só uma pessoa a escreve). */
  comparisonNote: string | null;
  status: ComparisonStatus;
}

export interface ComparisonSummary {
  rows: ComparisonRow[];
  total: number;
  changed: number;
  same: number;
  onlyEntry: number;
  onlyExit: number;
  /** Alguma diferença continua sem nota humana de revisão? */
  hasUnreviewedDifferences: boolean;
}

function itemKey(room: string, element: string): string {
  return `${room.trim().toLowerCase()}|||${element.trim().toLowerCase()}`;
}

/**
 * Compara os itens de entrada com os de saída. A ordem do
 * resultado segue a entrada e adiciona no final os itens que só
 * existem na saída.
 */
export function compareInspections(
  entryItems: InspectionItem[],
  exitItems: InspectionItem[],
): ComparisonSummary {
  const exitByKey = new Map(exitItems.map((item) => [itemKey(item.room, item.element), item]));
  const seenExitKeys = new Set<string>();
  const rows: ComparisonRow[] = [];

  for (const entry of entryItems) {
    const key = itemKey(entry.room, entry.element);
    const exit = exitByKey.get(key);
    if (!exit) {
      rows.push({
        room: entry.room,
        element: entry.element,
        entryItemId: entry.id,
        exitItemId: null,
        entryCondition: entry.condition,
        exitCondition: null,
        entryDescription: entry.description,
        exitDescription: null,
        entryPhotos: entry.photo_storage_paths,
        exitPhotos: [],
        comparisonNote: null,
        status: 'only_entry',
      });
      continue;
    }
    seenExitKeys.add(key);
    rows.push({
      room: entry.room,
      element: entry.element,
      entryItemId: entry.id,
      exitItemId: exit.id,
      entryCondition: entry.condition,
      exitCondition: exit.condition,
      entryDescription: entry.description,
      exitDescription: exit.description,
      entryPhotos: entry.photo_storage_paths,
      exitPhotos: exit.photo_storage_paths,
      comparisonNote: exit.comparison_note,
      status: entry.condition === exit.condition ? 'same' : 'changed',
    });
  }

  for (const exit of exitItems) {
    const key = itemKey(exit.room, exit.element);
    if (seenExitKeys.has(key)) continue;
    rows.push({
      room: exit.room,
      element: exit.element,
      entryItemId: null,
      exitItemId: exit.id,
      entryCondition: null,
      exitCondition: exit.condition,
      entryDescription: null,
      exitDescription: exit.description,
      entryPhotos: [],
      exitPhotos: exit.photo_storage_paths,
      comparisonNote: exit.comparison_note,
      status: 'only_exit',
    });
  }

  const changed = rows.filter((r) => r.status === 'changed').length;
  const same = rows.filter((r) => r.status === 'same').length;
  const onlyEntry = rows.filter((r) => r.status === 'only_entry').length;
  const onlyExit = rows.filter((r) => r.status === 'only_exit').length;

  return {
    rows,
    total: rows.length,
    changed,
    same,
    onlyEntry,
    onlyExit,
    hasUnreviewedDifferences: rows.some(
      (r) => (r.status === 'changed' || r.status === 'only_entry' || r.status === 'only_exit') && !r.comparisonNote,
    ),
  };
}
