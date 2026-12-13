import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PropertyFiltersForm } from '@/features/inmuebles/components/PropertyFiltersForm';

describe('PropertyFiltersForm', () => {
  it('envia os filtros com os valores interpretados', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onClear = vi.fn();

    render(<PropertyFiltersForm filters={{}} onChange={onChange} onClear={onClear} />);

    await user.type(screen.getByLabelText('Bairro'), 'Centro');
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

  it('limpar filtros redefine o formulário e avisa o pai', async () => {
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

    expect(screen.getByLabelText('Cidade')).toHaveValue('Campo Grande');
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Cidade')).toHaveValue('');
  });
});
