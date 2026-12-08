import type { InspectionItemFormValues } from '../validation';

/**
 * Plantilla inicial del checklist de vistoria (Etapa 8).
 *
 * Ambientes y elementos genéricos de ejemplo para empezar una vistoria
 * sin escribir cada ítem a mano. Es solo un punto de partida: el
 * usuario puede añadir, quitar o cambiar cualquier ítem en el
 * formulario, y la condición inicial de cada ítem es "Bueno" para que
 * el inspector la corrija en campo según lo que observe.
 *
 * PENDIENTE DE VICTOR (plan de ejecución, Etapa 8): confirmar el
 * checklist de ambientes e ítems que usa en sus vistorias. Cuando lo
 * confirme, esta plantilla se ajusta a la suya; hasta entonces no se
 * presenta como su checklist oficial, solo como ejemplo editable.
 */

export interface ChecklistTemplateItem {
  room: string;
  element: string;
}

export const CHECKLIST_ROOMS: string[] = [
  'Sala de estar',
  'Cocina',
  'Dormitorio principal',
  'Dormitorio',
  'Baño',
  'Baño de servicio',
  'Área de servicio',
  'Garaje',
  'Área externa',
  'Hall / Entrada',
];

export const DEFAULT_CHECKLIST: ChecklistTemplateItem[] = [
  { room: 'Sala de estar', element: 'Paredes' },
  { room: 'Sala de estar', element: 'Piso' },
  { room: 'Sala de estar', element: 'Techo' },
  { room: 'Sala de estar', element: 'Puerta de entrada' },
  { room: 'Sala de estar', element: 'Ventanas' },
  { room: 'Sala de estar', element: 'Interruptores y enchufes' },
  { room: 'Cocina', element: 'Paredes' },
  { room: 'Cocina', element: 'Piso' },
  { room: 'Cocina', element: 'Mesada' },
  { room: 'Cocina', element: 'Grifo' },
  { room: 'Cocina', element: 'Fregadero' },
  { room: 'Cocina', element: 'Puerta' },
  { room: 'Cocina', element: 'Ventana' },
  { room: 'Dormitorio principal', element: 'Paredes' },
  { room: 'Dormitorio principal', element: 'Piso' },
  { room: 'Dormitorio principal', element: 'Puerta' },
  { room: 'Dormitorio principal', element: 'Ventana' },
  { room: 'Dormitorio principal', element: 'Armario' },
  { room: 'Baño', element: 'Paredes' },
  { room: 'Baño', element: 'Piso' },
  { room: 'Baño', element: 'Inodoro' },
  { room: 'Baño', element: 'Lavamanos' },
  { room: 'Baño', element: 'Grifo' },
  { room: 'Baño', element: 'Ducha' },
  { room: 'Baño', element: 'Espejo' },
  { room: 'Baño', element: 'Puerta' },
  { room: 'Área de servicio', element: 'Paredes' },
  { room: 'Área de servicio', element: 'Piso' },
  { room: 'Área de servicio', element: 'Grifo' },
  { room: 'Área de servicio', element: 'Tendedero' },
  { room: 'Garaje', element: 'Piso' },
  { room: 'Garaje', element: 'Portón' },
  { room: 'Garaje', element: 'Paredes' },
  { room: 'Área externa', element: 'Paredes externas' },
  { room: 'Área externa', element: 'Piso' },
  { room: 'Área externa', element: 'Portón' },
  { room: 'Hall / Entrada', element: 'Puerta' },
  { room: 'Hall / Entrada', element: 'Paredes' },
  { room: 'Hall / Entrada', element: 'Piso' },
];

/** Convierte la plantilla en valores de formulario listos para usar. */
export function defaultChecklistItems(): InspectionItemFormValues[] {
  return DEFAULT_CHECKLIST.map((item) => ({
    room: item.room,
    element: item.element,
    condition: 'good',
    description: null,
    comparison_note: null,
    photo_storage_paths: [],
  }));
}

/** ¿El ítem ya está en la lista? (comparación por ambiente + elemento). */
export function hasChecklistItem(
  items: Array<{ room: string; element: string }>,
  candidate: ChecklistTemplateItem,
): boolean {
  const key = (room: string, element: string) =>
    `${room.trim().toLowerCase()}|||${element.trim().toLowerCase()}`;
  const wanted = key(candidate.room, candidate.element);
  return items.some((item) => key(item.room, item.element) === wanted);
}
