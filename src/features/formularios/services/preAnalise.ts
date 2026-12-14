import { z } from 'zod';
import {
  LGPD_NOTICE_VERSION,
  PUBLIC_FORM_SLUGS,
  cpfSchema,
  emailSchema,
  optionalPhoneSchema,
  parseMoneyBR,
  phoneSchema,
  type AttachmentMetadata,
} from './publicSubmit';

/**
 * Pré-análise de financiamento (§33): 6 passos, página pública em
 * /formularios/pre-analise-financiamento (sem login).
 *
 * Passos: 1 titular · 2 trabalho e renda · 3 situação financeira ·
 * 4 cônjuge (CONDICIONAL: só aparece se o titular é casado/união
 * estável ou se o cônjuge compõe a renda) · 5 imóvel pretendido ·
 * 6 resumo com simulação preliminar.
 *
 * SIMULAÇÃO PRELIMINAR — regra transparente e conservadora:
 *   renda_familiar        = renda bruta do titular + rendas
 *                           complementares + (cônjuge, quando compõe)
 *   renda_considerada     = renda_familiar (tudo que foi declarado;
 *                           nada é presumido nem arredondado para cima)
 *   compromissos_mensais  = parcelas de empréstimos + financiamentos
 *                           já existentes (titular e cônjuge)
 *   parcela_maxima        = max(0, 30% × renda_considerada
 *                                  − compromissos_mensais)
 * É apenas uma estimativa de capacidade de pagamento. NÃO é
 * aprovação de crédito, não usa taxa/prazo de nenhum banco e não
 * decide nada sobre a pessoa: a análise é sempre humana e do banco.
 */

export type PreAnaliseValue = string | boolean;
export type PreAnaliseValues = Record<string, PreAnaliseValue>;

export const PRE_ANALISE_DISCLAIMER =
  'Estimativa preliminar, não é aprovação de crédito. O valor final depende da ' +
  'análise do banco, da documentação e das condições vigentes.';

export interface PreAnaliseStep {
  key: string;
  title: string;
  fields: string[];
}

export const PRE_ANALISE_STEPS: PreAnaliseStep[] = [
  {
    key: 'titular',
    title: 'Dados do titular',
    fields: [
      'titular_nome',
      'titular_cpf',
      'titular_whatsapp',
      'titular_email',
      'titular_profissao',
      'titular_nascimento',
      'titular_estado_civil',
      'titular_conjuge_compoe_renda',
    ],
  },
  {
    key: 'trabalho_renda',
    title: 'Trabalho e renda',
    fields: [
      'trabalho_vinculo',
      'trabalho_renda_bruta',
      'trabalho_renda_complementar',
      'trabalho_renda_complementar_descricao',
      'trabalho_declara_ir',
      'trabalho_extratos_disponiveis',
      'trabalho_tempo_trabalho',
      'trabalho_fgts',
      'trabalho_dependentes',
    ],
  },
  {
    key: 'situacao_financeira',
    title: 'Situação financeira',
    fields: [
      'financeira_restricao_spc_serasa',
      'financeira_restricao_descricao',
      'financeira_dividas',
      'financeira_emprestimos_parcelas',
      'financeira_financiamentos_parcelas',
      'financeira_historico_credito',
    ],
  },
  {
    key: 'conjuge',
    title: 'Dados do cônjuge',
    fields: [
      'conjuge_nome',
      'conjuge_cpf',
      'conjuge_whatsapp',
      'conjuge_email',
      'conjuge_profissao',
      'conjuge_nascimento',
      'conjuge_vinculo',
      'conjuge_renda_bruta',
      'conjuge_renda_complementar',
      'conjuge_renda_complementar_descricao',
      'conjuge_parcelas_existentes',
    ],
  },
  {
    key: 'imovel_pretendido',
    title: 'Imóvel pretendido',
    fields: [
      'imovel_tipo',
      'imovel_condicao',
      'imovel_valor',
      'imovel_cidade',
      'imovel_entrada_disponivel',
      'imovel_escolhido',
      'imovel_observacoes',
    ],
  },
  {
    key: 'resumo',
    title: 'Resumo e simulação preliminar',
    fields: ['resumo_consentimento_lgpd'],
  },
];

const BOOLEAN_FIELDS = new Set(['titular_conjuge_compoe_renda', 'resumo_consentimento_lgpd']);

