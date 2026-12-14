import { useState } from 'react';
import { Alert, Card, CardBody } from '@/components/ui';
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
  CAPTACAO_SECTIONS,
  CAPTACAO_SENSITIVE_KEYS,
  buildCaptacaoPayload,
  emptyCaptacaoValues,
  firstInvalidCaptacaoStep,
  validateCaptacaoStep,
  type CaptacaoValues,
} from '../services/captacao';
import {
  LGPD_NOTICE_TEXT,
  PUBLIC_FORM_SLUGS,
  attachmentMetadata,
  draftScopeForLink,
} from '../services/publicSubmit';

/**
 * Captação de imóveis (§31): página pública por passos, pensada para
 * o celular, em /formularios/captacao-imoveis (sem login) e também
 * pelo enlace único por cliente /formularios/link/:token.
 *
 * 12 seções numeradas; obrigatórios: nome, e-mail, WhatsApp,
 * endereço do imóvel, CEP, valor pretendido e as autorizações. O
 * valor mínimo é de USO INTERNO (rotulado assim e nunca exibido em
 * tela pública). Progresso guardado no aparelho (sem CPF/RG),
 * honeypot invisível, validação por passo e tela de sucesso sem
 * expor nenhum dado enviado.
 */

const SIM_NAO = [
  { value: 'sim', label: 'Sim' },
  { value: 'nao', label: 'Não' },
];
const SIM_NAO_NAO_SEI = [...SIM_NAO, { value: 'nao_sei', label: 'Não sei' }];
const ESTADO_CIVIL = [
  { value: 'solteiro', label: 'Solteiro(a)' },
  { value: 'casado', label: 'Casado(a)' },
  { value: 'uniao_estavel', label: 'União estável' },
  { value: 'divorciado', label: 'Divorciado(a)' },
  { value: 'viuvo', label: 'Viúvo(a)' },
];

