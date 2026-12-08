import { useState } from 'react';
import { Button, Field, Input, Select } from '@/components/ui';
import type { FormFieldDefinition, FormFieldType } from '../types';
import { FORM_FIELD_TYPE_LABELS } from '../types';

/**
 * Editor de la definición de campos de un formulario (constructor admin).
 *
 * Gestiona el array de FormFieldDefinition: añadir, editar y quitar
 * campos. La clave se genera a partir de la etiqueta (slug) y se
 * garantiza única dentro del formulario; es la clave de la respuesta
 * en form_submissions.payload, así que no se regenera al editar la
 * etiqueta de un campo que ya existe (para no romper los envíos
 * recibidos: la clave solo se edita en el campo de texto dedicado).
 */

function slugify(label: string): string {
  const slug = label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || 'campo';
}

function uniqueKey(fields: FormFieldDefinition[], base: string, ignoreIndex?: number): string {
  let key = base;
  let n = 2;
  while (fields.some((f, i) => i !== ignoreIndex && f.key === key)) {
    key = `${base}_${n}`;
    n += 1;
  }
  return key;
}

const NEW_FIELD_TYPES: FormFieldType[] = ['text', 'email', 'phone', 'date', 'number', 'select', 'file'];

export function FormFieldsEditor({
  fields,
  onChange,
}: {
  fields: FormFieldDefinition[];
  onChange: (fields: FormFieldDefinition[]) => void;
}) {
  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<FormFieldType>('text');
  const [newRequired, setNewRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateField(index: number, patch: Partial<FormFieldDefinition>) {
    const next = fields.map((f, i) => (i === index ? { ...f, ...patch } : f));
    onChange(next);
  }

  function removeField(index: number) {
    onChange(fields.filter((_f, i) => i !== index));
  }

  function addField() {
    const label = newLabel.trim();
    if (!label) {
      setError('Escribe la etiqueta del campo.');
      return;
    }
    const key = uniqueKey(fields, slugify(label));
    const field: FormFieldDefinition = {
      key,
      label,
      type: newType,
      required: newRequired,
      ...(newType === 'select' ? { options: ['Opción 1'] } : {}),
    };
    onChange([...fields, field]);
    setNewLabel('');
    setNewType('text');
    setNewRequired(false);
    setError(null);
  }

  return (
    <div className="space-y-4">
      {fields.length === 0 && (
        <p className="text-sm text-slate-500">
          Todavía no hay campos. Añade al menos uno para que el formulario se pueda rellenar.
        </p>
      )}

      {fields.map((field, index) => (
        <div key={field.key} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Etiqueta">
              <Input
                value={field.label}
                onChange={(e) => updateField(index, { label: e.target.value })}
                placeholder="Nombre completo"
              />
            </Field>
            <Field label="Clave (en las respuestas)">
              <Input
                value={field.key}
                onChange={(e) => {
                  const next = slugify(e.target.value);
                  updateField(index, { key: uniqueKey(fields, next || 'campo', index) });
                }}
              />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo">
              <Select
                value={field.type}
                onChange={(e) => updateField(index, { type: e.target.value as FormFieldType })}
              >
                {NEW_FIELD_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {FORM_FIELD_TYPE_LABELS[type]}
                  </option>
                ))}
              </Select>
            </Field>
            <label className="flex items-end gap-2 pb-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={field.required}
                onChange={(e) => updateField(index, { required: e.target.checked })}
                className="h-4 w-4 accent-emerald-700"
              />
              Obligatorio
            </label>
          </div>
          {field.type === 'select' && (
            <Field
              label="Opciones (separadas por coma)"
              hint="El visitante elige una de estas opciones."
            >
              <Input
                value={(field.options ?? []).join(', ')}
                onChange={(e) =>
                  updateField(index, {
                    options: e.target.value
                      .split(',')
                      .map((o) => o.trim())
                      .filter((o) => o.length > 0),
                  })
                }
                placeholder="Casa, Apartamento, Terreno"
              />
            </Field>
          )}
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => removeField(index)}>
              Quitar campo
            </Button>
          </div>
        </div>
      ))}

      <div className="rounded-lg border border-dashed border-slate-300 p-4">
        <p className="mb-3 text-sm font-medium text-slate-700">Añadir campo</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Etiqueta">
            <Input
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Comprobante de ingresos"
            />
          </Field>
          <Field label="Tipo">
            <Select value={newType} onChange={(e) => setNewType(e.target.value as FormFieldType)}>
              {NEW_FIELD_TYPES.map((type) => (
                <option key={type} value={type}>
                  {FORM_FIELD_TYPE_LABELS[type]}
                </option>
              ))}
            </Select>
          </Field>
          <label className="flex items-end gap-2 pb-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={newRequired}
              onChange={(e) => setNewRequired(e.target.checked)}
              className="h-4 w-4 accent-emerald-700"
            />
            Obligatorio
          </label>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-xs font-medium text-red-700">
            {error}
          </p>
        )}
        <div className="mt-3">
          <Button variant="secondary" size="sm" onClick={addField}>
            Añadir campo
          </Button>
        </div>
      </div>
    </div>
  );
}
