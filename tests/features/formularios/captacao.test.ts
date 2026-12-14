import { describe, expect, it } from 'vitest';
import {
  CAPTACAO_SECTIONS,
  buildCaptacaoPayload,
  emptyCaptacaoValues,
  firstInvalidCaptacaoStep,
  validateCaptacaoStep,
  type CaptacaoValues,
} from '@/features/formularios/services/captacao';

/** Captação §31: 12 seções, obrigatórios e payload aninhado. */

function validValues(): CaptacaoValues {
  const values = emptyCaptacaoValues();
  values.proprietario_nome = 'Proprietário Teste';
  values.proprietario_email = 'proprietario@teste.invalid';
  values.proprietario_whatsapp = '67 99999-0000';
  values.imovel_endereco = 'Rua de Teste, 123';
  values.imovel_cep = '79000-000';
  values.comercial_valor_pretendido = '450.000';
  values.comercial_valor_minimo_interno = '420.000';
  values.autorizacao_veracidade = true;
  values.autorizacao_comercializacao = true;
  values.autorizacao_consentimento_lgpd = true;
  return values;
}

describe('estrutura da captação', () => {
  it('tem exatamente 12 seções na ordem da especificação', () => {
    expect(CAPTACAO_SECTIONS.map((s) => s.key)).toEqual([
      'proprietario',
      'objetivo',
      'imovel',
      'caracteristicas',
      'diferenciais',
      'documentacao',
      'comercial',
      'mercado',
      'visitas',
      'marketing',
      'estrategico',
      'autorizacao',
    ]);
  });

  it('diferenciais traz os 16 itens da especificação', () => {
    const diferenciais = CAPTACAO_SECTIONS.find((s) => s.key === 'diferenciais');
    expect(diferenciais?.fields).toHaveLength(16);
  });
});

describe('validação por passo', () => {
  it('passo 1 exige nome, e-mail e WhatsApp válidos', () => {
    const values = emptyCaptacaoValues();
    const errors = validateCaptacaoStep(0, values);
    expect(errors.proprietario_nome).toBeTruthy();
    expect(errors.proprietario_email).toBeTruthy();
    expect(errors.proprietario_whatsapp).toBeTruthy();
  });

  it('CPF opcional, mas inválido bloqueia', () => {
    const values = validValues();
    expect(validateCaptacaoStep(0, values)).toEqual({});
    values.proprietario_cpf = '111.111.111-11';
    expect(validateCaptacaoStep(0, values).proprietario_cpf).toContain('CPF inválido');
    values.proprietario_cpf = '529.982.247-25';
    expect(validateCaptacaoStep(0, values)).toEqual({});
  });

  it('passo do imóvel exige endereço e CEP de 8 números', () => {
    const values = validValues();
    values.imovel_cep = '7900';
    expect(validateCaptacaoStep(2, values).imovel_cep).toContain('CEP inválido');
    values.imovel_endereco = '';
    expect(validateCaptacaoStep(2, values).imovel_endereco).toBeTruthy();
  });

  it('valor pretendido é obrigatório e maior que zero', () => {
    const values = validValues();
    values.comercial_valor_pretendido = '';
    expect(validateCaptacaoStep(6, values).comercial_valor_pretendido).toBeTruthy();
    values.comercial_valor_pretendido = '0';
    expect(validateCaptacaoStep(6, values).comercial_valor_pretendido).toBeTruthy();
  });

  it('autorizações são obrigatórias para enviar', () => {
    const values = validValues();
    values.autorizacao_consentimento_lgpd = false;
    expect(firstInvalidCaptacaoStep(values)).toBe(11);
    expect(firstInvalidCaptacaoStep(validValues())).toBe(-1);
  });
});

describe('payload da captação', () => {
  it('aninha as 12 seções com números convertidos e consent LGPD', () => {
    const now = new Date('2026-12-14T20:00:00Z');
    const payload = buildCaptacaoPayload(validValues(), [], now);
    for (const section of CAPTACAO_SECTIONS) {
      expect(payload[section.key]).toBeTypeOf('object');
    }
    expect(payload.form_slug).toBe('captacao-imoveis');
    const comercial = payload.comercial as Record<string, unknown>;
    expect(comercial.valor_pretendido).toBe(450000);
    // Valor mínimo: uso interno, marcado no payload, nunca público.
    expect(comercial.valor_minimo_interno).toBe(420000);
    const proprietario = payload.proprietario as Record<string, unknown>;
    expect(proprietario.nome).toBe('Proprietário Teste');
    expect(proprietario.cpf).toBeNull();
    expect(payload.consent).toEqual({
      accepted: true,
      version: expect.any(String),
      accepted_at: '2026-12-14T20:00:00.000Z',
    });
    // Alias lidos pela DB (019) no nível superior.
    expect(payload.valor_pretendido).toBe(450000);
    expect(payload.valor_minimo).toBe(420000);
    expect(payload.finalidade).toBe('venda');
    const autorizacao = payload.autorizacao as Record<string, unknown>;
    expect(autorizacao.lgpd_aviso_versao).toBeTruthy();
    expect(autorizacao.lgpd_consentido_em).toBe('2026-12-14T20:00:00.000Z');
  });

  it('anexos entram só como metadados', () => {
    const payload = buildCaptacaoPayload(validValues(), [
      { campo: 'fotos_imovel', nome: 'frente.jpg', tamanho_bytes: 1234, mime: 'image/jpeg' },
    ]);
    expect(payload.anexos).toEqual([
      { campo: 'fotos_imovel', nome: 'frente.jpg', tamanho_bytes: 1234, mime: 'image/jpeg' },
    ]);
  });
});
