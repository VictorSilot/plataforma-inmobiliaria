import { z } from 'zod';
import {
  LGPD_NOTICE_VERSION,
  PUBLIC_FORM_SLUGS,
  emailSchema,
  onlyDigits,
  optionalCpfSchema,
  optionalPhoneSchema,
  parseMoneyBR,
  phoneSchema,
  type AttachmentMetadata,
} from './publicSubmit';

/**
 * Captação de imóveis (§31): 12 seções exatas, página pública por
 * passos em /formularios/captacao-imoveis (sem login).
 *
 * Os valores do formulário são um registro plano (`proprietario_nome`,
 * `comercial_valor_pretendido`, ...) para facilitar validação por
 * passo, rascunho local e erros por campo. O payload enviado à DB é
 * aninhado por seção (buildCaptacaoPayload), com números já
 * convertidos e vazios como null.
 *
 * Obrigatórios (referência funcional confirmada): nome, e-mail,
 * WhatsApp principal, endereço do imóvel, CEP e valor pretendido,
 * além das três autorizações da seção 12. O CPF é opcional aqui,
 * mas quando informado é validado pelos dígitos verificadores.
 *
 * VALOR MÍNIMO: campo de USO INTERNO. Ele viaja no payload (lido só
 * por usuários autenticados, via RLS) marcado como
 * `valor_minimo_interno`, é rotulado "Uso interno" na página e NUNCA
 * aparece em tela pública de sucesso, link ou compartilhamento.
 */

export type CaptacaoValue = string | boolean;
export type CaptacaoValues = Record<string, CaptacaoValue>;

export interface CaptacaoSection {
  /** Chave da seção no payload. */
  key: string;
  /** Título numerado exibido na página. */
  title: string;
  /** Chaves planas dos campos da seção (prefixo = seção). */
  fields: string[];
}

export const CAPTACAO_SECTIONS: CaptacaoSection[] = [
  {
    key: 'proprietario',
    title: 'Dados do proprietário',
    fields: [
      'proprietario_nome',
      'proprietario_cpf',
      'proprietario_rg',
      'proprietario_nascimento',
      'proprietario_estado_civil',
      'proprietario_profissao',
      'proprietario_email',
      'proprietario_whatsapp',
      'proprietario_whatsapp_alternativo',
      'proprietario_endereco',
      'proprietario_relacao_imovel',
      'proprietario_responsavel_decisao',
    ],
  },
  {
    key: 'objetivo',
    title: 'Objetivo',
    fields: ['objetivo_tipo', 'objetivo_motivo', 'objetivo_urgencia'],
  },
  {
    key: 'imovel',
    title: 'Dados do imóvel',
    fields: [
      'imovel_endereco',
      'imovel_cep',
      'imovel_bairro',
      'imovel_cidade',
      'imovel_uf',
      'imovel_tipo',
      'imovel_conservacao',
      'imovel_ano_construcao',
      'imovel_area_total',
      'imovel_area_construida',
      'imovel_area_util',
    ],
  },
  {
    key: 'caracteristicas',
    title: 'Características',
    fields: [
      'caracteristicas_dormitorios',
      'caracteristicas_suites',
      'caracteristicas_banheiros',
      'caracteristicas_lavabos',
      'caracteristicas_salas',
      'caracteristicas_escritorios',
      'caracteristicas_garagens',
      'caracteristicas_garagem_tipo',
      'caracteristicas_cozinha',
    ],
  },
  {
    key: 'diferenciais',
    title: 'Diferenciais',
    fields: [
      'diferenciais_piscina',
      'diferenciais_espaco_gourmet',
      'diferenciais_churrasqueira',
      'diferenciais_energia_solar',
      'diferenciais_poco',
      'diferenciais_academia',
      'diferenciais_playground',
      'diferenciais_salao_festas',
      'diferenciais_elevador',
      'diferenciais_portaria',
      'diferenciais_cameras',
      'diferenciais_cerca_eletrica',
      'diferenciais_ar_condicionado',
      'diferenciais_moveis_planejados',
      'diferenciais_fibra_otica',
      'diferenciais_vista',
    ],
  },
  {
    key: 'documentacao',
    title: 'Documentação',
    fields: [
      'documentacao_escritura',
      'documentacao_registro',
      'documentacao_matricula',
      'documentacao_dividas',
      'documentacao_dividas_descricao',
    ],
  },
  {
    key: 'comercial',
    title: 'Condições comerciais',
    fields: [
      'comercial_valor_pretendido',
      'comercial_valor_minimo_interno',
      'comercial_aceita_negociacao',
      'comercial_aceita_financiamento',
      'comercial_aceita_fgts',
      'comercial_aceita_permuta',
    ],
  },
  {
    key: 'mercado',
    title: 'Situação no mercado',
    fields: [
      'mercado_anunciado_outras',
      'mercado_exclusividade',
      'mercado_quantidade_imobiliarias',
      'mercado_exclusividade_vigencia',
    ],
  },
  {
    key: 'visitas',
    title: 'Visitas',
    fields: ['visitas_agendamento', 'visitas_horarios', 'visitas_ocupacao'],
  },
  {
    key: 'marketing',
    title: 'Marketing',
    fields: [
      'marketing_fotos_disponiveis',
      'marketing_videos_disponiveis',
      'marketing_planta_disponivel',
      'marketing_autoriza_imagens',
    ],
  },
  {
    key: 'estrategico',
    title: 'Informações estratégicas',
    fields: ['estrategico_o_que_gosta', 'estrategico_diferencial', 'estrategico_motivos_compra'],
  },
  {
    key: 'autorizacao',
    title: 'Autorização',
    fields: [
      'autorizacao_veracidade',
      'autorizacao_comercializacao',
      'autorizacao_consentimento_lgpd',
    ],
  },
];

