import { useState } from 'react';
import { Alert, Button, Card, CardBody } from '@/components/ui';
import { formatBRL } from '@/lib/utils';
import {
  AttachmentField,
  HoneypotField,
  PublicFormShell,
  PublicFormSuccess,
  PublicFormUnavailable,
  PublicStepFields,
  PublicStepNav,
  usePublicFormDraft,
  type PublicFieldDef,
} from '../components/publicFormUi';
import { usePublicSlugForm, useSubmitPublicSlugForm } from '../hooks';
import {
  PRE_ANALISE_DISCLAIMER,
  PRE_ANALISE_SENSITIVE_KEYS,
  PRE_ANALISE_STEPS,
  buildPreAnalisePayload,
  emptyPreAnaliseValues,
  firstInvalidPreAnaliseStep,
  needsSpouseStep,
  preAnaliseWhatsAppText,
  simulatePreAnalise,
  validatePreAnaliseStep,
  visiblePreAnaliseSteps,
  whatsAppShareUrl,
  type PreAnaliseValues,
} from '../services/preAnalise';
import {
  LGPD_NOTICE_TEXT,
  PUBLIC_FORM_SLUGS,
  attachmentMetadata,
  draftScopeForLink,
} from '../services/publicSubmit';

/**
 * Pré-análise de financiamento (§33): página pública em 6 passos em
 * /formularios/pre-analise-financiamento (sem login) e pelo enlace
 * único por cliente /formularios/link/:token.
 *
 * O passo do cônjuge só aparece quando o titular é casado/união
 * estável ou o cônjuge compõe a renda. O resumo mostra a simulação
 * preliminar (30% da renda familiar declarada menos parcelas
 * existentes) com o aviso claro de que não é aprovação de crédito, e
 * permite compartilhar o resumo por WhatsApp (sem CPF). Progresso
 * guardado no aparelho (sem CPF), honeypot e rascunho conservado se
 * o envio falhar.
 */

const SIM_NAO = [
  { value: 'sim', label: 'Sim' },
  { value: 'nao', label: 'Não' },
];
const ESTADO_CIVIL = [
  { value: 'solteiro', label: 'Solteiro(a)' },
  { value: 'casado', label: 'Casado(a)' },
  { value: 'uniao_estavel', label: 'União estável' },
  { value: 'divorciado', label: 'Divorciado(a)' },
  { value: 'viuvo', label: 'Viúvo(a)' },
];
const VINCULO = [
  { value: 'clt', label: 'CLT (carteira assinada)' },
  { value: 'autonomo', label: 'Autônomo(a)' },
  { value: 'empresario', label: 'Empresário(a) / MEI' },
  { value: 'funcionario_publico', label: 'Funcionário(a) público(a)' },
  { value: 'aposentado', label: 'Aposentado(a) / pensionista' },
  { value: 'outro', label: 'Outro' },
];

