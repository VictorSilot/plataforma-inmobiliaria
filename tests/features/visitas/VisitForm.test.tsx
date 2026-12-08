import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VisitForm } from '@/features/visitas/components/VisitForm';
import type { VisitOptions, VisitWithRelations } from '@/features/visitas/types';

const OPTIONS: VisitOptions = {
  properties: [{ id: '55555555-5555-4555-8555-555555555555', code: 'APT-0001', title: 'Apartamento centro', status: 'available' }],
  clients: [{ id: '44444444-4444-4555-8444-444444444444', full_name: 'María Compradora', phone: '+55 67 99999-0001' }],
  brokers: [{ id: '66666666-6666-4666-8666-666666666666', full_name: 'Carlos Corretor', creci: '012345', creci_state: 'MS' }],
};

const CONFLICTING_VISIT = {
  id: 'visit-overlap',
  company_id: 'comp-1',
  property_id: '55555555-5555-4555-8555-555555555555',
  client_id: '44444444-4444-4555-8444-444444444444',
  broker_id: '66666666-6666-4666-8666-666666666666',
  scheduled_at: '2026-12-10T10:00:00.000Z',
  duration_minutes: 60,
  status: 'scheduled',
  outcome: null,
  interest_level: null,
  proposal_value: null,
  feedback: null,
  next_action: null,
  next_action_at: null,
  created_by: 'user-ana',
  created_at: '2026-12-08T00:00:00.000Z',
  updated_at: '2026-12-08T00:00:00.000Z',
  property_code: 'APT-0001',
  property_title: 'Apartamento centro',
  property_address: 'Rua Brasil 616 · Centro',
  client_name: 'María Compradora',
  client_phone: '+55 67 99999-0001',
  broker_name: 'Carlos Corretor',
  broker_creci: '012345 · MS',
} as VisitWithRelations;

describe('VisitForm (advertencia de solapamiento, Etapa 5)', () => {
  const checkOverlap = vi.fn();
  const onSubmit = vi.fn();

  beforeEach(() => {
    checkOverlap.mockReset();
    onSubmit.mockReset();
    onSubmit.mockResolvedValue(undefined);
  });

  async function fillAndSubmit() {
    render(
      <VisitForm
        visit={null}
        options={OPTIONS}
        checkOverlap={checkOverlap}
        onSubmit={onSubmit}
        onCancel={() => undefined}
      />,
    );
    fireEvent.change(screen.getByLabelText('Fecha *'), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText('Hora *'), { target: { value: '10:30' } });
    await userEvent.click(screen.getByRole('button', { name: 'Agendar visita' }));
  }

  it('muestra la advertencia y NO agenda cuando hay solapamiento', async () => {
    checkOverlap.mockResolvedValue([CONFLICTING_VISIT]);

    await fillAndSubmit();

    expect(await screen.findByText('El corredor ya tiene una visita en ese horario')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Apartamento centro');
    expect(screen.getByRole('alert')).toHaveTextContent('María Compradora');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(checkOverlap).toHaveBeenCalledWith(
      expect.objectContaining({ broker_id: '66666666-6666-4666-8666-666666666666', duration_minutes: 60 }),
    );
  });

  it('agenda de todos modos tras confirmar la advertencia', async () => {
    checkOverlap.mockResolvedValue([CONFLICTING_VISIT]);

    await fillAndSubmit();

    await screen.findByText('El corredor ya tiene una visita en ese horario');
    await userEvent.click(screen.getByRole('button', { name: 'Agendar de todos modos' }));

    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    // La comprobación de solapamiento no se repite tras confirmar.
    expect(checkOverlap).toHaveBeenCalledTimes(1);
    const submitted = onSubmit.mock.calls[0][0] as { scheduled_at: string };
    expect(new Date(submitted.scheduled_at).getTime()).toBe(
      new Date('2026-12-10T10:30:00').getTime(),
    );
  });

  it('agenda directamente cuando no hay solapamiento', async () => {
    checkOverlap.mockResolvedValue([]);

    await fillAndSubmit();

    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('El corredor ya tiene una visita en ese horario')).not.toBeInTheDocument();
  });

  it('valida los campos obligatorios antes de comprobar solapamientos', async () => {
    checkOverlap.mockResolvedValue([]);
    render(
      <VisitForm
        visit={null}
        options={OPTIONS}
        checkOverlap={checkOverlap}
        onSubmit={onSubmit}
        onCancel={() => undefined}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Agendar visita' }));

    expect(await screen.findByText('La fecha es obligatoria.')).toBeInTheDocument();
    expect(checkOverlap).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