/** Campos booleanos (checkboxes): diferenciais, aceites e autorizações. */
const BOOLEAN_FIELDS = new Set<string>([
  ...CAPTACAO_SECTIONS.find((s) => s.key === 'diferenciais')!.fields,
  'comercial_aceita_negociacao',
  'comercial_aceita_financiamento',
  'comercial_aceita_fgts',
  'comercial_aceita_permuta',
  'marketing_autoriza_imagens',
  'autorizacao_veracidade',
  'autorizacao_comercializacao',
  'autorizacao_consentimento_lgpd',
]);

/** Campos numéricos no payload (áreas, contagens, valores, ano). */
const NUMBER_FIELDS = new Set<string>([
  'imovel_ano_construcao',
  'imovel_area_total',
  'imovel_area_construida',
  'imovel_area_util',
  'caracteristicas_dormitorios',
  'caracteristicas_suites',
  'caracteristicas_banheiros',
  'caracteristicas_lavabos',
  'caracteristicas_salas',
  'caracteristicas_escritorios',
  'caracteristicas_garagens',
  'comercial_valor_pretendido',
  'comercial_valor_minimo_interno',
  'mercado_quantidade_imobiliarias',
]);

/** Chaves que nunca ficam no rascunho local (§36). */
export const CAPTACAO_SENSITIVE_KEYS = ['proprietario_cpf', 'proprietario_rg'];

export function emptyCaptacaoValues(): CaptacaoValues {
  const values: CaptacaoValues = {};
  for (const section of CAPTACAO_SECTIONS) {
    for (const field of section.fields) {
      values[field] = BOOLEAN_FIELDS.has(field) ? false : '';
    }
  }
  values.imovel_cidade = 'Campo Grande';
  values.imovel_uf = 'MS';
  return values;
}

// ---------------------------------------------------------------------------
// Validação por passo (Zod)
// ---------------------------------------------------------------------------

const optionalText = (max = 300) => z.string().trim().max(max, 'Texto longo demais.');
const optionalNumberText = z
  .string()
  .trim()
  .refine(
    (v) => v === '' || (parseMoneyBR(v) !== null && (parseMoneyBR(v) as number) >= 0),
    'Informe um número válido (maior ou igual a zero).',
  );
const requiredMoney = z
  .string()
  .trim()
  .min(1, 'Informe o valor pretendido.')
  .refine(
    (v) => parseMoneyBR(v) !== null && (parseMoneyBR(v) as number) > 0,
    'Informe um valor válido, maior que zero.',
  );
const optionalMoney = z
  .string()
  .trim()
  .refine(
    (v) => v === '' || (parseMoneyBR(v) !== null && (parseMoneyBR(v) as number) >= 0),
    'Informe um valor válido.',
  );
