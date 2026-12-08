import { useForm } from 'react-hook-form';
import { Button, Field, Input, Select } from '@/components/ui';
import {
  PROPERTY_PURPOSE_LABELS,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  type PropertyFilters,
  type PropertyPurpose,
  type PropertyStatus,
  type PropertyType,
} from '../types';

interface PropertyFiltersProps {
  filters: PropertyFilters;
  onChange: (filters: PropertyFilters) => void;
  onClear: () => void;
}

interface FilterForm {
  search: string;
  type: string;
  purpose: string;
  status: string;
  neighborhood: string;
  city: string;
  minValue: string;
  maxValue: string;
}

function toFilterForm(filters: PropertyFilters): FilterForm {
  return {
    search: filters.search ?? '',
    type: filters.type ?? '',
    purpose: filters.purpose ?? '',
    status: filters.status ?? '',
    neighborhood: filters.neighborhood ?? '',
    city: filters.city ?? '',
    minValue: filters.minValue !== undefined ? String(filters.minValue) : '',
    maxValue: filters.maxValue !== undefined ? String(filters.maxValue) : '',
  };
}

/** Filtros de búsqueda avanzada (tipo, barrio/ciudad, valor, estado, finalidad). */
export function PropertyFiltersForm({ filters, onChange, onClear }: PropertyFiltersProps) {
  const form = useForm<FilterForm>({ defaultValues: toFilterForm(filters) });

  function submit(values: FilterForm) {
    const min = values.minValue.trim() === '' ? undefined : Number(values.minValue);
    const max = values.maxValue.trim() === '' ? undefined : Number(values.maxValue);
    onChange({
      search: values.search.trim() || undefined,
      type: (values.type || undefined) as PropertyType | undefined,
      purpose: (values.purpose || undefined) as PropertyPurpose | undefined,
      status: (values.status || undefined) as PropertyStatus | undefined,
      neighborhood: values.neighborhood.trim() || undefined,
      city: values.city.trim() || undefined,
      minValue: min !== undefined && !Number.isNaN(min) ? min : undefined,
      maxValue: max !== undefined && !Number.isNaN(max) ? max : undefined,
    });
  }

  return (
    <form
      onSubmit={form.handleSubmit(submit)}
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
      aria-label="Filtros de inmuebles"
    >
      <Field label="Buscar por título">
        <Input placeholder="Título del inmueble…" {...form.register('search')} />
      </Field>
      <Field label="Tipo">
        <Select {...form.register('type')}>
          <option value="">Todos</option>
          {Object.entries(PROPERTY_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Finalidad">
        <Select {...form.register('purpose')}>
          <option value="">Todas</option>
          {Object.entries(PROPERTY_PURPOSE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Estado">
        <Select {...form.register('status')}>
          <option value="">Todos</option>
          {Object.entries(PROPERTY_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Barrio">
        <Input placeholder="Barrio…" {...form.register('neighborhood')} />
      </Field>
      <Field label="Ciudad">
        <Input placeholder="Ciudad…" {...form.register('city')} />
      </Field>
      <Field label="Valor mínimo (R$)">
        <Input type="number" min={0} step="0.01" placeholder="0" {...form.register('minValue')} />
      </Field>
      <Field label="Valor máximo (R$)">
        <Input type="number" min={0} step="0.01" placeholder="Sin límite" {...form.register('maxValue')} />
      </Field>
      <div className="col-span-2 flex items-end gap-2 sm:col-span-3 lg:col-span-4">
        <Button type="submit">Buscar</Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            form.reset(toFilterForm({}));
            onClear();
          }}
        >
          Limpiar filtros
        </Button>
      </div>
    </form>
  );
}