const STEP_FIELDS: PublicFieldDef[][] = [
  // 1. Titular
  [
    { key: 'titular_nome', label: 'Nome completo', type: 'text', required: true, wide: true },
    { key: 'titular_cpf', label: 'CPF', type: 'text', required: true, placeholder: '000.000.000-00', hint: 'Não fica salvo neste aparelho.' },
    { key: 'titular_whatsapp', label: 'Telefone / WhatsApp', type: 'tel', required: true, placeholder: '67 99999-9999' },
    { key: 'titular_email', label: 'E-mail', type: 'email', required: true },
    { key: 'titular_profissao', label: 'Profissão', type: 'text' },
    { key: 'titular_nascimento', label: 'Data de nascimento', type: 'date' },
    { key: 'titular_estado_civil', label: 'Estado civil', type: 'select', required: true, options: ESTADO_CIVIL },
    {
      key: 'titular_conjuge_compoe_renda',
      label: 'Meu cônjuge/companheiro(a) vai compor a renda',
      type: 'checkbox',
      wide: true,
    },
  ],
  // 2. Trabalho e renda
  [
    { key: 'trabalho_vinculo', label: 'Tipo de vínculo', type: 'select', required: true, options: VINCULO },
    { key: 'trabalho_renda_bruta', label: 'Renda bruta mensal (R$)', type: 'money', required: true, placeholder: 'Ex.: 6.500' },
    { key: 'trabalho_renda_complementar', label: 'Renda complementar mensal (R$)', type: 'money' },
    { key: 'trabalho_renda_complementar_descricao', label: 'Descrição da renda complementar', type: 'text', wide: true, placeholder: 'Ex.: aluguel, horas extras, pensão…' },
    { key: 'trabalho_declara_ir', label: 'Declara Imposto de Renda?', type: 'select', options: SIM_NAO },
    { key: 'trabalho_extratos_disponiveis', label: 'Tem extratos bancários dos últimos meses?', type: 'select', options: SIM_NAO },
    { key: 'trabalho_tempo_trabalho', label: 'Tempo no trabalho atual', type: 'text', placeholder: 'Ex.: 2 anos e 3 meses' },
    { key: 'trabalho_fgts', label: 'Saldo de FGTS (se souber)', type: 'text', placeholder: 'Ex.: R$ 18.000' },
    { key: 'trabalho_dependentes', label: 'Quantidade de dependentes', type: 'number' },
  ],
  // 3. Situação financeira
  [
    {
      key: 'financeira_restricao_spc_serasa',
      label: 'Tem restrição no SPC/Serasa?',
      type: 'select',
      options: [...SIM_NAO, { value: 'nao_sei', label: 'Não sei' }],
    },
    { key: 'financeira_restricao_descricao', label: 'Descreva a restrição (se houver)', type: 'textarea' },
    { key: 'financeira_dividas', label: 'Outras dívidas', type: 'textarea', placeholder: 'Ex.: cartão, cheque especial…' },
    { key: 'financeira_emprestimos_parcelas', label: 'Parcelas mensais de empréstimos (R$)', type: 'money' },
    { key: 'financeira_financiamentos_parcelas', label: 'Parcelas mensais de financiamentos (R$)', type: 'money', hint: 'Ex.: veículo, outro imóvel.' },
    { key: 'financeira_historico_credito', label: 'Histórico de crédito', type: 'textarea', placeholder: 'Ex.: já financiou antes, paga tudo em dia…' },
  ],
  // 4. Cônjuge (condicional)
  [
    { key: 'conjuge_nome', label: 'Nome completo do cônjuge', type: 'text', required: true, wide: true },
    { key: 'conjuge_cpf', label: 'CPF do cônjuge', type: 'text', required: true, placeholder: '000.000.000-00', hint: 'Não fica salvo neste aparelho.' },
    { key: 'conjuge_whatsapp', label: 'WhatsApp do cônjuge', type: 'tel', placeholder: '67 99999-9999' },
    { key: 'conjuge_email', label: 'E-mail do cônjuge', type: 'email' },
    { key: 'conjuge_profissao', label: 'Profissão do cônjuge', type: 'text' },
    { key: 'conjuge_nascimento', label: 'Data de nascimento do cônjuge', type: 'date' },
    { key: 'conjuge_vinculo', label: 'Vínculo do cônjuge', type: 'select', options: VINCULO },
    { key: 'conjuge_renda_bruta', label: 'Renda bruta mensal do cônjuge (R$)', type: 'money' },
    { key: 'conjuge_renda_complementar', label: 'Renda complementar do cônjuge (R$)', type: 'money' },
    { key: 'conjuge_renda_complementar_descricao', label: 'Descrição da renda complementar', type: 'text', wide: true },
    { key: 'conjuge_parcelas_existentes', label: 'Parcelas mensais existentes do cônjuge (R$)', type: 'money' },
  ],
  // 5. Imóvel pretendido
  [
    {
      key: 'imovel_tipo',
      label: 'Tipo de imóvel',
      type: 'select',
      required: true,
      options: [
        { value: 'casa', label: 'Casa' },
        { value: 'apartamento', label: 'Apartamento' },
        { value: 'terreno', label: 'Terreno' },
        { value: 'comercial', label: 'Comercial' },
      ],
    },
    {
      key: 'imovel_condicao',
      label: 'Condição',
      type: 'select',
      options: [
        { value: 'novo', label: 'Novo' },
        { value: 'usado', label: 'Usado' },
        { value: 'em_construcao', label: 'Em construção' },
      ],
    },
    { key: 'imovel_valor', label: 'Valor do imóvel (R$)', type: 'money', required: true, placeholder: 'Ex.: 350.000' },
    { key: 'imovel_cidade', label: 'Cidade', type: 'text' },
    { key: 'imovel_entrada_disponivel', label: 'Entrada disponível (R$)', type: 'money', placeholder: 'Ex.: 70.000' },
    { key: 'imovel_escolhido', label: 'Já escolheu o imóvel? Qual?', type: 'text', wide: true },
    { key: 'imovel_observacoes', label: 'Observações', type: 'textarea' },
  ],
  // 6. Resumo (campos renderizados à parte, com a simulação)
  [
    {
      key: 'resumo_consentimento_lgpd',
      label: 'Aceito o aviso de privacidade (LGPD).',
      type: 'checkbox',
      required: true,
      wide: true,
      hint: LGPD_NOTICE_TEXT,
    },
  ],
];