const requiredCheckbox = (message: string) =>
  z.boolean().refine((v) => v === true, message);

/** Esquema de cada seção, na mesma ordem de CAPTACAO_SECTIONS. */
export const CAPTACAO_STEP_SCHEMAS: z.ZodType<CaptacaoValues>[] = [
  // 1. Proprietário
  z.object({
    proprietario_nome: z.string().trim().min(3, 'Informe o nome completo.').max(160),
    proprietario_cpf: optionalCpfSchema,
    proprietario_rg: optionalText(30),
    proprietario_nascimento: z
      .string()
      .trim()
      .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Informe uma data válida.'),
    proprietario_estado_civil: optionalText(40),
    proprietario_profissao: optionalText(80),
    proprietario_email: emailSchema,
    proprietario_whatsapp: phoneSchema,
    proprietario_whatsapp_alternativo: optionalPhoneSchema,
    proprietario_endereco: optionalText(300),
    proprietario_relacao_imovel: optionalText(60),
    proprietario_responsavel_decisao: optionalText(60),
  }),
  // 2. Objetivo
  z.object({
    objetivo_tipo: optionalText(40),
    objetivo_motivo: optionalText(500),
    objetivo_urgencia: optionalText(40),
  }),
  // 3. Imóvel
  z.object({
    imovel_endereco: z.string().trim().min(5, 'Informe o endereço do imóvel.').max(300),
    imovel_cep: z
      .string()
      .trim()
      .min(1, 'Informe o CEP.')
      .refine((v) => onlyDigits(v).length === 8, 'CEP inválido: são 8 números (ex.: 79000-000).'),
    imovel_bairro: optionalText(80),
    imovel_cidade: optionalText(80),
    imovel_uf: z
      .string()
      .trim()
      .refine((v) => v === '' || /^[A-Za-z]{2}$/.test(v), 'UF com 2 letras (ex.: MS).'),
    imovel_tipo: optionalText(40),
    imovel_conservacao: optionalText(40),
    imovel_ano_construcao: z
      .string()
      .trim()
      .refine((v) => {
        if (v === '') return true;
        const year = Number(v);
        return /^\d{4}$/.test(v) && year >= 1800 && year <= new Date().getFullYear() + 5;
      }, 'Informe o ano com 4 números (ex.: 2015).'),
    imovel_area_total: optionalNumberText,
    imovel_area_construida: optionalNumberText,
    imovel_area_util: optionalNumberText,
  }),
  // 4. Características
  z.object({
    caracteristicas_dormitorios: optionalNumberText,
    caracteristicas_suites: optionalNumberText,
    caracteristicas_banheiros: optionalNumberText,
    caracteristicas_lavabos: optionalNumberText,
    caracteristicas_salas: optionalNumberText,
    caracteristicas_escritorios: optionalNumberText,
    caracteristicas_garagens: optionalNumberText,
    caracteristicas_garagem_tipo: optionalText(40),
    caracteristicas_cozinha: optionalText(60),
  }),
  // 5. Diferenciais (checkboxes, sem obrigatórios)
  z.object(
    Object.fromEntries(
      CAPTACAO_SECTIONS[4].fields.map((field) => [field, z.boolean()]),
    ) as Record<string, z.ZodBoolean>,
  ),
  // 6. Documentação
  z.object({
    documentacao_escritura: optionalText(20),
    documentacao_registro: optionalText(20),
    documentacao_matricula: optionalText(60),
    documentacao_dividas: optionalText(20),
    documentacao_dividas_descricao: optionalText(500),
  }),
  // 7. Comercial
  z.object({
    comercial_valor_pretendido: requiredMoney,
    comercial_valor_minimo_interno: optionalMoney,
    comercial_aceita_negociacao: z.boolean(),
    comercial_aceita_financiamento: z.boolean(),
    comercial_aceita_fgts: z.boolean(),
    comercial_aceita_permuta: z.boolean(),
  }),
  // 8. Mercado
  z.object({
    mercado_anunciado_outras: optionalText(20),
    mercado_exclusividade: optionalText(20),
    mercado_quantidade_imobiliarias: optionalNumberText,
    mercado_exclusividade_vigencia: optionalText(80),
  }),
  // 9. Visitas
  z.object({
    visitas_agendamento: optionalText(60),
    visitas_horarios: optionalText(200),
    visitas_ocupacao: optionalText(40),
  }),
  // 10. Marketing
  z.object({
    marketing_fotos_disponiveis: optionalText(20),
    marketing_videos_disponiveis: optionalText(20),
    marketing_planta_disponivel: optionalText(20),
    marketing_autoriza_imagens: z.boolean(),
  }),
  // 11. Estratégicas
  z.object({
    estrategico_o_que_gosta: optionalText(800),
    estrategico_diferencial: optionalText(800),
    estrategico_motivos_compra: optionalText(800),
  }),
  // 12. Autorização
  z.object({
    autorizacao_veracidade: requiredCheckbox(
      'Confirme que as informações são verdadeiras para enviar.',
    ),
    autorizacao_comercializacao: requiredCheckbox(
      'Autorize a comercialização do imóvel para enviar.',
    ),
    autorizacao_consentimento_lgpd: requiredCheckbox(
      'É preciso aceitar o aviso de privacidade (LGPD) para enviar.',
    ),
  }),
] as unknown as z.ZodType<CaptacaoValues>[];

