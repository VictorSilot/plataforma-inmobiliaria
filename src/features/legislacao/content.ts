/**
 * Biblioteca jurídica, procedimentos e checklists (seções 24/25/26).
 *
 * Conteúdo curado e HONESTO: resumos práticos por tema, sem citar artigos
 * concretos (salvo nenhum aqui) e sem afirmar obrigações que não existam.
 * Cada ficha aponta para a fonte oficial; antes de decidir um caso real,
 * confira o texto vigente na fonte e, se necessário, consulte um advogado.
 * Data de revisão do conteúdo: 14/12/2026.
 */

export const CONTENT_REVIEWED_AT = '14/12/2026';

export type LegalTopic =
  | 'locacao'
  | 'compra-e-venda'
  | 'corretagem'
  | 'condominio'
  | 'registro'
  | 'regularizacao'
  | 'contratos'
  | 'consumidor'
  | 'privacidade'
  | 'tributario'
  | 'avaliacao'
  | 'pericia';

export const TOPIC_LABELS: Record<LegalTopic, string> = {
  locacao: 'Locação',
  'compra-e-venda': 'Compra e venda',
  corretagem: 'Corretagem',
  condominio: 'Condomínio',
  registro: 'Registro de imóveis',
  regularizacao: 'Regularização',
  contratos: 'Contratos',
  consumidor: 'Consumidor',
  privacidade: 'Privacidade (LGPD)',
  tributario: 'Tributário',
  avaliacao: 'Avaliação',
  pericia: 'Perícia',
};

export type LegalKind =
  | 'lei'
  | 'codigo'
  | 'decreto'
  | 'instrucao-normativa'
  | 'norma-tecnica'
  | 'orgao';

export const KIND_LABELS: Record<LegalKind, string> = {
  lei: 'Lei federal',
  codigo: 'Código',
  decreto: 'Decreto',
  'instrucao-normativa': 'Instrução normativa',
  'norma-tecnica': 'Norma técnica',
  orgao: 'Órgão / conselho',
};

export interface LegalEntry {
  id: string;
  /** Nome oficial ou consagrado da norma/órgão. */
  nome: string;
  /** Número oficial (ex.: "8.245"); vazio quando não se aplica (órgãos). */
  numero: string;
  /** Ano de edição; null quando não se aplica. */
  ano: number | null;
  orgao: string;
  tipo: LegalKind;
  temas: LegalTopic[];
  /** Resumo prático breve, por temas (sem citar artigos). */
  resumo: string;
  /** Como isso aparece no dia a dia da imobiliária. */
  aplicacaoPratica: string;
  fonteUrl: string;
  fonteLabel: string;
  revisadoEm: string;
  /** true só quando a vigência é segura; false = confirmar na fonte. */
  vigenciaVerificada: boolean;
  vigenciaNota?: string;
}

const PLANALTO = 'Planalto — legislação federal';

