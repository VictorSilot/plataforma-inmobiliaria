import { describe, expect, it } from 'vitest';
import {
  combineDateTime,
  isoToDatePart,
  isoToTimePart,
  visitResultSchema,
  visitScheduleSchema,
} from '@/features/visitas/validation';

describe('visitScheduleSchema (agendamento, Etapa 5)', () => {
  const valid = {
    property_id: '55555555-5555-4555-8555-555555555555',
    client_id: '44444444-4444-4555-8444-444444444444',
    broker_id: '66666666-6666-4666-8666-666666666666',
    date: '2026-12-10',
    time: '10:00',
    duration_minutes: 60,
    status: 'scheduled',
  };

  it('aceita um agendamento válido', () => {
    expect(visitScheduleSchema.safeParse(valid).success).toBe(true);
  });

  it('exige imóvel, cliente e corretor', () => {
    for (const field of ['property_id', 'client_id', 'broker_id'] as const) {
      const parsed = visitScheduleSchema.safeParse({ ...valid, [field]: '' });
      expect(parsed.success).toBe(false);
    }
  });

  it('exige data e hora com formato', () => {
    expect(visitScheduleSchema.safeParse({ ...valid, date: '10/12/2026' }).success).toBe(false);
    expect(visitScheduleSchema.safeParse({ ...valid, time: '10h' }).success).toBe(false);
  });

  it('rejeita duração zero ou maior que 8 horas', () => {
    expect(visitScheduleSchema.safeParse({ ...valid, duration_minutes: 0 }).success).toBe(false);
    expect(visitScheduleSchema.safeParse({ ...valid, duration_minutes: 481 }).success).toBe(false);
    expect(visitScheduleSchema.safeParse({ ...valid, duration_minutes: 480 }).success).toBe(true);
  });

  it('exige a duração e o status (o formulário fornece 60 minutos e «agendada» por padrão)', () => {
    const withoutDuration = visitScheduleSchema.safeParse({
      property_id: valid.property_id,
      client_id: valid.client_id,
      broker_id: valid.broker_id,
      date: valid.date,
      time: valid.time,
      status: 'scheduled',
    });
    expect(withoutDuration.success).toBe(false);

    const withoutStatus = visitScheduleSchema.safeParse({
      property_id: valid.property_id,
      client_id: valid.client_id,
      broker_id: valid.broker_id,
      date: valid.date,
      time: valid.time,
      duration_minutes: 60,
    });
    expect(withoutStatus.success).toBe(false);
  });
});

describe('combineDateTime / isoToDatePart / isoToTimePart', () => {
  it('combina data e hora locais em um ISO', () => {
    const iso = combineDateTime('2026-12-10', '10:00');
    expect(new Date(iso).getTime()).toBe(new Date('2026-12-10T10:00:00').getTime());
  });

  it('decompõe um ISO em data e hora locais', () => {
    const iso = combineDateTime('2026-12-10', '15:30');
    expect(isoToDatePart(iso)).toBe('2026-12-10');
    expect(isoToTimePart(iso)).toBe('15:30');
  });
});

describe('visitResultSchema (resultado de visita, Etapa 5)', () => {
  it('aceita um resultado de interessado com proposta', () => {
    const parsed = visitResultSchema.safeParse({
      outcome: 'proposal',
      interest_level: 'high',
      proposal_value: 340000,
      feedback: 'Quer fazer uma proposta.',
      next_action: 'Enviar proposta por escrito',
      next_action_at: '2026-12-12T09:00',
    });
    expect(parsed.success).toBe(true);
  });

  it('exige o motivo quando o cliente é descartado', () => {
    const withoutReason = visitResultSchema.safeParse({
      outcome: 'not_interested',
      feedback: '   ',
    });
    expect(withoutReason.success).toBe(false);
    if (!withoutReason.success) {
      expect(withoutReason.error.issues[0]?.path).toEqual(['feedback']);
    }

    const withReason = visitResultSchema.safeParse({
      outcome: 'not_interested',
      feedback: 'O valor está acima do orçamento dele.',
    });
    expect(withReason.success).toBe(true);
  });

  it('permite registrar o resultado sem proposta nem próxima ação', () => {
    const parsed = visitResultSchema.safeParse({ outcome: 'undecided' });
    expect(parsed.success).toBe(true);
  });

  it('rejeita uma proposta negativa', () => {
    const parsed = visitResultSchema.safeParse({ outcome: 'proposal', proposal_value: -100 });
    expect(parsed.success).toBe(false);
  });
});
