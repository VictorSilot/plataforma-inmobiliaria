import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PropertyFiltersForm } from '@/features/inmuebles/components/PropertyFiltersForm';

describe('PropertyFiltersForm', () => {
  it('envía los filtros con los valores parseados', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onClear = vi.fn();

    render(<PropertyFiltersForm filters={{}} onChange={onChange} onClear={onClear} />);

    await user.type(screen.getByLabelText('Barrio'), 'Centro');
    await user.type(screen.getByLabelText('Valor mínimo (R$)'), '100000');
    await user.selectOptions(screen.getByLabelText('Tipo'), 'apartment');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'apartment',
        neighborhood: 'Centro',
        minValue: 100000,
      }),
    );
  });

  it('limpiar filtros restablece el formulario y avisa al padre', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onClear = vi.fn();

    render(
      <PropertyFiltersForm
        filters={{ type: 'house', city: 'Campo Grande' }}
        onChange={onChange}
        onClear={onClear}
      />,
    );

    expect(screen.getByLabelText('Ciudad')).toHaveValue('Campo Grande');
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Ciudad')).toHaveValue('');
  });
});