export const legalEntries: LegalEntry[] = [
  {
    id: 'lei-inquilinato-8245',
    nome: 'Lei do Inquilinato',
    numero: '8.245',
    ano: 1991,
    orgao: 'Congresso Nacional',
    tipo: 'lei',
    temas: ['locacao', 'contratos'],
    resumo:
      'Regula as locações de imóveis urbanos: prazos e renovação do contrato, garantias locatícias, reajuste e revisão do aluguel, deveres de locador e locatário, benfeitorias, despejo e locações comerciais e residenciais.',
    aplicacaoPratica:
      'É a base de todo contrato de locação urbana da imobiliária: escolha da garantia, cláusula de reajuste, multa por rescisão antecipada e procedimentos em caso de inadimplência ou retomada do imóvel.',
    fonteUrl: 'https://www.planalto.gov.br/ccivil_03/leis/l8245.htm',
    fonteLabel: PLANALTO,
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: true,
  },
  {
    id: 'codigo-civil-10406',
    nome: 'Código Civil',
    numero: '10.406',
    ano: 2002,
    orgao: 'Congresso Nacional',
    tipo: 'codigo',
    temas: ['contratos', 'compra-e-venda', 'condominio', 'corretagem'],
    resumo:
      'Regula, entre outros temas, contratos em geral, compra e venda, corretagem, condomínio edilício, posse, propriedade, usucapião, responsabilidade civil e prazos de prescrição.',
    aplicacaoPratica:
      'Sustenta a promessa de compra e venda, a responsabilidade por vícios e danos, as regras gerais do condomínio edilício e o contrato de corretagem quando a lei específica não detalha o caso.',
    fonteUrl: 'https://www.planalto.gov.br/ccivil_03/leis/2002/l10406compilada.htm',
    fonteLabel: PLANALTO,
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: true,
  },
  {
    id: 'lei-corretagem-6530',
    nome: 'Lei da profissão de corretor de imóveis',
    numero: '6.530',
    ano: 1978,
    orgao: 'Congresso Nacional',
    tipo: 'lei',
    temas: ['corretagem'],
    resumo:
      'Regulamenta a profissão de corretor de imóveis: quem pode exercê-la, inscrição no conselho regional, atribuições do corretor e da imobiliária e o sistema COFECI/CRECI.',
    aplicacaoPratica:
      'Exige que a intermediação seja feita por corretor inscrito no CRECI e que a imobiliária também tenha registro; anúncios e contratos devem identificar o responsável técnico.',
    fonteUrl: 'https://www.planalto.gov.br/ccivil_03/leis/l6530.htm',
    fonteLabel: PLANALTO,
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: true,
  },
  {
    id: 'decreto-81871',
    nome: 'Decreto que regulamenta a profissão de corretor de imóveis',
    numero: '81.871',
    ano: 1978,
    orgao: 'Presidência da República',
    tipo: 'decreto',
    temas: ['corretagem'],
    resumo:
      'Detalha a Lei 6.530/1978: inscrição de pessoas físicas e jurídicas, funcionamento dos conselhos, deveres profissionais, infrações e penalidades disciplinares.',
    aplicacaoPratica:
      'Referência para manter inscrições e anuidades em dia, organizar a documentação da imobiliária perante o CRECI e conhecer condutas que geram processo disciplinar.',
    fonteUrl: 'https://www.planalto.gov.br/ccivil_03/decreto/d81871.htm',
    fonteLabel: PLANALTO,
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: true,
  },
  {
    id: 'cofeci',
    nome: 'COFECI — Conselho Federal de Corretores de Imóveis',
    numero: '',
    ano: null,
    orgao: 'COFECI',
    tipo: 'orgao',
    temas: ['corretagem', 'avaliacao'],
    resumo:
      'Órgão federal que normatiza e orienta o exercício da corretagem no país, edita resoluções para os conselhos regionais e trata de temas como avaliação mercadológica feita por corretores.',
    aplicacaoPratica:
      'Consultar resoluções vigentes sobre publicidade, avaliação mercadológica (parecer técnico) e procedimentos dos CRECI antes de padronizar um serviço novo na imobiliária.',
    fonteUrl: 'https://www.cofeci.gov.br/',
    fonteLabel: 'Site oficial do COFECI',
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: false,
    vigenciaNota: 'Órgão permanente; confira as resoluções vigentes no site oficial.',
  },
  {
    id: 'creci-ms',
    nome: 'CRECI-MS — Conselho Regional de Corretores de Imóveis de Mato Grosso do Sul',
    numero: '',
    ano: null,
    orgao: 'CRECI-MS (14ª Região)',
    tipo: 'orgao',
    temas: ['corretagem'],
    resumo:
      'Conselho regional que inscreve corretores e imobiliárias em Mato Grosso do Sul, fiscaliza o exercício profissional no estado e processa infrações disciplinares.',
    aplicacaoPratica:
      'É onde a equipe mantém inscrição e anuidade, regulariza a imobiliária, consulta a tabela de honorários de referência do estado e verifica a situação de um corretor parceiro.',
    fonteUrl: 'https://www.crecims.gov.br/',
    fonteLabel: 'Site oficial do CRECI-MS',
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: false,
    vigenciaNota: 'Órgão permanente; confira serviços e valores vigentes no site oficial.',
  },
  {
    id: 'lei-condominios-4591',
    nome: 'Lei de condomínios e incorporações imobiliárias',
    numero: '4.591',
    ano: 1964,
    orgao: 'Congresso Nacional',
    tipo: 'lei',
    temas: ['condominio', 'compra-e-venda'],
    resumo:
      'Trata do condomínio em edificações e das incorporações imobiliárias: convenção, assembleias, despesas comuns, e os requisitos para vender unidades de empreendimento em construção.',
    aplicacaoPratica:
      'Ajuda a conferir convenção e regimento interno antes de anunciar unidade em condomínio e a entender a documentação de incorporação ao vender imóvel na planta.',
    fonteUrl: 'https://www.planalto.gov.br/ccivil_03/leis/l4591.htm',
    fonteLabel: PLANALTO,
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: true,
    vigenciaNota: 'Vigente, com parte da matéria também tratada pelo Código Civil.',
  },
  {
    id: 'lei-registros-publicos-6015',
    nome: 'Lei de Registros Públicos',
    numero: '6.015',
    ano: 1973,
    orgao: 'Congresso Nacional',
    tipo: 'lei',
    temas: ['registro', 'compra-e-venda', 'regularizacao'],
    resumo:
      'Regula os registros públicos, incluindo o registro de imóveis: matrícula, averbações, prenotação, certidões e os atos que devem ser levados ao cartório para valer perante terceiros.',
    aplicacaoPratica:
      'Base para pedir a matrícula atualizada e certidões antes de captar ou vender, e para acompanhar o registro da escritura e a averbação de construções e financiamentos.',
    fonteUrl: 'https://www.planalto.gov.br/',
    fonteLabel: PLANALTO,
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: true,
  },
  {
    id: 'lei-regularizacao-13465',
    nome: 'Lei da regularização fundiária (Reurb)',
    numero: '13.465',
    ano: 2017,
    orgao: 'Congresso Nacional',
    tipo: 'lei',
    temas: ['regularizacao', 'registro'],
    resumo:
      'Institui a Regularização Fundiária Urbana (Reurb) e trata de temas como legitimação fundiária, regularização de núcleos urbanos informais e procedimentos perante o município e o cartório.',
    aplicacaoPratica:
      'Referência ao atender cliente com imóvel em loteamento ou ocupação irregular: o caminho passa pelo município e pelo registro, e a imobiliária deve evitar anunciar como regular o que ainda não é.',
    fonteUrl: 'https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2017/lei/l13465.htm',
    fonteLabel: PLANALTO,
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: true,
  },
  {
    id: 'lei-parcelamento-6766',
    nome: 'Lei do parcelamento do solo urbano',
    numero: '6.766',
    ano: 1979,
    orgao: 'Congresso Nacional',
    tipo: 'lei',
    temas: ['regularizacao', 'compra-e-venda', 'registro'],
    resumo:
      'Regula loteamentos e desmembramentos urbanos: aprovação municipal, registro do loteamento, infraestrutura mínima e regras para comercializar lotes.',
    aplicacaoPratica:
      'Antes de captar lote, conferir se o loteamento foi aprovado e registrado; vender lote de loteamento irregular expõe a imobiliária e o comprador a problemas sérios.',
    fonteUrl: 'https://www.planalto.gov.br/ccivil_03/leis/l6766.htm',
    fonteLabel: PLANALTO,
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: true,
  },
  {
    id: 'cdc-8078',
    nome: 'Código de Defesa do Consumidor',
    numero: '8.078',
    ano: 1990,
    orgao: 'Congresso Nacional',
    tipo: 'codigo',
    temas: ['consumidor', 'contratos', 'compra-e-venda', 'locacao'],
    resumo:
      'Protege o consumidor nas relações de consumo: informação clara, publicidade não enganosa, cláusulas abusivas, responsabilidade do fornecedor e direito de arrependimento em compras fora do estabelecimento, quando aplicável.',
    aplicacaoPratica:
      'Anúncios devem ser verdadeiros e completos (preço, condições, características); contratos com clientes consumidores não podem esconder cláusulas desvantajosas.',
    fonteUrl: 'https://www.planalto.gov.br/ccivil_03/leis/l8078.htm',
    fonteLabel: PLANALTO,
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: true,
  },
  {
    id: 'lgpd-13709',
    nome: 'LGPD — Lei Geral de Proteção de Dados Pessoais',
    numero: '13.709',
    ano: 2018,
    orgao: 'Congresso Nacional',
    tipo: 'lei',
    temas: ['privacidade', 'contratos'],
    resumo:
      'Regula o tratamento de dados pessoais: bases legais, direitos do titular, segurança da informação, compartilhamento com terceiros e comunicação de incidentes.',
    aplicacaoPratica:
      'Documentos de clientes, fichas cadastrais e dados de fiadores devem ter finalidade definida, acesso restrito e descarte seguro; pedir consentimento quando a base legal for essa.',
    fonteUrl: 'https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm',
    fonteLabel: PLANALTO,
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: true,
  },
  {
    id: 'dimob-in-rfb-1115',
    nome: 'DIMOB — Declaração de Informações sobre Atividades Imobiliárias',
    numero: 'IN RFB 1.115',
    ano: 2010,
    orgao: 'Receita Federal do Brasil',
    tipo: 'instrucao-normativa',
    temas: ['tributario', 'locacao', 'compra-e-venda'],
    resumo:
      'Instrução normativa da Receita Federal que institui a DIMOB, declaração anual sobre operações imobiliárias (como vendas e locações intermediadas ou administradas), conforme as regras da RFB.',
    aplicacaoPratica:
      'A contabilidade precisa dos dados de vendas e aluguéis do ano para entregar a DIMOB no prazo; manter contratos e recibos organizados evita divergências com a declaração dos clientes.',
    fonteUrl: 'https://www.gov.br/receitafederal/pt-br',
    fonteLabel: 'Receita Federal (gov.br)',
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: false,
    vigenciaNota: 'Confirmar alterações recentes e prazos na Receita Federal/contabilidade.',
  },
  {
    id: 'nbr-14653',
    nome: 'ABNT NBR 14653 — Avaliação de bens',
    numero: 'NBR 14653',
    ano: null,
    orgao: 'ABNT',
    tipo: 'norma-tecnica',
    temas: ['avaliacao', 'pericia'],
    resumo:
      'Norma técnica brasileira de avaliação de bens, com partes específicas por tipo de bem (como imóveis urbanos e rurais): métodos, fundamentação, precisão e conteúdo do laudo de avaliação.',
    aplicacaoPratica:
      'Referência técnica para laudos e pareceres de avaliação bem fundamentados, com amostras, tratamento de dados e justificativa do método escolhido.',
    fonteUrl: 'https://www.abnt.org.br/',
    fonteLabel: 'ABNT',
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: false,
    vigenciaNota:
      'Norma técnica (não é lei); o acesso costuma ser pago. Verifique a edição vigente de cada parte na ABNT.',
  },
  {
    id: 'cpc-13105',
    nome: 'Código de Processo Civil',
    numero: '13.105',
    ano: 2015,
    orgao: 'Congresso Nacional',
    tipo: 'codigo',
    temas: ['pericia', 'locacao', 'contratos'],
    resumo:
      'Regula o processo judicial civil, incluindo a prova pericial (nomeação do perito, quesitos, laudo e prazos), ações de despejo e de cobrança e a execução de contratos.',
    aplicacaoPratica:
      'Base do trabalho de perícia judicial imobiliária e do caminho judicial quando a cobrança ou a retomada do imóvel não se resolve de forma amigável.',
    fonteUrl: 'https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2015/lei/l13105.htm',
    fonteLabel: PLANALTO,
    revisadoEm: CONTENT_REVIEWED_AT,
    vigenciaVerificada: true,
  },
];

