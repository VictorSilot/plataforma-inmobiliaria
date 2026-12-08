import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Select } from '@/components/ui';
import { FINANCIAL_CATEGORY_TYPE_LABELS, type FinancialCategory } from '../types';
import { financialCategorySchema, type FinancialCategoryFormValues } from '../validation';

/**
 * Formulario inline para crear una categoría financiera, con
 * subcategoría opcional. Sin categorías por defecto en el código:
 * cada empresa define las suyas.
 */
export function CategoryForm({
  categories,
  onSubmit,
  submitting,
  submitError,
}: {
  categories: FinancialCategory[];
  onSubmit: (values: FinancialCategoryFormValues) => void | Promise<void>;
  submitting: boolean;
  submitError: string | null;
}) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FinancialCategoryFormValues>({
    resolver: zodResolver(financialCategorySchema),
    defaultValues: { name: '', type: 'expense', parent_id: null },
  });

  return (
    <form
      onSubmit={handleSubmit((values) => {
        void onSubmit(values);
        reset();
      })}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Nombre de la categoría" error={errors.name?.message}>
          <Input {...register('name')} placeholder="Alquiler recibido, Servicios…" />
        </Field>
        <Field label="Tipo" error={errors.type?.message}>
          <Select {...register('type')}>
            {Object.entries(FINANCIAL_CATEGORY_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Categoría superior (opcional)" error={errors.parent_id?.message}>
          <Select {...register('parent_id')}>
            <option value="">Sin superior</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {submitError && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {submitError}
        </p>
      )}
      <Button type="submit" loading={submitting} size="sm">
        Crear categoría
      </Button>
    </form>
  );
}