/**
 * Valida um passo (0–11). Retorna mapa campo → mensagem; vazio =
 * passo válido. Usado ao avançar e ao enviar (todos os passos).
 */
export function validateCaptacaoStep(
  step: number,
  values: CaptacaoValues,
): Record<string, string> {
  const schema = CAPTACAO_STEP_SCHEMAS[step];
  if (!schema) return {};
  const section = CAPTACAO_SECTIONS[step];
  const slice: CaptacaoValues = {};
  for (const field of section.fields) slice[field] = values[field] ?? '';
  const parsed = schema.safeParse(slice);
  if (parsed.success) return {};
  const errors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? '');
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return errors;
}

/** Primeiro passo inválido (para voltar a ele no envio), ou -1. */
export function firstInvalidCaptacaoStep(values: CaptacaoValues): number {
  for (let step = 0; step < CAPTACAO_SECTIONS.length; step += 1) {
    if (Object.keys(validateCaptacaoStep(step, values)).length > 0) return step;
  }
  return -1;
}

// ---------------------------------------------------------------------------
// Payload (12 seções aninhadas)
// ---------------------------------------------------------------------------

/**
 * Monta o payload da captação: uma chave por seção (12), números
 * convertidos, textos aparados, vazios como null. O consentimento
 * LGPD carrega a versão do aviso e o timestamp do aceite. Os anexos
 * entram só como metadados (ver publicSubmit.ts).
 */
export function buildCaptacaoPayload(
  values: CaptacaoValues,
  attachments: AttachmentMetadata[] = [],
  now: Date = new Date(),
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    form_slug: PUBLIC_FORM_SLUGS.captacao,
    versao: 1,
  };
  for (const section of CAPTACAO_SECTIONS) {
    const sectionPayload: Record<string, unknown> = {};
    for (const field of section.fields) {
      const shortKey = field.slice(section.key.length + 1);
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
    payload[section.key] = sectionPayload;
  }
  const autorizacao = payload.autorizacao as Record<string, unknown>;
  autorizacao.lgpd_aviso_versao = LGPD_NOTICE_VERSION;
  autorizacao.lgpd_consentido_em = now.toISOString();
  // Consentimento LGPD no formato do contrato DB (obrigatório).
  payload.consent = {
    accepted: true,
    version: LGPD_NOTICE_VERSION,
    accepted_at: now.toISOString(),
  };
  // Alias do contrato DB (019): a função lê valor_pretendido,
  // valor_minimo (interno em capture_intakes, nunca público) e
  // finalidade no nível superior / objeto imovel.
  const comercial = payload.comercial as Record<string, unknown>;
  payload.valor_pretendido = comercial.valor_pretendido;
  payload.valor_minimo = comercial.valor_minimo_interno;
  const objetivoTipo = String(values.objetivo_tipo ?? '');
  payload.finalidade =
    objetivoTipo === 'alugar'
      ? 'locacao'
      : objetivoTipo === 'ambos'
        ? 'venda_e_locacao'
        : objetivoTipo === 'avaliar'
          ? 'avaliacao'
          : 'venda';
  payload.anexos = attachments;
  return payload;
}
