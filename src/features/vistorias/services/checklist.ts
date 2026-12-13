import type { InspectionItemFormValues } from '../validation';

/**
 * Modelo inicial do checklist de vistoria (Etapa 8).
 *
 * Ambientes e elementos genéricos de exemplo para começar uma vistoria
 * sem escrever cada item à mão. É só um ponto de partida: o
 * usuário pode adicionar, remover ou alterar qualquer item no
 * formulário, e a condição inicial de cada item é "Bom" para que
 * o inspetor a corrija em campo conforme o que observar.
 *
 * PENDENTE DO VICTOR (plano de execução, Etapa 8): confirmar o
 * checklist de ambientes e itens que usa em suas vistorias. Quando ele
 * confirmar, este modelo se ajusta ao dele; até então não é
 * apresentado como seu checklist oficial, só como exemplo editável.
 */

export interface ChecklistTemplateItem {
  room: string;
  element: string;
}

export const CHECKLIST_ROOMS: string[] = [
  'Sala de estar',
  'Cozinha',
  'Quarto principal',
  'Quarto',
  'Banheiro',
  'Banheiro de serviço',
  'Área de serviço',
  'Garagem',
  'Área externa',
  'Hall / Entrada',
];

export const DEFAULT_CHECKLIST: ChecklistTemplateItem[] = [
  { room: 'Sala de estar', element: 'Paredes' },
  { room: 'Sala de estar', element: 'Piso' },
  { room: 'Sala de estar', element: 'Teto' },
  { room: 'Sala de estar', element: 'Porta de entrada' },
  { room: 'Sala de estar', element: 'Janelas' },
  { room: 'Sala de estar', element: 'Interruptores e tomadas' },
  { room: 'Cozinha', element: 'Paredes' },
  { room: 'Cozinha', element: 'Piso' },
  { room: 'Cozinha', element: 'Bancada' },
  { room: 'Cozinha', element: 'Torneira' },
  { room: 'Cozinha', element: 'Pia' },
  { room: 'Cozinha', element: 'Porta' },
  { room: 'Cozinha', element: 'Janela' },
  { room: 'Quarto principal', element: 'Paredes' },
  { room: 'Quarto principal', element: 'Piso' },
  { room: 'Quarto principal', element: 'Porta' },
  { room: 'Quarto principal', element: 'Janela' },
  { room: 'Quarto principal', element: 'Armário' },
  { room: 'Banheiro', element: 'Paredes' },
  { room: 'Banheiro', element: 'Piso' },
  { room: 'Banheiro', element: 'Vaso sanitário' },
  { room: 'Banheiro', element: 'Pia' },
  { room: 'Banheiro', element: 'Torneira' },
  { room: 'Banheiro', element: 'Chuveiro' },
  { room: 'Banheiro', element: 'Espelho' },
  { room: 'Banheiro', element: 'Porta' },
  { room: 'Área de serviço', element: 'Paredes' },
  { room: 'Área de serviço', element: 'Piso' },
  { room: 'Área de serviço', element: 'Torneira' },
  { room: 'Área de serviço', element: 'Varal' },
  { room: 'Garagem', element: 'Piso' },
  { room: 'Garagem', element: 'Portão' },
  { room: 'Garagem', element: 'Paredes' },
  { room: 'Área externa', element: 'Paredes externas' },
  { room: 'Área externa', element: 'Piso' },
  { room: 'Área externa', element: 'Portão' },
  { room: 'Hall / Entrada', element: 'Porta' },
  { room: 'Hall / Entrada', element: 'Paredes' },
  { room: 'Hall / Entrada', element: 'Piso' },
];

/** Converte o modelo em valores de formulário prontos para usar. */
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

/** O item já está na lista? (comparação por ambiente + elemento). */
export function hasChecklistItem(
  items: Array<{ room: string; element: string }>,
  candidate: ChecklistTemplateItem,
): boolean {
  const key = (room: string, element: string) =>
    `${room.trim().toLowerCase()}|||${element.trim().toLowerCase()}`;
  const wanted = key(candidate.room, candidate.element);
  return items.some((item) => key(item.room, item.element) === wanted);
}