function SimulationSummary({ values }: { values: PreAnaliseValues }) {
  const sim = simulatePreAnalise(values);
  const rows: Array<[string, number]> = [
    ['Renda familiar declarada', sim.renda_familiar],
    ['Renda considerada na estimativa', sim.renda_considerada],
    ['Compromissos mensais existentes', sim.compromissos_mensais],
    ['Valor do imóvel', sim.valor_imovel],
    ['Entrada disponível', sim.entrada_disponivel],
    ['Valor a financiar (estimado)', sim.valor_a_financiar],
  ];
  return (
    <div className="space-y-3">
      <dl className="space-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2">
            <dt className="text-slate-600">{label}</dt>
            <dd className="font-medium text-slate-900">{formatBRL(value)}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 rounded-lg bg-emerald-50 px-3 py-2">
          <dt className="font-semibold text-emerald-900">Parcela máxima estimada</dt>
          <dd className="text-lg font-bold text-emerald-900">
            {formatBRL(sim.parcela_maxima_estimada)}
          </dd>
        </div>
      </dl>
      <p className="text-xs text-slate-500">
        Como calculamos: {sim.regra}. Nada além do que você declarou é presumido.
      </p>
      <Alert variant="warning" title="Importante">
        {PRE_ANALISE_DISCLAIMER}
      </Alert>
      <a href={whatsAppShareUrl(preAnaliseWhatsAppText(values))} target="_blank" rel="noreferrer">
        <Button variant="secondary" className="w-full">
          Compartilhar resumo por WhatsApp
        </Button>
      </a>
    </div>
  );
}