export interface Procedure {
  id: string;
  titulo: string;
  tema: LegalTopic;
  objetivo: string;
  quandoUsar: string;
  documentos: string[];
  /** Etapas em ordem de execução. */
  etapas: string[];
  errosEvitar: string[];
  /** ids de fichas em legalEntries. */
  baseLegalIds: string[];
  checklist: string[];
}

export const procedures: Procedure[] = [
  {
    id: 'captacao',
    titulo: 'Captação de imóvel',
    tema: 'compra-e-venda',
    objetivo:
      'Incluir um imóvel na carteira com autorização do proprietário, documentação conferida e preço fundamentado.',
    quandoUsar: 'Quando um proprietário quer vender ou alugar e a imobiliária vai intermediar.',
    documentos: [
      'Documento de identidade e CPF do(s) proprietário(s)',
      'Matrícula atualizada do imóvel',
      'Comprovante de endereço do proprietário',
      'IPTU do ano vigente',
      'Autorização de intermediação assinada',
    ],
    etapas: [
      'Entrevistar o proprietário e entender motivo, prazo e expectativa de preço',
      'Conferir a matrícula e a titularidade; identificar ônus, dívidas ou pendências',
      'Visitar o imóvel, fotografar e levantar características e estado de conservação',
      'Pesquisar imóveis comparáveis e fundamentar o preço sugerido',
      'Assinar a autorização de intermediação com prazo, preço e comissão',
      'Cadastrar o imóvel no sistema e publicar o anúncio com informações verdadeiras',
    ],
    errosEvitar: [
      'Anunciar sem autorização escrita do proprietário',
      'Publicar preço ou características diferentes do combinado',
      'Ignorar ônus ou divergência de área na matrícula',
      'Prometer prazo de venda que não depende da imobiliária',
    ],
    baseLegalIds: ['lei-corretagem-6530', 'lei-registros-publicos-6015', 'cdc-8078', 'lgpd-13709'],
    checklist: [
      'Autorização assinada e arquivada',
      'Matrícula conferida',
      'Fotos e descrição aprovadas pelo proprietário',
      'Preço e comissão registrados no sistema',
    ],
  },
  {
    id: 'compra-e-venda',
    titulo: 'Compra e venda',
    tema: 'compra-e-venda',
    objetivo: 'Conduzir a negociação até a escritura e o registro em nome do comprador.',
    quandoUsar: 'Quando há proposta aceita para compra de imóvel.',
    documentos: [
      'Documentos pessoais de comprador e vendedor',
      'Matrícula atualizada e certidões do imóvel',
      'Certidões pessoais do vendedor, conforme o caso',
      'Promessa de compra e venda assinada',
      'Comprovantes de pagamento e de financiamento, se houver',
    ],
    etapas: [
      'Formalizar a proposta por escrito, com preço, forma de pagamento e prazo',
      'Analisar a documentação do imóvel e das partes',
      'Assinar a promessa de compra e venda com cláusulas claras de multa e prazos',
      'Acompanhar financiamento ou pagamento à vista',
      'Agendar a escritura no tabelionato e conferir a minuta',
      'Protocolar o registro no cartório de imóveis e entregar as chaves',
      'Arquivar o processo completo e registrar a comissão',
    ],
    errosEvitar: [
      'Receber sinal sem contrato assinado',
      'Não conferir certidões e descobrir dívida do vendedor no fim',
      'Entregar as chaves antes da garantia do pagamento',
      'Esquecer custos de ITBI, escritura e registro no planejamento do cliente',
    ],
    baseLegalIds: [
      'codigo-civil-10406',
      'lei-registros-publicos-6015',
      'cdc-8078',
      'dimob-in-rfb-1115',
    ],
    checklist: [
      'Proposta aceita por escrito',
      'Documentação analisada',
      'Promessa assinada',
      'Escritura lavrada',
      'Registro protocolado e chaves entregues',
    ],
  },
  {
    id: 'locacao-nova',
    titulo: 'Locação nova',
    tema: 'locacao',
    objetivo: 'Alugar o imóvel com análise de crédito, garantia adequada e contrato completo.',
    quandoUsar: 'Quando um interessado quer alugar um imóvel da carteira.',
    documentos: [
      'Ficha cadastral do pretendente',
      'Documento de identidade, CPF e comprovante de renda',
      'Comprovante de endereço',
      'Documentos da garantia escolhida (fiador, caução ou seguro-fiança)',
      'Vistoria de entrada com fotos',
    ],
    etapas: [
      'Receber a ficha e analisar crédito e renda do pretendente',
      'Definir a garantia locatícia com o proprietário',
      'Aprovar a proposta e conferir a documentação completa',
      'Redigir o contrato com prazo, reajuste, multa e responsabilidades',
      'Assinar o contrato e coletar as assinaturas das partes e da garantia',
      'Fazer a vistoria de entrada e entregar as chaves com termo assinado',
      'Cadastrar o contrato no sistema e programar vencimentos e reajuste',
    ],
    errosEvitar: [
      'Entregar as chaves antes da assinatura e da garantia formalizada',
      'Aceitar garantia frágil sem registrar a decisão do proprietário',
      'Vistoria genérica, sem fotos datadas dos ambientes',
      'Contrato sem índice de reajuste ou sem regra de rescisão',
    ],
    baseLegalIds: ['lei-inquilinato-8245', 'codigo-civil-10406', 'lgpd-13709'],
    checklist: [
      'Análise de crédito aprovada',
      'Garantia formalizada',
      'Contrato assinado',
      'Vistoria de entrada assinada',
      'Chaves entregues com termo',
    ],
  },
  {
    id: 'administracao-locacao',
    titulo: 'Administração de locação',
    tema: 'locacao',
    objetivo:
      'Gerir o contrato mês a mês: cobrança, repasse ao proprietário, manutenção e comunicação.',
    quandoUsar: 'Durante toda a vigência de um contrato administrado pela imobiliária.',
    documentos: [
      'Contrato de locação e de administração',
      'Boletos e comprovantes de pagamento',
      'Relatórios de repasse ao proprietário',
      'Registros de manutenção e de ocorrências',
    ],
    etapas: [
      'Emitir a cobrança mensal com aluguel e encargos discriminados',
      'Acompanhar o pagamento e contatar o locatário em caso de atraso',
      'Repassar o valor ao proprietário com relatório transparente',
      'Receber pedidos de manutenção e definir quem arca com cada reparo',
      'Aplicar o reajuste na data prevista em contrato',
      'Renovar, prorrogar ou encerrar o contrato conforme o caso',
    ],
    errosEvitar: [
      'Repassar sem discriminar taxas e encargos',
      'Demorar a avisar o proprietário sobre inadimplência',
      'Autorizar reparo caro sem aprovação de quem paga',
      'Perder a data de reajuste prevista em contrato',
    ],
    baseLegalIds: ['lei-inquilinato-8245', 'dimob-in-rfb-1115', 'lgpd-13709'],
    checklist: [
      'Cobrança emitida',
      'Pagamento conferido',
      'Repasse com relatório enviado',
      'Ocorrências registradas',
    ],
  },
  {
    id: 'regularizacao',
    titulo: 'Regularização de imóvel',
    tema: 'regularizacao',
    objetivo:
      'Identificar a irregularidade (documental, construtiva ou fundiária) e conduzir o cliente ao caminho correto de regularização.',
    quandoUsar:
      'Quando o imóvel tem construção não averbada, loteamento irregular, inventário pendente ou posse sem título.',
    documentos: [
      'Matrícula ou documento de posse existente',
      'IPTU e cadastro municipal do imóvel',
      'Plantas e projetos, se houver',
      'Documentos pessoais dos interessados',
      'Histórico de compra/posse do imóvel',
    ],
    etapas: [
      'Levantar a situação atual: matrícula, cadastro municipal e ocupação real',
      'Classificar o problema (averbação, desmembramento, Reurb, inventário, usucapião)',
      'Orientar o cliente sobre o órgão competente e os profissionais necessários',
      'Acompanhar o processo administrativo ou judicial com prazos registrados',
      'Conferir o documento final e atualizar o cadastro do imóvel',
    ],
    errosEvitar: [
      'Anunciar como regular um imóvel ainda irregular',
      'Prometer resultado de processo que depende de órgão público ou da Justiça',
      'Assumir sozinho tarefa que exige advogado, engenheiro ou arquiteto',
      'Não registrar por escrito as orientações dadas ao cliente',
    ],
    baseLegalIds: [
      'lei-regularizacao-13465',
      'lei-parcelamento-6766',
      'lei-registros-publicos-6015',
      'codigo-civil-10406',
    ],
    checklist: [
      'Situação levantada e classificada',
      'Cliente orientado por escrito',
      'Profissionais responsáveis definidos',
      'Prazos acompanhados',
      'Documento final conferido',
    ],
  },
  {
    id: 'avaliacao',
    titulo: 'Avaliação de imóvel',
    tema: 'avaliacao',
    objetivo: 'Estimar o valor de mercado do imóvel com método e fundamentação registrados.',
    quandoUsar:
      'Para captar com preço fundamentado, vender, partilhar, financiar ou responder a uma demanda formal de avaliação.',
    documentos: [
      'Matrícula e dados cadastrais do imóvel',
      'Fotos e medidas conferidas em visita',
      'Amostra de imóveis comparáveis com fontes registradas',
      'Solicitação do cliente com a finalidade da avaliação',
    ],
    etapas: [
      'Definir a finalidade e o tipo de valor procurado',
      'Visitar o imóvel e registrar características e estado de conservação',
      'Coletar dados de mercado comparáveis e registrar as fontes',
      'Aplicar o método adequado e tratar os dados da amostra',
      'Redigir o laudo ou parecer com fundamentação, ressalvas e conclusão',
      'Entregar ao cliente e arquivar a memória de cálculo',
    ],
    errosEvitar: [
      'Avaliar sem visitar o imóvel',
      'Usar apenas preços de anúncio sem tratar a amostra',
      'Não registrar as fontes dos comparáveis',
      'Assinar avaliação fora da competência profissional permitida',
    ],
    baseLegalIds: ['nbr-14653', 'cofeci', 'lei-corretagem-6530'],
    checklist: [
      'Finalidade definida',
      'Visita realizada',
      'Amostra com fontes registrada',
      'Laudo/parecer entregue e arquivado',
    ],
  },
  {
    id: 'pericia',
    titulo: 'Perícia judicial imobiliária',
    tema: 'pericia',
    objetivo:
      'Atuar como perito ou assistente técnico em processo judicial, com laudo fundamentado e prazos cumpridos.',
    quandoUsar: 'Quando houver nomeação judicial ou contratação como assistente técnico de uma parte.',
    documentos: [
      'Decisão de nomeação ou contrato de assistência técnica',
      'Quesitos do juiz e das partes',
      'Documentos do processo relevantes ao exame',
      'Registro fotográfico e medições da vistoria',
    ],
    etapas: [
      'Aceitar a nomeação e verificar impedimentos ou suspeição',
      'Estudar o processo, os quesitos e os documentos juntados',
      'Agendar e realizar a vistoria, comunicando as partes quando exigido',
      'Analisar os dados com método técnico adequado',
      'Redigir o laudo respondendo a todos os quesitos',
      'Protocolar dentro do prazo e responder a esclarecimentos, se pedidos',
    ],
    errosEvitar: [
      'Perder o prazo fixado pelo juiz',
      'Responder quesito sem fundamentação técnica',
      'Opinar sobre questão jurídica que cabe ao juiz',
      'Não comunicar a vistoria às partes quando o procedimento exige',
    ],
    baseLegalIds: ['cpc-13105', 'nbr-14653'],
    checklist: [
      'Nomeação aceita',
      'Quesitos estudados',
      'Vistoria realizada',
      'Laudo protocolado no prazo',
    ],
  },
  {
    id: 'rescisao',
    titulo: 'Rescisão de locação',
    tema: 'locacao',
    objetivo: 'Encerrar o contrato com vistoria de saída, acerto de valores e devolução das chaves.',
    quandoUsar: 'No fim do prazo, por acordo ou por rescisão antecipada de qualquer das partes.',
    documentos: [
      'Contrato de locação vigente',
      'Vistoria de entrada para comparação',
      'Comunicação de rescisão/notificação',
      'Acerto final de aluguéis, encargos e eventuais danos',
      'Termo de entrega de chaves',
    ],
    etapas: [
      'Registrar a comunicação de rescisão e a data combinada de saída',
      'Calcular multa proporcional, se houver, e valores até a entrega',
      'Agendar a vistoria de saída comparando com a de entrada',
      'Apurar danos e reparos de responsabilidade do locatário',
      'Fechar o acerto final e liberar ou executar a garantia, conforme o caso',
      'Receber as chaves com termo assinado e encerrar o contrato no sistema',
    ],
    errosEvitar: [
      'Aceitar as chaves sem vistoria de saída',
      'Cobrar dano que já existia na vistoria de entrada',
      'Esquecer encargos finais (água, energia, condomínio)',
      'Liberar a garantia antes do acerto completo',
    ],
    baseLegalIds: ['lei-inquilinato-8245', 'codigo-civil-10406'],
    checklist: [
      'Rescisão comunicada por escrito',
      'Vistoria de saída realizada',
      'Acerto final fechado',
      'Chaves recebidas com termo',
    ],
  },
  {
    id: 'reajuste',
    titulo: 'Reajuste de aluguel',
    tema: 'locacao',
    objetivo: 'Aplicar o reajuste anual previsto em contrato, com comunicação clara às partes.',
    quandoUsar: 'Na data de aniversário do contrato ou na periodicidade pactuada.',
    documentos: [
      'Contrato com a cláusula de reajuste',
      'Índice acumulado do período, de fonte oficial',
      'Comunicação ao locatário e ao proprietário',
    ],
    etapas: [
      'Conferir no contrato o índice e a periodicidade pactuados',
      'Obter o índice acumulado do período em fonte oficial',
      'Calcular o novo valor e registrar a memória de cálculo',
      'Comunicar locatário e proprietário antes do vencimento reajustado',
      'Atualizar o sistema e emitir a cobrança com o novo valor',
    ],
    errosEvitar: [
      'Reajustar em periodicidade menor que a permitida/pactuada',
      'Usar índice diferente do contrato sem aditivo assinado',
      'Aplicar o reajuste sem avisar o locatário',
      'Confundir reajuste contratual com revisão judicial do aluguel',
    ],
    baseLegalIds: ['lei-inquilinato-8245'],
    checklist: [
      'Cláusula conferida',
      'Índice oficial obtido',
      'Partes comunicadas',
      'Sistema atualizado',
    ],
  },
  {
    id: 'cobranca',
    titulo: 'Cobrança de inadimplência',
    tema: 'locacao',
    objetivo: 'Recuperar valores em atraso preservando a relação e os direitos do proprietário.',
    quandoUsar: 'Quando aluguel ou encargos vencem sem pagamento.',
    documentos: [
      'Contrato e demonstrativo do débito atualizado',
      'Registros de contatos e notificações',
      'Acordo de pagamento, se houver',
      'Documentos da garantia locatícia',
    ],
    etapas: [
      'Contatar o locatário de forma cordial logo após o vencimento',
      'Enviar demonstrativo do débito com multa e juros previstos em contrato',
      'Negociar acordo de pagamento por escrito, com prazos e consequências',
      'Notificar formalmente se o acordo não for cumprido',
      'Acionar a garantia (fiador, caução ou seguro) conforme o contrato',
      'Encaminhar ao jurídico para cobrança/despejo se a via amigável se esgotar',
    ],
    errosEvitar: [
      'Cobrar valores não previstos em contrato',
      'Ameaçar ou expor o devedor a terceiros',
      'Aceitar acordo verbal sem registro',
      'Demorar meses para avisar o proprietário',
    ],
    baseLegalIds: ['lei-inquilinato-8245', 'cpc-13105', 'cdc-8078'],
    checklist: [
      'Débito demonstrado',
      'Contatos registrados',
      'Acordo por escrito ou notificação enviada',
      'Proprietário informado',
    ],
  },
  {
    id: 'parceria',
    titulo: 'Parceria entre corretores/imobiliárias',
    tema: 'corretagem',
    objetivo:
      'Compartilhar uma negociação com outro profissional com regras claras de comissão e atendimento.',
    quandoUsar: 'Quando o imóvel é de outra imobiliária ou o cliente é de outro corretor.',
    documentos: [
      'Comprovação de inscrição no CRECI dos envolvidos',
      'Autorização de intermediação do imóvel',
      'Acordo de parceria por escrito',
    ],
    etapas: [
      'Verificar a inscrição ativa do parceiro no CRECI',
      'Combinar por escrito a divisão da comissão e quem atende cada parte',
      'Registrar a apresentação do cliente e do imóvel',
      'Conduzir a negociação mantendo o parceiro informado',
      'Pagar/receber a parte combinada com recibo ao fechar o negócio',
    ],
    errosEvitar: [
      'Parceria só verbal, sem divisão de comissão registrada',
      'Atravessar o parceiro e negociar direto com o cliente dele',
      'Trabalhar com quem não tem inscrição no CRECI',
      'Não registrar quem apresentou o cliente',
    ],
    baseLegalIds: ['lei-corretagem-6530', 'decreto-81871', 'creci-ms'],
    checklist: [
      'CRECI do parceiro verificado',
      'Acordo de parceria assinado',
      'Apresentações registradas',
      'Comissão dividida com recibo',
    ],
  },
  {
    id: 'financiamento',
    titulo: 'Financiamento imobiliário',
    tema: 'compra-e-venda',
    objetivo:
      'Acompanhar o comprador no crédito imobiliário até a assinatura do contrato com o banco.',
    quandoUsar: 'Quando a compra depende de financiamento bancário ou uso de FGTS.',
    documentos: [
      'Documentos pessoais e comprovação de renda do comprador',
      'Documentação do imóvel e do vendedor exigida pelo banco',
      'Simulação e proposta de crédito aprovada',
      'Contrato de financiamento assinado',
    ],
    etapas: [
      'Simular o financiamento e conferir a capacidade de pagamento',
      'Enviar a documentação ao banco ou correspondente bancário',
      'Acompanhar a análise de crédito e a avaliação do imóvel pelo banco',
      'Conferir as condições aprovadas (taxa, prazo, seguros e custos)',
      'Assinar o contrato de financiamento e registrar no cartório',
      'Acompanhar a liberação do valor ao vendedor e a entrega das chaves',
    ],
    errosEvitar: [
      'Assinar a promessa sem prazo realista para o banco aprovar',
      'Não prever custos de avaliação, ITBI e registro',
      'Prometer taxa ou aprovação que só o banco pode confirmar',
      'Entregar as chaves antes da liberação do valor',
    ],
    baseLegalIds: ['codigo-civil-10406', 'lei-registros-publicos-6015', 'cdc-8078'],
    checklist: [
      'Simulação apresentada',
      'Crédito aprovado',
      'Avaliação do banco concluída',
      'Contrato assinado e registrado',
      'Valor liberado e chaves entregues',
    ],
  },
];

