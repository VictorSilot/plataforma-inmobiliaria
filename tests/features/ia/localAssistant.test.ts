import { describe, expect, it } from 'vitest';
import { answerLocally, detectIntent, normalizeQuestion } from '../../../src/features/ia/services/localAssistant';
import type { CompanyDataSnapshot } from '../../../src/features/ia/types';

/**
 * Pruebas del asistente LOCAL (Etapa 14): motor determinista que
 * responde SOLO desde los datos reales que se le pasan. Sin proveedor
 * de LLM, sin red, sin invenciones.
 */

const NOW = new Date('2026-03-05T10:00:00.000Z');

function makeSnapshot(overrides: Partial<CompanyDataSnapshot> = {}): CompanyDataSnapshot {
  return {
    companyId: 'comp-1',
    generatedAt: NOW.toISOString(),
    contactsTotal: 3,
    recentContacts: [
      { id: 'c1', fullName: 'María Propietaria de Prueba', status: 'active', createdAt: '2026-02-01T10:00:00Z' },
      { id: 'c2', fullName: 'João Inquilino de Prueba', status: 'prospect', createdAt: '2026-02-20T10:00:00Z' },
    ],
    activeRentalsCount: 1,
    availablePropertiesCount: 2,
    overdueCharges: [
      {
        id: 'ch1',
        rentalContractId: 'rc1',
        tenantName: 'João Inquilino de Prueba',
        propertyLabel: 'APT-9001 — Apartamento de prueba en el centro',
        referenceMonth: '2026-03',
        dueDate: '2026-03-10',
        expectedValue: 2000,
        paidValue: 0,
        status: 'overdue',
      },
    ],
    upcomingCharges: [
      {
        id: 'ch2',
        rentalContractId: 'rc1',
        tenantName: 'João Inquilino de Prueba',
        propertyLabel: 'APT-9001 — Apartamento de prueba en el centro',
        referenceMonth: '2026-04',
        dueDate: '2026-03-10',
        expectedValue: 2000,
        paidValue: 0,
        status: 'pending',
      },
    ],
    expiringContracts: [
      {
        id: 'rc1',
        tenantName: 'João Inquilino de Prueba',
        propertyLabel: 'APT-9001 — Apartamento de prueba en el centro',
        endDate: '2026-03-20',
        monthlyValue: 2000,
      },
    ],
    upcomingVisits: [
      {
        id: 'v1',
        scheduledAt: '2026-03-06T10:00:00.000Z',
        propertyLabel: 'APT-9001 — Apartamento de prueba en el centro',
        clientName: 'Comprador Prueba',
        status: 'confirmed',
      },
    ],
    ...overrides,
  };
}

describe('normalizeQuestion / detectIntent', () => {
  it('normaliza acentos y mayúsculas', () => {
    expect(normalizeQuestion('¿Qué ALQUILERES vencen?')).toBe('¿que alquileres vencen?');
  });

  it('detecta cada intención del catálogo', () => {
    expect(detectIntent('Dame un resumen de la cartera')).toBe('summary');
    expect(detectIntent('¿Qué alquileres vencen esta semana?')).toBe('rent_due');
    expect(detectIntent('¿Qué contratos vencen pronto?')).toBe('contracts_expiring');
    expect(detectIntent('¿Qué visitas hay esta semana?')).toBe('visits');
    expect(detectIntent('¿Cuántos clientes tenemos?')).toBe('clients');
    expect(detectIntent('¿Qué inmuebles están disponibles?')).toBe('properties');
  });

  it('devuelve unknown fuera del catálogo', () => {
    expect(detectIntent('¿Cuál es el valor de mercado del apartamento?')).toBe('unknown');
    expect(detectIntent('Redacta un laudo pericial')).toBe('unknown');
    expect(detectIntent('¿Debo demandar al inquilino?')).toBe('unknown');
  });
});

describe('answerLocally — respuestas desde datos reales', () => {
  it('responde alquileres vencidos con valores y fechas reales del snapshot', () => {
    const answer = answerLocally('¿Qué alquileres están vencidos?', makeSnapshot(), NOW);
    expect(answer.mode).toBe('local');
    expect(answer.intent).toBe('rent_due');
    expect(answer.text).toContain('João Inquilino de Prueba');
    expect(answer.text).toContain('2026-03');
    expect(answer.text).toContain('R$');
    expect(answer.text).toContain('2.000,00');
    expect(answer.text).toContain('10/03/2026');
    expect(answer.sources.length).toBeGreaterThan(0);
    expect(answer.sources.join(' ')).toContain('rent_charges');
  });

  it('resume la cartera con los conteos reales', () => {
    const answer = answerLocally('Dame un resumen de la cartera', makeSnapshot(), NOW);
    expect(answer.intent).toBe('summary');
    expect(answer.text).toContain('3');
    expect(answer.text).toContain('1');
    expect(answer.text).toContain('2');
  });

  it('lista los contratos por vencer con su fecha real', () => {
    const answer = answerLocally('¿Qué contratos vencen pronto?', makeSnapshot(), NOW);
    expect(answer.intent).toBe('contracts_expiring');
    expect(answer.text).toContain('20/03/2026');
    expect(answer.text).toContain('João Inquilino de Prueba');
  });

  it('lista las próximas visitas con fecha y cliente reales', () => {
    const answer = answerLocally('¿Qué visitas hay esta semana?', makeSnapshot(), NOW);
    expect(answer.intent).toBe('visits');
    expect(answer.text).toContain('Comprador Prueba');
    expect(answer.text).toContain('APT-9001');
  });
});

describe('answerLocally — no inventa datos', () => {
  it('dice que no tiene el dato cuando la pregunta está fuera del catálogo', () => {
    const answer = answerLocally('¿Cuál es el valor de mercado del apartamento?', makeSnapshot(), NOW);
    expect(answer.intent).toBe('unknown');
    expect(answer.text).toContain('No tengo ese dato en el sistema');
    // No aparece ningún valor inventado en la respuesta.
    expect(answer.text).not.toMatch(/R\$/);
    expect(answer.text).not.toContain('350.000');
  });

  it('dice que no hay alquileres vencidos cuando el snapshot está vacío', () => {
    const empty = makeSnapshot({ overdueCharges: [], upcomingCharges: [] });
    const answer = answerLocally('¿Qué alquileres están vencidos?', empty, NOW);
    expect(answer.text).toContain('No hay alquileres vencidos');
    expect(answer.text).not.toContain('João');
  });

  it('dice que no hay contratos por vencer cuando no hay ninguno', () => {
    const empty = makeSnapshot({ expiringContracts: [] });
    const answer = answerLocally('¿Qué contratos vencen pronto?', empty, NOW);
    expect(answer.text).toContain('No hay contratos de alquiler activos que venzan');
  });

  it('dice que no hay visitas cuando la agenda está vacía', () => {
    const empty = makeSnapshot({ upcomingVisits: [] });
    const answer = answerLocally('¿Qué visitas hay esta semana?', empty, NOW);
    expect(answer.text).toContain('No hay visitas programadas');
  });

  it('nunca decide: la respuesta de alquileres vencidos solo sugiere y remite a una persona', () => {
    const answer = answerLocally('¿Qué alquileres están vencidos?', makeSnapshot(), NOW);
    expect(answer.suggestion).not.toBeNull();
    expect(answer.suggestion).toContain('una persona');
    expect(answer.text).not.toMatch(/debes demandar|demanda|desalojo/i);
  });
});