export function PreAnaliseForm({
  title,
  description,
  linkToken,
  prefillName,
}: {
  title: string;
  description?: string | null;
  linkToken?: string | null;
  prefillName?: string | null;
}) {
  const slug = PUBLIC_FORM_SLUGS.preAnalise;
  const draft = usePublicFormDraft<PreAnaliseValues>({
    draftScope: linkToken ? draftScopeForLink(slug, linkToken) : slug,
    emptyValues: emptyPreAnaliseValues,
    sensitiveKeys: PRE_ANALISE_SENSITIVE_KEYS,
    prefill: prefillName ? { titular_nome: prefillName } : undefined,
  });
  const { values, setValue, step, setStep } = draft;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [honeypot, setHoneypot] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [sent, setSent] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitMutation = useSubmitPublicSlugForm(slug);

  const visible = visiblePreAnaliseSteps(values);
  const position = Math.max(0, visible.indexOf(step));
  const currentStep = visible[position] ?? visible[visible.length - 1];
  const stepDef = PRE_ANALISE_STEPS[currentStep];
  const isLast = position === visible.length - 1;

  function goNext() {
    const stepErrors = validatePreAnaliseStep(currentStep, values);
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length > 0) return;
    setStep(visible[Math.min(position + 1, visible.length - 1)]);
    window.scrollTo({ top: 0 });
  }

  async function handleSubmit() {
    const invalid = firstInvalidPreAnaliseStep(values);
    if (invalid >= 0) {
      setStep(invalid);
      setErrors(validatePreAnaliseStep(invalid, values));
      setSubmitError('Revise os campos marcados antes de enviar.');
      window.scrollTo({ top: 0 });
      return;
    }
    setSubmitError(null);
    try {
      await submitMutation.mutateAsync({
        payload: buildPreAnalisePayload(
          values,
          files.map((file) => attachmentMetadata('comprovantes_renda', file)),
        ),
        honeypot,
        linkToken: linkToken ?? null,
      });
      draft.markSent();
      setSent(true);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? `${err.message} Suas respostas continuam salvas neste aparelho; tente enviar novamente.`
          : 'Não foi possível enviar. Suas respostas continuam salvas neste aparelho; tente novamente.',
      );
    }
  }

  return (
    <PublicFormShell
      title={title}
      description={description}
      stepLabel={sent ? undefined : `Passo ${position + 1} de ${visible.length} · ${stepDef.title}`}
      progress={sent ? undefined : (position + 1) / visible.length}
    >
      {sent ? (
        <PublicFormSuccess message="Recebemos sua pré-análise. Nossa equipe vai avaliar e retornar com os próximos passos." />
      ) : (
        <Card>
          <CardBody className="relative space-y-4">
            {draft.resumed && position === 0 && (
              <Alert variant="info">
                Retomamos o preenchimento de onde você parou neste aparelho. O CPF não fica
                salvo e precisa ser digitado de novo.
              </Alert>
            )}
            <h2 className="text-base font-semibold text-slate-900">
              {position + 1}. {stepDef.title}
              {stepDef.key === 'conjuge' && needsSpouseStep(values) ? '' : ''}
            </h2>
            {stepDef.key === 'resumo' && <SimulationSummary values={values} />}
            <PublicStepFields
              defs={STEP_FIELDS[currentStep]}
              values={values}
              errors={errors}
              onChange={setValue}
            />
            {stepDef.key === 'trabalho_renda' && (
              <AttachmentField
                label="Comprovantes de renda (opcional)"
                files={files}
                onChange={setFiles}
              />
            )}
            <HoneypotField value={honeypot} onChange={setHoneypot} />
            {submitError && <Alert variant="error">{submitError}</Alert>}
            <PublicStepNav
              onBack={position > 0 ? () => setStep(visible[position - 1]) : undefined}
              onNext={isLast ? () => void handleSubmit() : goNext}
              nextLabel={isLast ? 'Enviar pré-análise' : 'Continuar'}
              loading={submitMutation.isPending}
            />
            <p className="text-xs text-slate-500">
              Campos com * são obrigatórios. Seu progresso fica salvo neste aparelho até o
              envio.
            </p>
          </CardBody>
        </Card>
      )}
    </PublicFormShell>
  );
}

export function PreAnalisePublicPage() {
  const formQuery = usePublicSlugForm(PUBLIC_FORM_SLUGS.preAnalise);
  const info = formQuery.data ?? null;

  if (formQuery.isLoading) {
    return (
      <PublicFormShell title="Pré-análise de financiamento">
        <p className="text-center text-sm text-slate-500">Carregando formulário…</p>
      </PublicFormShell>
    );
  }
  if (formQuery.isError) {
    return (
      <PublicFormUnavailable
        message="Não foi possível carregar o formulário agora. Verifique sua conexão e tente novamente."
        onRetry={() => void formQuery.refetch()}
      />
    );
  }
  if (!info || !info.is_active) return <PublicFormUnavailable />;
  if (info.allow_generic_link === false) {
    return (
      <PublicFormUnavailable
        message="Este formulário é enviado por link pessoal. Peça o seu link à Mariel López Imóveis pelo WhatsApp."
      />
    );
  }
  return <PreAnaliseForm title={info.name} description={info.description} />;
}