/**
 * Nível de exigência de um item do checklist.
 * "exigido-na-pratica" = o mercado/bancos/cartórios costumam exigir para
 * concluir a operação (não afirmamos que seja obrigação legal em todos os
 * casos); "recomendado" = boa prática que reduz risco.
 */
export type ChecklistRequirement = 'exigido-na-pratica' | 'recomendado';

export const REQUIREMENT_LABELS: Record<ChecklistRequirement, string> = {
  'exigido-na-pratica': 'Exigido na prática',
  recomendado: 'Recomendado',
};

export interface ChecklistItem {
  id: string;
  label: string;
  requirement: ChecklistRequirement;
  hint?: string;
}

export interface DocumentChecklist {
  id: string;
  titulo: string;
  descricao: string;
  operacao: string;
  itens: ChecklistItem[];
}

export const documentChecklists: DocumentChecklist[] = [
  {
    id: 'locacao-pessoa-fisica',
    titulo: 'Locação — pessoa física',
    descricao: 'Documentos do pretendente a locatário pessoa física e da garantia.',
    operacao: 'Locação residencial/comercial (PF)',
    itens: [
      { id: 'identidade-cpf', label: 'Documento de identidade e CPF', requirement: 'exigido-na-pratica' },
      { id: 'comprovante-renda', label: 'Comprovante de renda (holerites, extrato ou declaração)', requirement: 'exigido-na-pratica' },
      { id: 'comprovante-endereco', label: 'Comprovante de endereço atual', requirement: 'exigido-na-pratica' },
      { id: 'ficha-cadastral', label: 'Ficha cadastral preenchida e assinada', requirement: 'exigido-na-pratica' },
      { id: 'garantia', label: 'Documentos da garantia (fiador, caução ou seguro-fiança)', requirement: 'exigido-na-pratica', hint: 'A garantia é definida com o proprietário; nem todo contrato usa fiador.' },
      { id: 'estado-civil', label: 'Certidão de casamento ou declaração de estado civil', requirement: 'recomendado' },
      { id: 'referencias', label: 'Referências de locações anteriores', requirement: 'recomendado' },
      { id: 'consentimento-lgpd', label: 'Consentimento/ciência sobre uso dos dados (LGPD)', requirement: 'recomendado' },
    ],
  },
  {
    id: 'locacao-pessoa-juridica',
    titulo: 'Locação — pessoa jurídica',
    descricao: 'Documentos da empresa locatária e de seus representantes/garantidores.',
    operacao: 'Locação comercial (PJ)',
    itens: [
      { id: 'contrato-social', label: 'Contrato social e alterações (ou documento constitutivo)', requirement: 'exigido-na-pratica' },
      { id: 'cartao-cnpj', label: 'Cartão CNPJ atualizado', requirement: 'exigido-na-pratica' },
      { id: 'documentos-socios', label: 'Identidade e CPF dos sócios/representantes', requirement: 'exigido-na-pratica' },
      { id: 'comprovacao-faturamento', label: 'Comprovação de faturamento/renda da empresa', requirement: 'exigido-na-pratica' },
      { id: 'garantia-pj', label: 'Garantia definida (fiador, caução ou seguro-fiança)', requirement: 'exigido-na-pratica' },
      { id: 'procuracao', label: 'Procuração, se quem assina não for sócio', requirement: 'recomendado', hint: 'Exigido na prática quando há representante sem poderes no contrato social.' },
      { id: 'certidoes-empresa', label: 'Certidões da empresa (federais/estaduais)', requirement: 'recomendado' },
      { id: 'alvara', label: 'Verificação de alvará/zoneamento para a atividade', requirement: 'recomendado', hint: 'Evita alugar ponto onde a atividade não pode funcionar.' },
    ],
  },
  {
    id: 'captacao-urbano',
    titulo: 'Captação — imóvel urbano',
    descricao: 'Documentos para captar casa, apartamento ou ponto comercial urbano.',
    operacao: 'Captação urbana (venda/locação)',
    itens: [
      { id: 'matricula', label: 'Matrícula atualizada do imóvel', requirement: 'exigido-na-pratica' },
      { id: 'documentos-proprietario', label: 'Identidade e CPF do(s) proprietário(s)', requirement: 'exigido-na-pratica' },
      { id: 'autorizacao', label: 'Autorização de intermediação assinada', requirement: 'exigido-na-pratica' },
      { id: 'iptu', label: 'IPTU do ano vigente', requirement: 'recomendado' },
      { id: 'condominio', label: 'Boleto/declaração de condomínio, se houver', requirement: 'recomendado' },
      { id: 'habite-se', label: 'Habite-se ou documento da construção', requirement: 'recomendado', hint: 'Importante quando a área construída difere da matrícula.' },
      { id: 'fotos', label: 'Fotos e medidas conferidas em visita', requirement: 'recomendado' },
    ],
  },
  {
    id: 'captacao-rural',
    titulo: 'Captação — imóvel rural',
    descricao: 'Documentos para captar chácara, sítio ou fazenda.',
    operacao: 'Captação rural (venda/locação)',
    itens: [
      { id: 'matricula-rural', label: 'Matrícula atualizada do imóvel rural', requirement: 'exigido-na-pratica' },
      { id: 'documentos-proprietario-rural', label: 'Identidade e CPF do(s) proprietário(s)', requirement: 'exigido-na-pratica' },
      { id: 'autorizacao-rural', label: 'Autorização de intermediação assinada', requirement: 'exigido-na-pratica' },
      { id: 'ccir', label: 'CCIR (Certificado de Cadastro de Imóvel Rural)', requirement: 'recomendado', hint: 'Costuma ser pedido em transferência de imóvel rural.' },
      { id: 'itr', label: 'Comprovantes de ITR', requirement: 'recomendado' },
      { id: 'car', label: 'Cadastro Ambiental Rural (CAR)', requirement: 'recomendado' },
      { id: 'georreferenciamento', label: 'Georreferenciamento, quando aplicável', requirement: 'recomendado', hint: 'A exigência depende da área e do ato registral; confirmar no cartório.' },
      { id: 'acesso-agua-energia', label: 'Informações de acesso, água e energia', requirement: 'recomendado' },
    ],
  },
  {
    id: 'condominio',
    titulo: 'Imóvel em condomínio',
    descricao: 'Conferências específicas para unidade em condomínio edilício.',
    operacao: 'Venda/locação em condomínio',
    itens: [
      { id: 'convencao', label: 'Convenção do condomínio', requirement: 'recomendado' },
      { id: 'regimento', label: 'Regimento interno', requirement: 'recomendado', hint: 'Regras de uso, obras, animais e locação por temporada.' },
      { id: 'declaracao-debitos', label: 'Declaração de débitos condominiais da unidade', requirement: 'exigido-na-pratica', hint: 'Dívida de condomínio acompanha a unidade; conferir antes de fechar.' },
      { id: 'ata-assembleia', label: 'Ata da última assembleia (obras/rateios aprovados)', requirement: 'recomendado' },
      { id: 'vaga-garagem', label: 'Situação da vaga de garagem (matrícula própria ou vinculada)', requirement: 'recomendado' },
      { id: 'matricula-unidade', label: 'Matrícula atualizada da unidade', requirement: 'exigido-na-pratica' },
    ],
  },
];