const NUMBER_FIELDS = new Set([
  'trabalho_renda_bruta',
  'trabalho_renda_complementar',
  'trabalho_dependentes',
  'financeira_emprestimos_parcelas',
  'financeira_financiamentos_parcelas',
  'conjuge_renda_bruta',
  'conjuge_renda_complementar',
  'conjuge_parcelas_existentes',
  'imovel_valor',
  'imovel_entrada_disponivel',
]);

/** Chaves que nunca ficam no rascunho local (§36). */
export const PRE_ANALISE_SENSITIVE_KEYS = ['titular_cpf', 'conjuge_cpf'];

export function emptyPreAnaliseValues(): PreAnaliseValues {
  const values: PreAnaliseValues = {};
  for (const step of PRE_ANALISE_STEPS) {
    for (const field of step.fields) {
      values[field] = BOOLEAN_FIELDS.has(field) ? false : '';
    }
  }
  values.imovel_cidade = 'Campo Grande';
  return values;
}

/**
 * O passo do cônjuge só existe quando o titular é casado ou vive em
 * união estável, ou quando declara que o cônjuge compõe a renda.
 */
export function needsSpouseStep(values: PreAnaliseValues): boolean {
  const estadoCivil = String(values.titular_estado_civil ?? '');
  return (
    estadoCivil === 'casado' ||
    estadoCivil === 'uniao_estavel' ||
    values.titular_conjuge_compoe_renda === true
  );
}

/** Índices dos passos visíveis (sem o cônjuge quando não se aplica). */
export function visiblePreAnaliseSteps(values: PreAnaliseValues): number[] {
  return PRE_ANALISE_STEPS.map((_, index) => index).filter(
    (index) => PRE_ANALISE_STEPS[index].key !== 'conjuge' || needsSpouseStep(values),
  );
}

// ---------------------------------------------------------------------------
// Simulação preliminar (regra documentada no cabeçalho)
// ---------------------------------------------------------------------------

export interface PreAnaliseSimulation {
  renda_familiar: number;
  renda_considerada: number;
  compromissos_mensais: number;
  parcela_maxima_estimada: number;
  valor_imovel: number;
  entrada_disponivel: number;
  valor_a_financiar: number;
  regra: string;
  aviso: string;
}

