import type {
  FieldArrayWithId,
  FieldErrors,
  UseFieldArrayAppend,
  UseFormRegister,
} from 'react-hook-form';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import { ITEM_CONDITION_LABELS, type InspectionType } from '../types';
import type { InspectionFormValues } from '../validation';
import { CHECKLIST_ROOMS, hasChecklistItem, defaultChecklistItems } from '../services/checklist';
import { isPendingPhotoPath } from '../services/photos';

/**
 * Editor do checklist de uma vistoria (Etapa 8).
 *
 * É usado pelo formulário de vistoria (criar e editar). Cada item tem
 * ambiente, elemento, estado, descrição e fotos. A nota de
 * comparação só é mostrada em vistorias de saída: classificar uma
 * diferença exige julgamento humano e a nota é escrita por uma pessoa.
 *
 * As fotos novas se acumulam em `pendingFiles` (por id de campo) e
 * são enviadas ao salvar o formulário; as já salvas são mostradas com
 * seu estado (pendente de envio quando o caminho começa por
 * `pendiente/`).
 */

interface InspectionItemsEditorProps {
  fields: Array<FieldArrayWithId<InspectionFormValues, 'items', 'id'>>;
  append: UseFieldArrayAppend<InspectionFormValues, 'items'>;
  remove: (index: number) => void;
  register: UseFormRegister<InspectionFormValues>;
  errors: FieldErrors<InspectionFormValues>;
  type: InspectionType;
  pendingFiles: Map<string, File[]>;
  onAddFiles: (fieldId: string, files: FileList | null) => void;
  onRemovePendingFile: (fieldId: string, fileName: string) => void;
}

export function InspectionItemsEditor({
  fields,
  append,
  remove,
  register,
  errors,
  type,
  pendingFiles,
  onAddFiles,
  onRemovePendingFile,
}: InspectionItemsEditorProps) {
  const loadTemplate = () => {
    const current = fields.map((field) => ({
      room: (field as { room: string }).room,
      element: (field as { element: string }).element,
    }));
    const missing = defaultChecklistItems().filter((item) => !hasChecklistItem(current, item));
    for (const item of missing) append(item);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Checklist por ambiente</h2>
          <p className="text-sm text-slate-600">
            {fields.length} item(ns). O modelo base é um exemplo editável; o checklist
            definitivo é confirmado pela agência.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={loadTemplate}>
            Carregar checklist base
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => append({ room: '', element: '', condition: 'good', description: null, comparison_note: null, photo_storage_paths: [] })}
          >
            Adicionar item
          </Button>
        </div>
      </div>

      {errors.items?.message && (
        <p className="text-sm text-red-700">{errors.items.message}</p>
      )}

      {fields.length === 0 && (
        <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">
          Ainda não há itens. Carregue o modelo base ou adicione o primeiro item.
        </p>
      )}

      <datalist id="vistorias-rooms">
        {CHECKLIST_ROOMS.map((room) => (
          <option key={room} value={room} />
        ))}
      </datalist>

      <div className="space-y-4">
        {fields.map((field, index) => {
          const itemErrors = errors.items?.[index];
          const savedPaths = (field as unknown as { photo_storage_paths?: string[] }).photo_storage_paths ?? [];
          const pending = pendingFiles.get(field.id) ?? [];
          return (
            <div key={field.id} className="rounded-lg border border-slate-200 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-800">Ítem {index + 1}</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => remove(index)}>
                  Remover
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Ambiente" error={itemErrors?.room?.message}>
                  <Input
                    list="vistorias-rooms"
                    placeholder="Cozinha, Banheiro, Quarto…"
                    {...register(`items.${index}.room`)}
                  />
                </Field>
                <Field label="Elemento" error={itemErrors?.element?.message}>
                  <Input
                    placeholder="Parede, piso, porta, torneira…"
                    {...register(`items.${index}.element`)}
                  />
                </Field>
                <Field label="Estado" error={itemErrors?.condition?.message}>
                  <Select {...register(`items.${index}.condition`)}>
                    {Object.entries(ITEM_CONDITION_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Descrição" error={itemErrors?.description?.message}>
                  <Textarea
                    rows={2}
                    placeholder="O observado neste item (opcional)"
                    {...register(`items.${index}.description`)}
                  />
                </Field>
              </div>

              {type === 'exit' && (
                <div className="mt-3">
                  <Field
                    label="Nota de revisão sobre a diferença (opcional)"
                    hint="Só é escrita por uma pessoa: p. ex. desgaste normal ou dano posterior. A plataforma nunca classifica uma diferença sozinha."
                    error={itemErrors?.comparison_note?.message}
                  >
                    <Textarea
                      rows={2}
                      placeholder="Classificação humana da diferença em relação à entrada"
                      {...register(`items.${index}.comparison_note`)}
                    />
                  </Field>
                </div>
              )}

              <div className="mt-3">
                <span className="mb-1 block text-sm font-medium text-slate-700">Fotos do item</span>
                {savedPaths.length === 0 && pending.length === 0 && (
                  <p className="text-sm text-slate-500">Sem fotos ainda.</p>
                )}
                <ul className="space-y-1">
                  {savedPaths.map((path) => (
                    <li key={path} className="text-sm text-slate-700">
                      {isPendingPhotoPath(path) ? (
                        <span className="text-amber-700">Pendiente de subir: {path.replace('pendiente/', '')}</span>
                      ) : (
                        <span>Guardada: {path}</span>
                      )}
                    </li>
                  ))}
                  {pending.map((file) => (
                    <li key={file.name} className="flex items-center gap-2 text-sm text-slate-700">
                      <span>Para enviar ao salvar: {file.name}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onRemovePendingFile(field.id, file.name)}
                      >
                        Remover
                      </Button>
                    </li>
                  ))}
                </ul>
                <label className="mt-2 inline-block cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50">
                  Adicionar fotos
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(event) => {
                      onAddFiles(field.id, event.target.files);
                      event.target.value = '';
                    }}
                  />
                </label>
                <p className="mt-1 text-xs text-slate-500">
                  Se o bucket de fotos não está configurado, as fotos são salvas como
                  &ldquo;pendente de envio&rdquo; e é preciso enviá-las novamente depois.
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