/** Remove acentos e baixa a caixa, para busca tolerante ("locacao" acha "Locação"). */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function matchesQuery(haystacks: string[], query: string): boolean {
  const normalized = normalizeText(query);
  if (!normalized) return true;
  const terms = normalized.split(/\s+/).filter(Boolean);
  const text = normalizeText(haystacks.join(' '));
  return terms.every((term) => text.includes(term));
}

export interface LegalSearchFilters {
  query?: string;
  tema?: LegalTopic | '';
  tipo?: LegalKind | '';
  onlyFavorites?: boolean;
  favoriteIds?: ReadonlySet<string> | readonly string[];
}

export function searchLegalEntries(filters: LegalSearchFilters = {}): LegalEntry[] {
  const favorites =
    filters.favoriteIds instanceof Set
      ? filters.favoriteIds
      : new Set(filters.favoriteIds ?? []);
  return legalEntries.filter((entry) => {
    if (filters.tema && !entry.temas.includes(filters.tema)) return false;
    if (filters.tipo && entry.tipo !== filters.tipo) return false;
    if (filters.onlyFavorites && !favorites.has(entry.id)) return false;
    return matchesQuery(
      [
        entry.nome,
        entry.numero,
        entry.ano ? String(entry.ano) : '',
        entry.orgao,
        KIND_LABELS[entry.tipo],
        entry.temas.map((tema) => TOPIC_LABELS[tema]).join(' '),
        entry.resumo,
        entry.aplicacaoPratica,
      ],
      filters.query ?? '',
    );
  });
}