const SECTION_FIELDS: PublicFieldDef[][] = [
  // 1. Proprietário
  [
    { key: 'proprietario_nome', label: 'Nome completo', type: 'text', required: true, wide: true },
    { key: 'proprietario_cpf', label: 'CPF', type: 'text', placeholder: '000.000.000-00', hint: 'Não fica salvo neste aparelho.' },
    { key: 'proprietario_rg', label: 'RG', type: 'text', hint: 'Não fica salvo neste aparelho.' },
    { key: 'proprietario_nascimento', label: 'Data de nascimento', type: 'date' },
    { key: 'proprietario_estado_civil', label: 'Estado civil', type: 'select', options: ESTADO_CIVIL },
    { key: 'proprietario_profissao', label: 'Profissão', type: 'text' },
    { key: 'proprietario_email', label: 'E-mail', type: 'email', required: true },
    { key: 'proprietario_whatsapp', label: 'WhatsApp principal', type: 'tel', required: true, placeholder: '67 99999-9999' },
    { key: 'proprietario_whatsapp_alternativo', label: 'WhatsApp alternativo', type: 'tel', placeholder: '67 99999-9999' },
    { key: 'proprietario_endereco', label: 'Endereço onde mora', type: 'text', wide: true },
    {
      key: 'proprietario_relacao_imovel',
      label: 'Sua relação com o imóvel',
      type: 'select',
      options: [
        { value: 'proprietario', label: 'Sou o proprietário' },
        { value: 'coproprietario', label: 'Coproprietário(a)' },
        { value: 'herdeiro', label: 'Herdeiro(a)' },
        { value: 'representante', label: 'Representante / procurador' },
        { value: 'outro', label: 'Outro' },
      ],
    },
    {
      key: 'proprietario_responsavel_decisao',
      label: 'Quem decide a venda/aluguel?',
      type: 'select',
      options: [
        { value: 'eu', label: 'Eu mesmo(a)' },
        { value: 'conjuge', label: 'Meu cônjuge' },
        { value: 'familia', label: 'Decisão em família' },
        { value: 'outro', label: 'Outra pessoa' },
      ],
    },
  ],
  // 2. Objetivo
  [
    {
      key: 'objetivo_tipo',
      label: 'O que você quer fazer com o imóvel?',
      type: 'select',
      wide: true,
      options: [
        { value: 'vender', label: 'Vender' },
        { value: 'alugar', label: 'Alugar' },
        { value: 'ambos', label: 'Vender ou alugar' },
        { value: 'permutar', label: 'Permutar (trocar)' },
        { value: 'avaliar', label: 'Só avaliar por enquanto' },
      ],
    },
    { key: 'objetivo_motivo', label: 'Motivo', type: 'textarea', placeholder: 'Ex.: mudança de cidade, investimento…' },
    {
      key: 'objetivo_urgencia',
      label: 'Urgência',
      type: 'select',
      options: [
        { value: 'imediata', label: 'Imediata' },
        { value: 'ate_30_dias', label: 'Até 30 dias' },
        { value: 'ate_90_dias', label: 'Até 90 dias' },
        { value: 'sem_pressa', label: 'Sem pressa' },
      ],
    },
  ],
  // 3. Imóvel
  [
    { key: 'imovel_endereco', label: 'Endereço do imóvel', type: 'text', required: true, wide: true, placeholder: 'Rua, número, complemento' },
    { key: 'imovel_cep', label: 'CEP', type: 'text', required: true, placeholder: '79000-000' },
    { key: 'imovel_bairro', label: 'Bairro', type: 'text' },
    { key: 'imovel_cidade', label: 'Cidade', type: 'text' },
    { key: 'imovel_uf', label: 'UF', type: 'text', placeholder: 'MS' },
    {
      key: 'imovel_tipo',
      label: 'Tipo de imóvel',
      type: 'select',
      options: [
        { value: 'casa', label: 'Casa' },
        { value: 'apartamento', label: 'Apartamento' },
        { value: 'terreno', label: 'Terreno' },
        { value: 'comercial', label: 'Comercial' },
        { value: 'rural', label: 'Rural / chácara' },
        { value: 'outro', label: 'Outro' },
      ],
    },
    {
      key: 'imovel_conservacao',
      label: 'Estado de conservação',
      type: 'select',
      options: [
        { value: 'novo', label: 'Novo' },
        { value: 'otimo', label: 'Ótimo' },
        { value: 'bom', label: 'Bom' },
        { value: 'precisa_reforma', label: 'Precisa de reforma' },
        { value: 'em_construcao', label: 'Em construção' },
      ],
    },
    { key: 'imovel_ano_construcao', label: 'Ano de construção', type: 'number', placeholder: '2015' },
    { key: 'imovel_area_total', label: 'Área total (m²)', type: 'number' },
    { key: 'imovel_area_construida', label: 'Área construída (m²)', type: 'number' },
    { key: 'imovel_area_util', label: 'Área útil (m²)', type: 'number' },
  ],
  // 4. Características
  [
    { key: 'caracteristicas_dormitorios', label: 'Dormitórios', type: 'number' },
    { key: 'caracteristicas_suites', label: 'Suítes', type: 'number' },
    { key: 'caracteristicas_banheiros', label: 'Banheiros', type: 'number' },
    { key: 'caracteristicas_lavabos', label: 'Lavabos', type: 'number' },
    { key: 'caracteristicas_salas', label: 'Salas', type: 'number' },
    { key: 'caracteristicas_escritorios', label: 'Escritórios', type: 'number' },
    { key: 'caracteristicas_garagens', label: 'Vagas de garagem', type: 'number' },
    {
      key: 'caracteristicas_garagem_tipo',
      label: 'Tipo de garagem',
      type: 'select',
      options: [
        { value: 'coberta', label: 'Coberta' },
        { value: 'descoberta', label: 'Descoberta' },
        { value: 'ambas', label: 'Coberta e descoberta' },
        { value: 'sem_garagem', label: 'Sem garagem' },
      ],
    },
    { key: 'caracteristicas_cozinha', label: 'Cozinha', type: 'text', placeholder: 'Ex.: planejada, americana…' },
  ],
  // 5. Diferenciais
  [
    { key: 'diferenciais_piscina', label: 'Piscina', type: 'checkbox' },
    { key: 'diferenciais_espaco_gourmet', label: 'Espaço gourmet', type: 'checkbox' },
    { key: 'diferenciais_churrasqueira', label: 'Churrasqueira', type: 'checkbox' },
    { key: 'diferenciais_energia_solar', label: 'Energia solar', type: 'checkbox' },
    { key: 'diferenciais_poco', label: 'Poço artesiano', type: 'checkbox' },
    { key: 'diferenciais_academia', label: 'Academia', type: 'checkbox' },
    { key: 'diferenciais_playground', label: 'Playground', type: 'checkbox' },
    { key: 'diferenciais_salao_festas', label: 'Salão de festas', type: 'checkbox' },
    { key: 'diferenciais_elevador', label: 'Elevador', type: 'checkbox' },
    { key: 'diferenciais_portaria', label: 'Portaria', type: 'checkbox' },
    { key: 'diferenciais_cameras', label: 'Câmeras de segurança', type: 'checkbox' },
    { key: 'diferenciais_cerca_eletrica', label: 'Cerca elétrica', type: 'checkbox' },
    { key: 'diferenciais_ar_condicionado', label: 'Ar-condicionado', type: 'checkbox' },
    { key: 'diferenciais_moveis_planejados', label: 'Móveis planejados', type: 'checkbox' },
    { key: 'diferenciais_fibra_otica', label: 'Fibra ótica', type: 'checkbox' },
    { key: 'diferenciais_vista', label: 'Vista privilegiada', type: 'checkbox' },
  ],
  // 6. Documentação
  [
    { key: 'documentacao_escritura', label: 'Tem escritura?', type: 'select', options: SIM_NAO_NAO_SEI },
    { key: 'documentacao_registro', label: 'Está registrado em cartório?', type: 'select', options: SIM_NAO_NAO_SEI },
    { key: 'documentacao_matricula', label: 'Número da matrícula', type: 'text' },
    { key: 'documentacao_dividas', label: 'O imóvel tem dívidas ou financiamento?', type: 'select', options: SIM_NAO_NAO_SEI },
    { key: 'documentacao_dividas_descricao', label: 'Descreva as dívidas (se houver)', type: 'textarea' },
  ],
  // 7. Comercial
  [
    { key: 'comercial_valor_pretendido', label: 'Valor pretendido (R$)', type: 'money', required: true, placeholder: 'Ex.: 450.000' },
    {
      key: 'comercial_valor_minimo_interno',
      label: 'Valor mínimo aceito (R$) — uso interno',
      type: 'money',
      hint: 'Uso interno da imobiliária. Não é publicado nem mostrado a interessados.',
    },
    { key: 'comercial_aceita_negociacao', label: 'Aceita negociação', type: 'checkbox' },
    { key: 'comercial_aceita_financiamento', label: 'Aceita financiamento bancário', type: 'checkbox' },
    { key: 'comercial_aceita_fgts', label: 'Aceita FGTS', type: 'checkbox' },
    { key: 'comercial_aceita_permuta', label: 'Aceita permuta', type: 'checkbox' },
  ],
  // 8. Mercado
  [
    { key: 'mercado_anunciado_outras', label: 'Já está anunciado em outras imobiliárias?', type: 'select', options: SIM_NAO },
    { key: 'mercado_exclusividade', label: 'Tem contrato de exclusividade vigente?', type: 'select', options: SIM_NAO_NAO_SEI },
    { key: 'mercado_quantidade_imobiliarias', label: 'Em quantas imobiliárias está anunciado?', type: 'number' },
    { key: 'mercado_exclusividade_vigencia', label: 'Vigência da exclusividade (se houver)', type: 'text', placeholder: 'Ex.: até 12/2026' },
  ],
  // 9. Visitas
  [
    {
      key: 'visitas_agendamento',
      label: 'Como agendar visitas?',
      type: 'select',
      wide: true,
      options: [
        { value: 'comigo', label: 'Agendar comigo' },
        { value: 'imobiliaria_chave', label: 'Imobiliária fica com a chave' },
        { value: 'inquilino', label: 'Agendar com o inquilino' },
        { value: 'outro', label: 'Outro combinado' },
      ],
    },
    { key: 'visitas_horarios', label: 'Melhores dias e horários', type: 'text', wide: true, placeholder: 'Ex.: seg a sex, 9h às 17h' },
    {
      key: 'visitas_ocupacao',
      label: 'O imóvel está…',
      type: 'select',
      options: [
        { value: 'desocupado', label: 'Desocupado' },
        { value: 'ocupado_proprietario', label: 'Ocupado por mim' },
        { value: 'ocupado_inquilino', label: 'Ocupado por inquilino' },
      ],
    },
  ],
  // 10. Marketing
  [
    { key: 'marketing_fotos_disponiveis', label: 'Tem fotos do imóvel?', type: 'select', options: SIM_NAO },
    { key: 'marketing_videos_disponiveis', label: 'Tem vídeos do imóvel?', type: 'select', options: SIM_NAO },
    { key: 'marketing_planta_disponivel', label: 'Tem planta do imóvel?', type: 'select', options: SIM_NAO },
    {
      key: 'marketing_autoriza_imagens',
      label: 'Autorizo o uso das imagens do imóvel na divulgação',
      type: 'checkbox',
      wide: true,
    },
  ],
  // 11. Estratégicas
  [
    { key: 'estrategico_o_que_gosta', label: 'O que você mais gosta neste imóvel?', type: 'textarea' },
    { key: 'estrategico_diferencial', label: 'Qual é o diferencial dele?', type: 'textarea' },
    { key: 'estrategico_motivos_compra', label: 'Por que alguém compraria/alugaria este imóvel?', type: 'textarea' },
  ],
  // 12. Autorização
  [
    {
      key: 'autorizacao_veracidade',
      label: 'Declaro que as informações deste formulário são verdadeiras.',
      type: 'checkbox',
      required: true,
      wide: true,
    },
    {
      key: 'autorizacao_comercializacao',
      label: 'Autorizo a Mariel López Imóveis a comercializar este imóvel.',
      type: 'checkbox',
      required: true,
      wide: true,
    },
    {
      key: 'autorizacao_consentimento_lgpd',
      label: 'Aceito o aviso de privacidade (LGPD).',
      type: 'checkbox',
      required: true,
      wide: true,
      hint: LGPD_NOTICE_TEXT,
    },
  ],
];