function money(values: PreAnaliseValues, key: string): number {
  const raw = values[key];
  return parseMoneyBR(typeof raw === 'string' ? raw : '') ?? 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function simulatePreAnalise(values: PreAnaliseValues): PreAnaliseSimulation {
  const spouse = needsSpouseStep(values);
  const rendaFamiliar =
    money(values, 'trabalho_renda_bruta') +
    money(values, 'trabalho_renda_complementar') +
    (spouse
      ? money(values, 'conjuge_renda_bruta') + money(values, 'conjuge_renda_complementar')
      : 0);
  const compromissos =
    money(values, 'financeira_emprestimos_parcelas') +
    money(values, 'financeira_financiamentos_parcelas') +
    (spouse ? money(values, 'conjuge_parcelas_existentes') : 0);
  const parcelaMaxima = Math.max(0, 0.3 * rendaFamiliar - compromissos);
  const valorImovel = money(values, 'imovel_valor');
  const entrada = money(values, 'imovel_entrada_disponivel');
  return {
    renda_familiar: round2(rendaFamiliar),
    renda_considerada: round2(rendaFamiliar),
    compromissos_mensais: round2(compromissos),
    parcela_maxima_estimada: round2(parcelaMaxima),
    valor_imovel: round2(valorImovel),
    entrada_disponivel: round2(entrada),
    valor_a_financiar: round2(Math.max(0, valorImovel - entrada)),
    regra: '30% da renda familiar declarada, menos as parcelas já existentes',
    aviso: PRE_ANALISE_DISCLAIMER,
  };
}

/**
 * Texto para compartilhar o resumo por WhatsApp. Sem CPF nem dados
 * sensíveis: só nome, valores da simulação e o aviso preliminar.
 */
export function preAnaliseWhatsAppText(values: PreAnaliseValues): string {
  const sim = simulatePreAnalise(values);
  const brl = (v: number) =>
    v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const nome = String(values.titular_nome ?? '').trim();
  return [
    'Olá! Fiz a pré-análise de financiamento no site da Mariel López Imóveis.',
    nome ? `Nome: ${nome}` : null,
    `Valor do imóvel: ${brl(sim.valor_imovel)}`,
    `Entrada disponível: ${brl(sim.entrada_disponivel)}`,
    `Renda familiar declarada: ${brl(sim.renda_familiar)}`,
    `Parcela máxima estimada: ${brl(sim.parcela_maxima_estimada)}`,
    PRE_ANALISE_DISCLAIMER,
  ]
    .filter(Boolean)
    .join('\n');
}

export function whatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

// ---------------------------------------------------------------------------
// Validação por passo (Zod)
// ---------------------------------------------------------------------------

const optionalText = (max = 300) => z.string().trim().max(max, 'Texto longo demais.');
const optionalMoney = z
  .string()
  .trim()
  .refine(
    (v) => v === '' || (parseMoneyBR(v) !== null && (parseMoneyBR(v) as number) >= 0),
    'Informe um valor válido.',
  );
const requiredMoney = (message: string) =>
  z
    .string()
    .trim()
    .min(1, message)
    .refine(
      (v) => parseMoneyBR(v) !== null && (parseMoneyBR(v) as number) > 0,
      'Informe um valor válido, maior que zero.',
    );
const optionalDate = z
  .string()
  .trim()
  .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Informe uma data válida.');

export const PRE_ANALISE_STEP_SCHEMAS: z.ZodType<PreAnaliseValues>[] = [
  // 1. Titular
  z.object({
    titular_nome: z.string().trim().min(3, 'Informe o nome completo.').max(160),
    titular_cpf: cpfSchema,
    titular_whatsapp: phoneSchema,
    titular_email: emailSchema,
    titular_profissao: optionalText(80),
    titular_nascimento: optionalDate,
    titular_estado_civil: z.string().trim().min(1, 'Informe o estado civil.'),
    titular_conjuge_compoe_renda: z.boolean(),
  }),
  // 2. Trabalho e renda
  z.object({
    trabalho_vinculo: z.string().trim().min(1, 'Informe o tipo de vínculo.'),
    trabalho_renda_bruta: requiredMoney('Informe a renda bruta mensal.'),
    trabalho_renda_complementar: optionalMoney,
    trabalho_renda_complementar_descricao: optionalText(300),
    trabalho_declara_ir: optionalText(20),
    trabalho_extratos_disponiveis: optionalText(20),
    trabalho_tempo_trabalho: optionalText(80),
    trabalho_fgts: optionalText(80),
    trabalho_dependentes: z
      .string()
      .trim()
      .refine(
        (v) => v === '' || (/^\d+$/.test(v) && Number(v) <= 30),
        'Informe a quantidade de dependentes.',
      ),
  }),
  // 3. Situação financeira
  z.object({
    financeira_restricao_spc_serasa: optionalText(20),
    financeira_restricao_descricao: optionalText(500),
    financeira_dividas: optionalText(500),
    financeira_emprestimos_parcelas: optionalMoney,
    financeira_financiamentos_parcelas: optionalMoney,
    financeira_historico_credito: optionalText(500),
  }),
  // 4. Cônjuge (condicional)
  z.object({
    conjuge_nome: z.string().trim().min(3, 'Informe o nome completo do cônjuge.').max(160),
    conjuge_cpf: cpfSchema,
    conjuge_whatsapp: optionalPhoneSchema,
    conjuge_email: z
      .string()
      .trim()
      .refine(
        (v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
        'Digite um e-mail válido.',
      ),
    conjuge_profissao: optionalText(80),
    conjuge_nascimento: optionalDate,
    conjuge_vinculo: optionalText(40),
    conjuge_renda_bruta: optionalMoney,
    conjuge_renda_complementar: optionalMoney,
    conjuge_renda_complementar_descricao: optionalText(300),
    conjuge_parcelas_existentes: optionalMoney,
  }),
  // 5. Imóvel pretendido
  z.object({
    imovel_tipo: z.string().trim().min(1, 'Informe o tipo de imóvel.'),
    imovel_condicao: optionalText(40),
    imovel_valor: requiredMoney('Informe o valor do imóvel.'),
    imovel_cidade: optionalText(80),
    imovel_entrada_disponivel: optionalMoney,
    imovel_escolhido: optionalText(300),
    imovel_observacoes: optionalText(800),
  }),
  // 6. Resumo
  z.object({
    resumo_consentimento_lgpd: z
      .boolean()
      .refine((v) => v === true, 'É preciso aceitar o aviso de privacidade (LGPD) para enviar.'),
  }),
] as unknown as z.ZodType<PreAnaliseValues>[];

/** Valida um passo; retorna mapa campo → mensagem (vazio = válido). */
export function validatePreAnaliseStep(
  step: number,
  values: PreAnaliseValues,
): Record<string, string> {
  const schema = PRE_ANALISE_STEP_SCHEMAS[step];
  if (!schema) return {};
  if (PRE_ANALISE_STEPS[step].key === 'conjuge' && !needsSpouseStep(values)) return {};
  const slice: PreAnaliseValues = {};
  for (const field of PRE_ANALISE_STEPS[step].fields) slice[field] = values[field] ?? '';
  const parsed = schema.safeParse(slice);
  if (parsed.success) return {};
  const errors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? '');
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return errors;
}

/** Primeiro passo visível inválido, ou -1. */
export function firstInvalidPreAnaliseStep(values: PreAnaliseValues): number {
  for (const step of visiblePreAnaliseSteps(values)) {
    if (Object.keys(validatePreAnaliseStep(step, values)).length > 0) return step;
  }
  return -1;
}

// ---------------------------------------------------------------------------
// Payload
// ---------------------------------------------------------------------------

const SECTION_PREFIX: Record<string, string> = {
  titular: 'titular_',
  trabalho_renda: 'trabalho_',
  situacao_financeira: 'financeira_',
  conjuge: 'conjuge_',
  imovel_pretendido: 'imovel_',
  resumo: 'resumo_',
};

/**
 * Payload da pré-análise: seções aninhadas, cônjuge null quando o
 * passo não se aplica, simulação preliminar calculada com a regra
 * documentada e consentimento LGPD com versão + timestamp.
 */
export function buildPreAnalisePayload(
  values: PreAnaliseValues,
  attachments: AttachmentMetadata[] = [],
  now: Date = new Date(),
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    form_slug: PUBLIC_FORM_SLUGS.preAnalise,
    versao: 1,
  };
  for (const step of PRE_ANALISE_STEPS) {
    if (step.key === 'resumo') continue;
    if (step.key === 'conjuge' && !needsSpouseStep(values)) {
      payload.conjuge = null;
      continue;
    }
    const sectionPayload: Record<string, unknown> = {};
    for (const field of step.fields) {
      const shortKey = field.slice(SECTION_PREFIX[step.key].length);
      const raw = values[field];
      if (BOOLEAN_FIELDS.has(field)) {
        sectionPayload[shortKey] = raw === true;
      } else if (NUMBER_FIELDS.has(field)) {
        sectionPayload[shortKey] = parseMoneyBR(typeof raw === 'string' ? raw : '');
      } else {
        const text = typeof raw === 'string' ? raw.trim() : '';
        sectionPayload[shortKey] = text === '' ? null : text;
      }
    }
    payload[step.key] = sectionPayload;
  }
  payload.simulacao_preliminar = simulatePreAnalise(values);
  payload.autorizacao = {
    consentimento_lgpd: values.resumo_consentimento_lgpd === true,
    lgpd_aviso_versao: LGPD_NOTICE_VERSION,
    lgpd_consentido_em: now.toISOString(),
  };
  // Consentimento LGPD no formato do contrato DB (obrigatório).
  payload.consent = {
    accepted: true,
    version: LGPD_NOTICE_VERSION,
    accepted_at: now.toISOString(),
  };
  // Alias do contrato DB (019): contato (titular), renda declarada
  // total do titular, compromissos, entrada e valor do imóvel no
  // nível superior; renda total dentro do objeto conjuge. A DB
  // recalcula a simulação: 30% da renda total menos compromissos.
  const sim = payload.simulacao_preliminar as PreAnaliseSimulation;
  payload.contato = payload.titular;
  payload.renda_declarada =
    money(values, 'trabalho_renda_bruta') + money(values, 'trabalho_renda_complementar');
  payload.compromissos_mensais = sim.compromissos_mensais;
  payload.entrada = sim.entrada_disponivel;
  payload.valor_imovel = sim.valor_imovel;
  payload.simulacao = sim;
  if (payload.conjuge && typeof payload.conjuge === 'object') {
    (payload.conjuge as Record<string, unknown>).renda =
      money(values, 'conjuge_renda_bruta') + money(values, 'conjuge_renda_complementar');
  }
  payload.anexos = attachments;
  return payload;
}
