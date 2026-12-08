import type { InspectionItem, ItemCondition } from '../types';

/**
 * Comparación entrada/salida (Etapa 8).
 *
 * Lógica pura, sin acceso a la base de datos: empareja los ítems de la
 * vistoria de entrada con los de la de salida por (ambiente, elemento)
 * y marca las diferencias ítem por ítem.
 *
 * La comparación SOLO registra hechos: el estado en la entrada, el
 * estado en la salida y si cambió. NO concluye nada por sí sola:
 * - No distingue automáticamente entre desgaste normal, daño
 *   preexistente y daño posterior: esa clasificación exige juicio
 *   humano y vive en `comparison_note`, que solo escribe una persona
 *   (en la vistoria de salida) y queda vacía hasta entonces.
 * - No valora daños en dinero: eso es la Etapa 9 (reparación /
 *   reembolso).
 * - Un ítem "dañado" en la entrada y "dañado" en la salida es "sin
 *   cambio": el daño ya existía antes del alquiler.
 */

export type ComparisonStatus = 'same' | 'changed' | 'only_entry' | 'only_exit';

export const COMPARISON_STATUS_LABELS: Record<ComparisonStatus, string> = {
  same: 'Sin cambio',
  changed: 'Diferencia',
  only_entry: 'Solo en la entrada',
  only_exit: 'Solo en la salida',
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
  /** Nota humana sobre la diferencia (solo la escribe una persona). */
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
  /** ¿Alguna diferencia sigue sin nota humana de revisión? */
  hasUnreviewedDifferences: boolean;
}

function itemKey(room: string, element: string): string {
  return `${room.trim().toLowerCase()}|||${element.trim().toLowerCase()}`;
}

/**
 * Compara los ítems de entrada con los de salida. El orden del
 * resultado sigue a la entrada y añade al final los ítems que solo
 * existen en la salida.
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