export function CaptacaoForm({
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
  const slug = PUBLIC_FORM_SLUGS.captacao;
  const draft = usePublicFormDraft<CaptacaoValues>({
    draftScope: linkToken ? draftScopeForLink(slug, linkToken) : slug,
    emptyValues: emptyCaptacaoValues,
    sensitiveKeys: CAPTACAO_SENSITIVE_KEYS,
    prefill: prefillName ? { proprietario_nome: prefillName } : undefined,
  });
  const { values, setValue, step, setStep } = draft;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [honeypot, setHoneypot] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [sent, setSent] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitMutation = useSubmitPublicSlugForm(slug);
  const totalSteps = CAPTACAO_SECTIONS.length;
  const currentStep = Math.min(Math.max(step, 0), totalSteps - 1);
  const section = CAPTACAO_SECTIONS[currentStep];

  function goNext() {
    const stepErrors = validateCaptacaoStep(currentStep, values);
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length > 0) return;
    setStep(Math.min(currentStep + 1, totalSteps - 1));
    window.scrollTo({ top: 0 });
  }

  async function handleSubmit() {
    const invalid = firstInvalidCaptacaoStep(values);
    if (invalid >= 0) {
      setStep(invalid);
      setErrors(validateCaptacaoStep(invalid, values));
      setSubmitError('Revise os campos marcados antes de enviar.');
      window.scrollTo({ top: 0 });
      return;
    }
    setSubmitError(null);
    try {
      await submitMutation.mutateAsync({
        payload: buildCaptacaoPayload(
          values,
          files.map((file) => attachmentMetadata('fotos_imovel', file)),
        ),
        honeypot,
        linkToken: linkToken ?? null,
      });
      draft.markSent();
      setSent(true);
      window.scrollTo({ top: 0 });
    } catch (err) {
      // O rascunho é conservado: a pessoa pode tentar de novo (§37).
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
      stepLabel={sent ? undefined : `Seção ${currentStep + 1} de ${totalSteps} · ${section.title}`}
      progress={sent ? undefined : (currentStep + 1) / totalSteps}
    >
      {sent ? (
        <PublicFormSuccess message="Recebemos os dados do seu imóvel. Obrigado pela confiança!" />
      ) : (
        <Card>
          <CardBody className="relative space-y-4">
            {draft.resumed && currentStep === 0 && (
              <Alert variant="info">
                Retomamos o preenchimento de onde você parou neste aparelho. CPF e RG não
                ficam salvos e precisam ser digitados de novo, se quiser informá-los.
              </Alert>
            )}
            <h2 className="text-base font-semibold text-slate-900">
              {currentStep + 1}. {section.title}
            </h2>
            <PublicStepFields
              defs={SECTION_FIELDS[currentStep]}
              values={values}
              errors={errors}
              onChange={setValue}
            />
            {section.key === 'marketing' && (
              <AttachmentField
                label="Fotos ou planta do imóvel (opcional)"
                files={files}
                onChange={setFiles}
              />
            )}
            <HoneypotField value={honeypot} onChange={setHoneypot} />
            {submitError && <Alert variant="error">{submitError}</Alert>}
            <PublicStepNav
              onBack={currentStep > 0 ? () => setStep(currentStep - 1) : undefined}
              onNext={currentStep === totalSteps - 1 ? () => void handleSubmit() : goNext}
              nextLabel={currentStep === totalSteps - 1 ? 'Enviar captação' : 'Continuar'}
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

export function CaptacaoPublicPage() {
  const formQuery = usePublicSlugForm(PUBLIC_FORM_SLUGS.captacao);
  const info = formQuery.data ?? null;

  if (formQuery.isLoading) {
    return (
      <PublicFormShell title="Captação de imóveis">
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
  return <CaptacaoForm title={info.name} description={info.description} />;
}
