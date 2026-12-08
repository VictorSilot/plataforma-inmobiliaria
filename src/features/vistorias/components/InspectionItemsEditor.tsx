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
 * Editor del checklist de una vistoria (Etapa 8).
 *
 * Lo usa el formulario de vistoria (crear y editar). Cada ítem tiene
 * ambiente, elemento, estado, descripción y fotos. La nota de
 * comparación solo se muestra en vistorias de salida: clasificar una
 * diferencia exige juicio humano y la nota la escribe una persona.
 *
 * Las fotos nuevas se acumulan en `pendingFiles` (por id de campo) y
 * se suben al guardar el formulario; las ya guardadas se muestran con
 * su estado (pendiente de subir cuando la ruta empieza por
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
            {fields.length} ítem(es). La plantilla base es un ejemplo editable; el checklist
            definitivo lo confirma la agencia.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={loadTemplate}>
            Cargar checklist base
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => append({ room: '', element: '', condition: 'good', description: null, comparison_note: null, photo_storage_paths: [] })}
          >
            Añadir ítem
          </Button>
        </div>
      </div>

      {errors.items?.message && (
        <p className="text-sm text-red-700">{errors.items.message}</p>
      )}

      {fields.length === 0 && (
        <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">
          Todavía no hay ítems. Carga la plantilla base o añade el primer ítem.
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
                  Quitar
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Ambiente" error={itemErrors?.room?.message}>
                  <Input
                    list="vistorias-rooms"
                    placeholder="Cocina, Baño, Dormitorio…"
                    {...register(`items.${index}.room`)}
                  />
                </Field>
                <Field label="Elemento" error={itemErrors?.element?.message}>
                  <Input
                    placeholder="Pared, piso, puerta, grifo…"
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
                <Field label="Descripción" error={itemErrors?.description?.message}>
                  <Textarea
                    rows={2}
                    placeholder="Lo observado en este ítem (opcional)"
                    {...register(`items.${index}.description`)}
                  />
                </Field>
              </div>

              {type === 'exit' && (
                <div className="mt-3">
                  <Field
                    label="Nota de revisión sobre la diferencia (opcional)"
                    hint="Solo la escribe una persona: p. ej. desgaste normal o daño posterior. La plataforma nunca clasifica una diferencia sola."
                    error={itemErrors?.comparison_note?.message}
                  >
                    <Textarea
                      rows={2}
                      placeholder="Clasificación humana de la diferencia respecto a la entrada"
                      {...register(`items.${index}.comparison_note`)}
                    />
                  </Field>
                </div>
              )}

              <div className="mt-3">
                <span className="mb-1 block text-sm font-medium text-slate-700">Fotos del ítem</span>
                {savedPaths.length === 0 && pending.length === 0 && (
                  <p className="text-sm text-slate-500">Sin fotos todavía.</p>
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
                      <span>Para subir al guardar: {file.name}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onRemovePendingFile(field.id, file.name)}
                      >
                        Quitar
                      </Button>
                    </li>
                  ))}
                </ul>
                <label className="mt-2 inline-block cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50">
                  Añadir fotos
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
                  Si el bucket de fotos no está configurado, las fotos se guardan como
                  &ldquo;pendiente de subir&rdquo; y hay que volver a subirlas después.
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
