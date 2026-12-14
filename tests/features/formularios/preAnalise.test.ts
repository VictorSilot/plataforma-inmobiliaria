import { describe, expect, it } from 'vitest';
import {
  PRE_ANALISE_DISCLAIMER,
  buildPreAnalisePayload,
  emptyPreAnaliseValues,
  firstInvalidPreAnaliseStep,
  needsSpouseStep,
  preAnaliseWhatsAppText,
  simulatePreAnalise,
  validatePreAnaliseStep,
  visiblePreAnaliseSteps,
  type PreAnaliseValues,
} from '@/features/formularios/services/preAnalise';

/** Pré-análise §33: cônjuge condicional e simulação preliminar. */

function baseValues(): PreAnaliseValues {
  const values = emptyPreAnaliseValues();
  values.titular_nome = 'Titular Teste';
  values.titular_cpf = '529.982.247-25';
  values.titular_whatsapp = '67 99999-0000';
  values.titular_email = 'titular@teste.invalid';
  values.titular_estado_civil = 'solteiro';
  values.trabalho_vinculo = 'clt';
  values.trabalho_renda_bruta = '10.000';
  values.imovel_tipo = 'casa';
  values.imovel_valor = '350.000';
  values.imovel_entrada_disponivel = '70.000';
  values.resumo_consentimento_lgpd = true;
  return values;
}

describe('passo do cônjuge condicional', () => {
  it('solteiro sem compor renda: 5 passos visíveis, sem cônjuge', () => {
    const values = baseValues();
    expect(needsSpouseStep(values)).toBe(false);
    expect(visiblePreAnaliseSteps(values)).toEqual([0, 1, 2, 4, 5]);
    expect(firstInvalidPreAnaliseStep(values)).toBe(-1);
  });

  it('casado ou união estável: cônjuge aparece e é validado', () => {
    const values = baseValues();
    values.titular_estado_civil = 'casado';
    expect(needsSpouseStep(values)).toBe(true);
    expect(visiblePreAnaliseSteps(values)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(firstInvalidPreAnaliseStep(values)).toBe(3);
    expect(validatePreAnaliseStep(3, values).conjuge_nome).toBeTruthy();

    values.titular_estado_civil = 'uniao_estavel';
    expect(needsSpouseStep(values)).toBe(true);
  });

  it('compõe renda mesmo solteiro: cônjuge aparece', () => {
    const values = baseValues();
    values.titular_conjuge_compoe_renda = true;
    expect(needsSpouseStep(values)).toBe(true);
  });
});

describe('simulação preliminar (30% menos compromissos)', () => {
  it('sem cônjuge: 30% da renda menos parcelas existentes', () => {
    const values = baseValues();
    values.trabalho_renda_complementar = '2.000';
    values.financeira_emprestimos_parcelas = '500';
    values.financeira_financiamentos_parcelas = '1.000';
    const sim = simulatePreAnalise(values);
    expect(sim.renda_familiar).toBe(12000);
    expect(sim.renda_considerada).toBe(12000);
    expect(sim.compromissos_mensais).toBe(1500);
    expect(sim.parcela_maxima_estimada).toBe(2100); // 3600 − 1500
    expect(sim.valor_a_financiar).toBe(280000);
    expect(sim.aviso).toBe(PRE_ANALISE_DISCLAIMER);
    expect(sim.aviso).toContain('não é aprovação de crédito');
  });

  it('com cônjuge: soma rendas e parcelas dos dois', () => {
    const values = baseValues();
    values.titular_estado_civil = 'casado';
    values.conjuge_renda_bruta = '5.000';
    values.conjuge_parcelas_existentes = '300';
    const sim = simulatePreAnalise(values);
    expect(sim.renda_familiar).toBe(15000);
    expect(sim.compromissos_mensais).toBe(300);
    expect(sim.parcela_maxima_estimada).toBe(4200); // 4500 − 300
  });

  it('nunca fica negativa nem inventa aprovação', () => {
    const values = baseValues();
    values.trabalho_renda_bruta = '1.000';
    values.financeira_emprestimos_parcelas = '900';
    const sim = simulatePreAnalise(values);
    expect(sim.parcela_maxima_estimada).toBe(0);
    expect(sim.regra).toContain('30%');
  });
});

describe('payload e compartilhamento', () => {
  it('cônjuge null quando não se aplica; consent LGPD presente', () => {
    const now = new Date('2026-12-14T20:00:00Z');
    const payload = buildPreAnalisePayload(baseValues(), [], now);
    expect(payload.form_slug).toBe('pre-analise-financiamento');
    expect(payload.conjuge).toBeNull();
    expect(payload.consent).toEqual({
      accepted: true,
      version: expect.any(String),
      accepted_at: '2026-12-14T20:00:00.000Z',
    });
    const sim = payload.simulacao_preliminar as Record<string, unknown>;
    expect(sim.parcela_maxima_estimada).toBe(3000);
    // Alias lidos pela DB (019).
    expect((payload.contato as Record<string, unknown>).nome).toBe('Titular Teste');
    expect(payload.renda_declarada).toBe(10000);
    expect(payload.compromissos_mensais).toBe(0);
    expect(payload.entrada).toBe(70000);
    expect(payload.valor_imovel).toBe(350000);
  });

  it('texto de WhatsApp não expõe CPF e traz o aviso', () => {
    const text = preAnaliseWhatsAppText(baseValues());
    expect(text).not.toContain('529');
    expect(text).toContain('Titular Teste');
    expect(text).toContain('não é aprovação de crédito');
  });

  it('CPF do titular inválido bloqueia o passo 1', () => {
    const values = baseValues();
    values.titular_cpf = '529.982.247-24';
    expect(validatePreAnaliseStep(0, values).titular_cpf).toContain('CPF inválido');
  });
});