export interface ProcedureSearchFilters {
  query?: string;
  tema?: LegalTopic | '';
  onlyFavorites?: boolean;
  favoriteIds?: ReadonlySet<string> | readonly string[];
}

export function searchProcedures(filters: ProcedureSearchFilters = {}): Procedure[] {
  const favorites =
    filters.favoriteIds instanceof Set
      ? filters.favoriteIds
      : new Set(filters.favoriteIds ?? []);
  return procedures.filter((procedure) => {
    if (filters.tema && procedure.tema !== filters.tema) return false;
    if (filters.onlyFavorites && !favorites.has(procedure.id)) return false;
    return matchesQuery(
      [
        procedure.titulo,
        TOPIC_LABELS[procedure.tema],
        procedure.objetivo,
        procedure.quandoUsar,
        procedure.documentos.join(' '),
        procedure.etapas.join(' '),
      ],
      filters.query ?? '',
    );
  });
}

export function searchChecklists(query = ''): DocumentChecklist[] {
  return documentChecklists.filter((checklist) =>
    matchesQuery(
      [
        checklist.titulo,
        checklist.descricao,
        checklist.operacao,
        checklist.itens.map((item) => item.label).join(' '),
      ],
      query,
    ),
  );
}

export function getLegalEntryById(id: string): LegalEntry | undefined {
  return legalEntries.find((entry) => entry.id === id);
}

export function legalEntriesByIds(ids: readonly string[]): LegalEntry[] {
  return ids
    .map((id) => getLegalEntryById(id))
    .filter((entry): entry is LegalEntry => entry !== undefined);
}

export function getProcedureById(id: string): Procedure | undefined {
  return procedures.find((procedure) => procedure.id === id);
}

export function getChecklistById(id: string): DocumentChecklist | undefined {
  return documentChecklists.find((checklist) => checklist.id === id);
}

export interface ProcedureRunStep {
  label: string;
  done: boolean;
}

/** Etapas iniciais de um expediente criado a partir de um procedimento. */
export function buildProcedureRunSteps(procedure: Procedure): ProcedureRunStep[] {
  return procedure.etapas.map((label) => ({ label, done: false }));
}

/** Etapas iniciais de um expediente criado a partir de um checklist documental. */
export function buildChecklistRunSteps(
  items: readonly { label: string; done?: boolean }[],
): ProcedureRunStep[] {
  return items.map((item) => ({ label: item.label, done: item.done ?? false }));
}
