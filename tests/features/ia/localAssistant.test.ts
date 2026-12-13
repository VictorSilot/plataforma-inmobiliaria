import { describe, expect, it } from 'vitest';
import { answerLocally, detectIntent, normalizeQuestion } from '../../../src/features/ia/services/localAssistant';
import type { CompanyDataSnapshot } from '../../../src/features/ia/types';

/**
 * Testes do assistente LOCAL (Etapa 14): motor determinístico que
 * responde SOMENTE a partir dos dados reais que lhe são passados. Sem provedor
 * de LLM, sem rede, sem invenções.
 */

const NOW = new Date('2026-03-05T10:00:00.000Z');

function makeSnapshot(overrides: Partial<CompanyDataSnapshot> = {}): CompanyDataSnapshot {
  return {
    companyId: 'comp-1',
    generatedAt: NOW.toISOString(),
    contactsTotal: 3,
    recentContacts: [
      { id: 'c1', fullName: 'Maria Proprietária de Teste', status: 'active', createdAt: '2026-02-01T10:00:00Z' },
      { id: 'c2', fullName: 'João Inquilino de Teste', status: 'prospect', createdAt: '2026-02-20T10:00:00Z' },
    ],
    activeRentalsCount: 1,
    availablePropertiesCount: 2,
    overdueCharges: [
      {
        id: 'ch1',
        rentalContractId: 'rc1',
        tenantName: 'João Inquilino de Teste',
        propertyLabel: 'APT-9001 — Apartamento de teste no centro',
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
        tenantName: 'João Inquilino de Teste',
        propertyLabel: 'APT-9001 — Apartamento de teste no centro',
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
        tenantName: 'João Inquilino de Teste',
        propertyLabel: 'APT-9001 — Apartamento de teste no centro',
        endDate: '2026-03-20',
        monthlyValue: 2000,
      },
    ],
    upcomingVisits: [
      {
        id: 'v1',
        scheduledAt: '2026-03-06T10:00:00.000Z',
        propertyLabel: 'APT-9001 — Apartamento de teste no centro',
        clientName: 'Comprador Teste',
        status: 'confirmed',
      },
    ],
    ...overrides,
  };
}

describe('normalizeQuestion / detectIntent', () => {
  it('normaliza acentos e maiúsculas', () => {
    expect(normalizeQuestion('Quais ALUGUÉIS vencem?')).toBe('quais alugueis vencem?');
  });

  it('detecta cada intenção do catálogo', () => {
    expect(detectIntent('Me dê um resumo da carteira')).toBe('summary');
    expect(detectIntent('Quais aluguéis vencem esta semana?')).toBe('rent_due');
    expect(detectIntent('Quais contratos vencem em breve?')).toBe('contracts_expiring');
    expect(detectIntent('Quais visitas há esta semana?')).toBe('visits');
    expect(detectIntent('Quantos clientes temos?')).toBe('clients');
    expect(detectIntent('Quais imóveis estão disponíveis?')).toBe('properties');
  });

  it('retorna unknown fora do catálogo', () => {
    expect(detectIntent('Qual é o valor de mercado do apartamento?')).toBe('unknown');
    expect(detectIntent('Redija um laudo pericial')).toBe('unknown');
    expect(detectIntent('Devo processar o inquilino?')).toBe('unknown');
  });
});

describe('answerLocally — respostas a partir de dados reais', () => {
  it('responde aluguéis vencidos com valores e datas reais do snapshot', () => {
    const answer = answerLocally('Quais aluguéis estão vencidos?', makeSnapshot(), NOW);
    expect(answer.mode).toBe('local');
    expect(answer.intent).toBe('rent_due');
    expect(answer.text).toContain('João Inquilino de Teste');
    expect(answer.text).toContain('2026-03');
    expect(answer.text).toContain('R$');
    expect(answer.text).toContain('2.000,00');
    expect(answer.text).toContain('10/03/2026');
    expect(answer.sources.length).toBeGreaterThan(0);
    expect(answer.sources.join(' ')).toContain('rent_charges');
  });

  it('resume a carteira com as contagens reais', () => {
    const answer = answerLocally('Me dê um resumo da carteira', makeSnapshot(), NOW);
    expect(answer.intent).toBe('summary');
    expect(answer.text).toContain('3');
    expect(answer.text).toContain('1');
    expect(answer.text).toContain('2');
  });

  it('lista os contratos a vencer com sua data real', () => {
    const answer = answerLocally('Quais contratos vencem em breve?', makeSnapshot(), NOW);
    expect(answer.intent).toBe('contracts_expiring');
    expect(answer.text).toContain('20/03/2026');
    expect(answer.text).toContain('João Inquilino de Teste');
  });

  it('lista as próximas visitas com data e cliente reais', () => {
    const answer = answerLocally('Quais visitas há esta semana?', makeSnapshot(), NOW);
    expect(answer.intent).toBe('visits');
    expect(answer.text).toContain('Comprador Teste');
    expect(answer.text).toContain('APT-9001');
  });
});

describe('answerLocally — não inventa dados', () => {
  it('diz que não tem o dado quando a pergunta está fora do catálogo', () => {
    const answer = answerLocally('Qual é o valor de mercado do apartamento?', makeSnapshot(), NOW);
    expect(answer.intent).toBe('unknown');
    expect(answer.text).toContain('Não tenho esse dado no sistema');
    // Nenhum valor inventado aparece na resposta.
    expect(answer.text).not.toMatch(/R\$/);
    expect(answer.text).not.toContain('350.000');
  });

  it('diz que não há aluguéis vencidos quando o snapshot está vazio', () => {
    const empty = makeSnapshot({ overdueCharges: [], upcomingCharges: [] });
    const answer = answerLocally('Quais aluguéis estão vencidos?', empty, NOW);
    expect(answer.text).toContain('Não há aluguéis vencidos');
    expect(answer.text).not.toContain('João');
  });

  it('diz que não há contratos a vencer quando não há nenhum', () => {
    const empty = makeSnapshot({ expiringContracts: [] });
    const answer = answerLocally('Quais contratos vencem em breve?', empty, NOW);
    expect(answer.text).toContain('Não há contratos de aluguel ativos que vençam');
  });

  it('diz que não há visitas quando a agenda está vazia', () => {
    const empty = makeSnapshot({ upcomingVisits: [] });
    const answer = answerLocally('Quais visitas há esta semana?', empty, NOW);
    expect(answer.text).toContain('Não há visitas programadas');
  });

  it('nunca decide: a resposta de aluguéis vencidos apenas sugere e remete a uma pessoa', () => {
    const answer = answerLocally('Quais aluguéis estão vencidos?', makeSnapshot(), NOW);
    expect(answer.suggestion).not.toBeNull();
    expect(answer.suggestion).toContain('uma pessoa');
    expect(answer.text).not.toMatch(/deve processar|processo|despejo/i);
  });
});
