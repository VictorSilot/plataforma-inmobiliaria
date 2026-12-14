/**
 * Catálogo de modelos de referência do CRECI-MS (seção 12).
 *
 * Fonte consultada em 14/12/2026: página "Modelos de Contratos" do
 * CRECI-MS (https://crecims.gov.br/modeloscontratos.php), que lista os
 * modelos para auxiliar o corretor e orienta ajustá-los conforme a
 * necessidade. Desta página foram aproveitados APENAS os títulos dos
 * modelos correspondentes aos 17 itens abaixo.
 *
 * IMPORTANTE — limites deste catálogo:
 * - Nenhuma cláusula do site do CRECI-MS foi copiada. O campo `modelo`
 *   de cada item é uma ESTRUTURA editável própria (título, partes,
 *   quadro de dados e cláusulas numeradas genéricas), criada para
 *   servir de ponto de partida interno.
 * - Nada aqui afirma validade jurídica. Todo item nasce com
 *   `status: 'referencia_para_revisao'` e o texto traz a marca
 *   "[REVISAR/APROVAR ANTES DE USO COMERCIAL]". Antes de qualquer uso
 *   com cliente, o modelo precisa ser revisado e aprovado (ver
 *   docs/CONTRATOS-CRECI-MS.md).
 * - `fonteUrl` aponta para a página do catálogo do CRECI-MS, não para
 *   o arquivo de cada modelo: os links individuais não foram
 *   incorporados para não inventar URLs que não foram verificadas.
 */

export const CRECI_MS_FONTE_URL = 'https://crecims.gov.br/modeloscontratos.php';

export const CRECI_REVISAO_AVISO =
  '[REVISAR/APROVAR ANTES DE USO COMERCIAL] Modelo de referência ainda não revisado: ' +
  'estrutura genérica, sem validade jurídica afirmada. Não usar com cliente antes da ' +
  'revisão e aprovação registradas (ver docs/CONTRATOS-CRECI-MS.md).';

export type CreciCatalogStatus = 'referencia_para_revisao';

export interface CreciCatalogEntry {
  /** Identificador estável do item no catálogo (slug). */
  id: string;
  /** Título do modelo em pt-BR, como será exibido na plataforma. */
  titulo: string;
  /** Título correspondente na página de modelos do CRECI-MS. */
  tituloNoPortal: string;
  /** Para que serve o modelo (descrição funcional, não jurídica). */
  finalidade: string;
  /** Papéis das partes envolvidas (rótulos, sem dados pessoais). */
  partes: string[];
  /**
   * Variáveis {{nome}} usadas no texto de `modelo`, em ordem de
   * aparição. É exatamente o conjunto de marcadores do modelo.
   */
  camposVariaveis: string[];
  /** Página do CRECI-MS onde o modelo de referência está listado. */
  fonteUrl: string;
  status: CreciCatalogStatus;
  /**
   * Estrutura editável breve em pt-BR, com variáveis {{nome}}.
   * Só estrutura: cláusulas numeradas genéricas marcadas para revisão.
   */
  modelo: string;
}

// ---------------------------------------------------------------------------
// Especificação interna: cada modelo nasce de partes + dados + tópicos de
// cláusula, e o texto é montado por `montarModelo`. Assim, `camposVariaveis`
// nunca diverge dos marcadores realmente presentes no texto.
// ---------------------------------------------------------------------------

interface ParteSpec {
  rotulo: string;
  variavel: string;
}

interface CampoSpec {
  variavel: string;
  rotulo: string;
}

interface ModeloSpec {
  id: string;
  titulo: string;
  tituloNoPortal: string;
  finalidade: string;
  partes: ParteSpec[];
  campos: CampoSpec[];
  /** Tópicos das cláusulas numeradas (só o tema, sem texto jurídico). */
  topicosClausulas: string[];
}

function montarModelo(spec: ModeloSpec): string {
  const linhasPartes = spec.partes
    .map(
      (parte) =>
        `- ${parte.rotulo}: {{${parte.variavel}}} ` +
        '(qualificação completa a preencher e conferir [REVISAR/APROVAR ANTES DE USO COMERCIAL])',
    )
    .join('\n');

  const linhasDados = spec.campos
    .map((campo) => `- ${campo.rotulo}: {{${campo.variavel}}}`)
    .join('\n');

  const linhasClausulas = spec.topicosClausulas
    .map(
      (topico, indice) =>
        `Cláusula ${indice + 1}ª — ${topico}: ` +
        '[REVISAR/APROVAR ANTES DE USO COMERCIAL] Redigir e aprovar o texto desta cláusula ' +
        'antes de qualquer uso; esta linha é apenas o marcador do tema.',
    )
    .join('\n');

  const linhasAssinaturas = spec.partes
    .map((parte) => `- ${parte.rotulo}: ______________________________ ({{${parte.variavel}}})`)
    .join('\n');

  return [
    spec.titulo.toUpperCase(),
    '',
    CRECI_REVISAO_AVISO,
    '',
    '1. PARTES',
    linhasPartes,
    '',
    '2. QUADRO DE DADOS VARIÁVEIS',
    linhasDados,
    '',
    '3. CLÁUSULAS (ESTRUTURA A REVISAR)',
    linhasClausulas,
    '',
    'Local e data: {{cidade}}, {{data_assinatura}}.',
    '',
    'Assinaturas:',
    linhasAssinaturas,
  ].join('\n');
}

function camposVariaveisDe(spec: ModeloSpec): string[] {
  const variaveis: string[] = [];
  const adicionar = (variavel: string) => {
    if (!variaveis.includes(variavel)) variaveis.push(variavel);
  };
  spec.partes.forEach((parte) => adicionar(parte.variavel));
  spec.campos.forEach((campo) => adicionar(campo.variavel));
  adicionar('cidade');
  adicionar('data_assinatura');
  return variaveis;
}

const SPECS: ModeloSpec[] = [
  {
    id: 'administracao-imoveis',
    titulo: 'Contrato de Administração de Imóveis',
    tituloNoPortal: 'Contrato de Administração de Imóveis',
    finalidade:
      'Registrar a entrega da administração de um imóvel (locação, cobrança e repasses) à imobiliária/corretor.',
    partes: [
      { rotulo: 'Proprietário(a) / contratante', variavel: 'proprietario_nome' },
      { rotulo: 'Administradora / contratada', variavel: 'administradora_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Endereço do imóvel administrado' },
      { variavel: 'taxa_administracao', rotulo: 'Taxa de administração' },
      { variavel: 'prazo_meses', rotulo: 'Prazo (meses)' },
      { variavel: 'data_inicio', rotulo: 'Data de início' },
      { variavel: 'dia_repasse', rotulo: 'Dia do repasse ao proprietário' },
    ],
    topicosClausulas: [
      'Objeto e imóvel administrado',
      'Serviços incluídos na administração',
      'Taxa de administração e forma de cobrança',
      'Repasses, prestação de contas e documentos',
      'Prazo, renovação e rescisão',
      'Disposições gerais',
    ],
  },
  {
    id: 'intermediacao-compra',
    titulo: 'Contrato de Intermediação de Compra',
    tituloNoPortal: 'Contrato de Intermediação de Compra',
    finalidade:
      'Registrar a contratação do corretor para buscar e intermediar a compra de um imóvel para o cliente comprador.',
    partes: [
      { rotulo: 'Comprador(a) / contratante', variavel: 'comprador_nome' },
      { rotulo: 'Corretor(a) / imobiliária contratada', variavel: 'corretor_nome' },
    ],
    campos: [
      { variavel: 'imovel_pretendido', rotulo: 'Imóvel pretendido / perfil da busca' },
      { variavel: 'valor_maximo', rotulo: 'Valor máximo pretendido' },
      { variavel: 'comissao', rotulo: 'Comissão de corretagem' },
      { variavel: 'prazo_meses', rotulo: 'Prazo da intermediação (meses)' },
      { variavel: 'data_inicio', rotulo: 'Data de início' },
    ],
    topicosClausulas: [
      'Objeto e perfil do imóvel buscado',
      'Obrigações do corretor',
      'Obrigações do comprador',
      'Comissão e forma de pagamento',
      'Prazo e rescisão',
      'Disposições gerais',
    ],
  },
  {
    id: 'intermediacao-venda',
    titulo: 'Contrato de Intermediação de Venda',
    tituloNoPortal: 'Contrato de Intermediação de Venda',
    finalidade:
      'Registrar a autorização/contratação para o corretor intermediar a venda de um imóvel do proprietário.',
    partes: [
      { rotulo: 'Proprietário(a) / vendedor(a)', variavel: 'proprietario_nome' },
      { rotulo: 'Corretor(a) / imobiliária contratada', variavel: 'corretor_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Endereço do imóvel' },
      { variavel: 'valor_anunciado', rotulo: 'Valor anunciado' },
      { variavel: 'comissao', rotulo: 'Comissão de corretagem' },
      { variavel: 'exclusividade', rotulo: 'Exclusividade (sim/não e condições)' },
      { variavel: 'prazo_meses', rotulo: 'Prazo da intermediação (meses)' },
      { variavel: 'data_inicio', rotulo: 'Data de início' },
    ],
    topicosClausulas: [
      'Objeto e imóvel ofertado',
      'Autorização de divulgação e visitas',
      'Obrigações das partes',
      'Comissão e forma de pagamento',
      'Exclusividade, prazo e rescisão',
      'Disposições gerais',
    ],
  },
  {
    id: 'intermediacao-locacao',
    titulo: 'Contrato de Intermediação de Locação',
    tituloNoPortal: 'Contrato de Intermediação de Locação',
    finalidade:
      'Registrar a contratação do corretor para intermediar a locação de um imóvel (captação de inquilino ou busca para o locatário).',
    partes: [
      { rotulo: 'Contratante (locador ou locatário)', variavel: 'contratante_nome' },
      { rotulo: 'Corretor(a) / imobiliária contratada', variavel: 'corretor_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Endereço do imóvel / perfil buscado' },
      { variavel: 'valor_aluguel_pretendido', rotulo: 'Valor de aluguel pretendido' },
      { variavel: 'comissao', rotulo: 'Comissão / taxa de intermediação' },
      { variavel: 'prazo_meses', rotulo: 'Prazo da intermediação (meses)' },
      { variavel: 'data_inicio', rotulo: 'Data de início' },
    ],
    topicosClausulas: [
      'Objeto da intermediação',
      'Obrigações do corretor',
      'Obrigações do contratante',
      'Remuneração e forma de pagamento',
      'Prazo e rescisão',
      'Disposições gerais',
    ],
  },
  {
    id: 'locacao-residencial-com-fiador',
    titulo: 'Contrato de Locação Residencial com Fiador',
    tituloNoPortal: 'Contrato de Locação Residencial com Fiador',
    finalidade:
      'Estrutura de locação de imóvel residencial tendo fiador como garantia locatícia.',
    partes: [
      { rotulo: 'Locador(a)', variavel: 'locador_nome' },
      { rotulo: 'Locatário(a)', variavel: 'locatario_nome' },
      { rotulo: 'Fiador(a)', variavel: 'fiador_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Endereço do imóvel' },
      { variavel: 'valor_aluguel', rotulo: 'Valor mensal do aluguel' },
      { variavel: 'indice_reajuste', rotulo: 'Índice de reajuste' },
      { variavel: 'prazo_meses', rotulo: 'Prazo da locação (meses)' },
      { variavel: 'data_inicio', rotulo: 'Data de início' },
      { variavel: 'dia_vencimento', rotulo: 'Dia de vencimento do aluguel' },
    ],
    topicosClausulas: [
      'Objeto e destinação residencial',
      'Prazo da locação',
      'Aluguel, reajuste e encargos',
      'Garantia — fiança',
      'Obrigações do locador e do locatário',
      'Rescisão, multa e devolução do imóvel',
      'Disposições gerais',
    ],
  },
  {
    id: 'locacao-residencial-sem-garantia',
    titulo: 'Contrato de Locação Residencial sem Garantia',
    tituloNoPortal: 'Contrato de Locação Residencial sem Garantia',
    finalidade:
      'Estrutura de locação de imóvel residencial sem garantia locatícia (sem fiador, caução ou seguro-fiança).',
    partes: [
      { rotulo: 'Locador(a)', variavel: 'locador_nome' },
      { rotulo: 'Locatário(a)', variavel: 'locatario_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Endereço do imóvel' },
      { variavel: 'valor_aluguel', rotulo: 'Valor mensal do aluguel' },
      { variavel: 'indice_reajuste', rotulo: 'Índice de reajuste' },
      { variavel: 'prazo_meses', rotulo: 'Prazo da locação (meses)' },
      { variavel: 'data_inicio', rotulo: 'Data de início' },
      { variavel: 'dia_vencimento', rotulo: 'Dia de vencimento do aluguel' },
    ],
    topicosClausulas: [
      'Objeto e destinação residencial',
      'Prazo da locação',
      'Aluguel, reajuste e encargos',
      'Ausência de garantia locatícia',
      'Obrigações do locador e do locatário',
      'Rescisão, multa e devolução do imóvel',
      'Disposições gerais',
    ],
  },
  {
    id: 'locacao-comercial',
    titulo: 'Contrato de Locação Comercial',
    tituloNoPortal: 'Contrato de Locação Comercial',
    finalidade: 'Estrutura de locação de imóvel para uso comercial/empresarial.',
    partes: [
      { rotulo: 'Locador(a)', variavel: 'locador_nome' },
      { rotulo: 'Locatário(a) / empresa', variavel: 'locatario_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Endereço do imóvel' },
      { variavel: 'atividade_comercial', rotulo: 'Atividade comercial permitida' },
      { variavel: 'valor_aluguel', rotulo: 'Valor mensal do aluguel' },
      { variavel: 'indice_reajuste', rotulo: 'Índice de reajuste' },
      { variavel: 'garantia', rotulo: 'Garantia locatícia (se houver)' },
      { variavel: 'prazo_meses', rotulo: 'Prazo da locação (meses)' },
      { variavel: 'data_inicio', rotulo: 'Data de início' },
      { variavel: 'dia_vencimento', rotulo: 'Dia de vencimento do aluguel' },
    ],
    topicosClausulas: [
      'Objeto e destinação comercial',
      'Prazo da locação e renovação',
      'Aluguel, reajuste e encargos',
      'Garantia locatícia',
      'Benfeitorias e alterações no imóvel',
      'Obrigações das partes',
      'Rescisão e devolução do imóvel',
      'Disposições gerais',
    ],
  },
  {
    id: 'parceria',
    titulo: 'Contrato de Parceria',
    tituloNoPortal: 'Contrato de Parceria',
    finalidade:
      'Registrar a parceria entre corretores/imobiliárias para uma negociação, com divisão de comissão combinada.',
    partes: [
      { rotulo: 'Parceiro(a) 1', variavel: 'parceiro_1_nome' },
      { rotulo: 'Parceiro(a) 2', variavel: 'parceiro_2_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Imóvel / negociação objeto da parceria' },
      { variavel: 'cliente_nome', rotulo: 'Cliente envolvido (se aplicável)' },
      { variavel: 'divisao_comissao', rotulo: 'Divisão da comissão entre os parceiros' },
      { variavel: 'prazo_meses', rotulo: 'Prazo da parceria (meses)' },
      { variavel: 'data_inicio', rotulo: 'Data de início' },
    ],
    topicosClausulas: [
      'Objeto da parceria',
      'Responsabilidades de cada parceiro',
      'Divisão e pagamento da comissão',
      'Sigilo e não aliciamento do cliente',
      'Prazo e encerramento',
      'Disposições gerais',
    ],
  },
  {
    id: 'autorizacao-parceria-construtora',
    titulo: 'Autorização de Parceria com Construtora',
    tituloNoPortal: 'Autorização de Parceria Construtora',
    finalidade:
      'Registrar a autorização da construtora/incorporadora para o corretor parceiro ofertar seus empreendimentos.',
    partes: [
      { rotulo: 'Construtora / incorporadora', variavel: 'construtora_nome' },
      { rotulo: 'Corretor(a) / imobiliária parceira', variavel: 'corretor_nome' },
    ],
    campos: [
      { variavel: 'empreendimento_nome', rotulo: 'Empreendimento(s) autorizado(s)' },
      { variavel: 'comissao', rotulo: 'Comissão / premiação combinada' },
      { variavel: 'prazo_meses', rotulo: 'Prazo da autorização (meses)' },
      { variavel: 'data_inicio', rotulo: 'Data de início' },
    ],
    topicosClausulas: [
      'Objeto e empreendimentos autorizados',
      'Condições de oferta e divulgação',
      'Registro de clientes e visitas',
      'Comissão e forma de pagamento',
      'Prazo e revogação da autorização',
      'Disposições gerais',
    ],
  },
  {
    id: 'proposta-locacao',
    titulo: 'Proposta de Locação',
    tituloNoPortal: 'Proposta de Locação',
    finalidade:
      'Formalizar a proposta de um pretendente a locatário, com condições ofertadas, para análise do locador.',
    partes: [
      { rotulo: 'Proponente / pretendente a locatário(a)', variavel: 'proponente_nome' },
      { rotulo: 'Locador(a) / imobiliária receptora', variavel: 'locador_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Endereço do imóvel' },
      { variavel: 'valor_aluguel_proposto', rotulo: 'Valor de aluguel proposto' },
      { variavel: 'garantia_proposta', rotulo: 'Garantia proposta' },
      { variavel: 'prazo_meses', rotulo: 'Prazo pretendido (meses)' },
      { variavel: 'data_inicio_pretendida', rotulo: 'Data pretendida de início' },
      { variavel: 'validade_proposta_dias', rotulo: 'Validade da proposta (dias)' },
    ],
    topicosClausulas: [
      'Imóvel e condições propostas',
      'Garantia oferecida',
      'Documentos para análise cadastral',
      'Validade e aceite da proposta',
      'Disposições gerais',
    ],
  },
  {
    id: 'carta-proposta-compra',
    titulo: 'Carta Proposta de Compra de Imóvel',
    tituloNoPortal: 'Carta Proposta de Compra de Imóvel',
    finalidade:
      'Formalizar a proposta de compra de um imóvel, com preço e condições, para o vendedor aceitar ou recusar.',
    partes: [
      { rotulo: 'Proponente / comprador(a)', variavel: 'comprador_nome' },
      { rotulo: 'Vendedor(a) / proprietário(a)', variavel: 'vendedor_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Endereço do imóvel' },
      { variavel: 'valor_proposto', rotulo: 'Valor proposto' },
      { variavel: 'forma_pagamento', rotulo: 'Forma de pagamento proposta' },
      { variavel: 'prazo_escritura_dias', rotulo: 'Prazo para escritura/contrato (dias)' },
      { variavel: 'validade_proposta_dias', rotulo: 'Validade da proposta (dias)' },
    ],
    topicosClausulas: [
      'Imóvel e valor proposto',
      'Forma e prazos de pagamento',
      'Condições para a formalização da compra',
      'Validade e aceite da proposta',
      'Disposições gerais',
    ],
  },
  {
    id: 'comunicado-reajuste-aluguel',
    titulo: 'Comunicado de Reajuste do Valor do Aluguel',
    tituloNoPortal: 'Comunicado de Reajuste do Valor de Aluguel',
    finalidade:
      'Comunicar ao locatário o reajuste anual do aluguel, com índice aplicado e novo valor.',
    partes: [
      { rotulo: 'Locador(a) / administradora emitente', variavel: 'locador_nome' },
      { rotulo: 'Locatário(a) comunicado(a)', variavel: 'locatario_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Endereço do imóvel' },
      { variavel: 'indice_reajuste', rotulo: 'Índice de reajuste aplicado' },
      { variavel: 'percentual_reajuste', rotulo: 'Percentual do reajuste' },
      { variavel: 'valor_anterior', rotulo: 'Valor anterior do aluguel' },
      { variavel: 'valor_reajustado', rotulo: 'Novo valor do aluguel' },
      { variavel: 'mes_vigencia', rotulo: 'Mês de vigência do novo valor' },
    ],
    topicosClausulas: [
      'Identificação do contrato e do imóvel',
      'Índice e cálculo do reajuste',
      'Novo valor e mês de vigência',
      'Disposições gerais',
    ],
  },
  {
    id: 'ficha-inquilino-fiador',
    titulo: 'Ficha de Inquilino e Fiador',
    tituloNoPortal: 'Ficha de Inquilino e Fiador',
    finalidade:
      'Coletar os dados cadastrais do pretendente a locatário e do fiador para análise da locação.',
    partes: [
      { rotulo: 'Pretendente a locatário(a)', variavel: 'locatario_nome' },
      { rotulo: 'Fiador(a) indicado(a)', variavel: 'fiador_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Imóvel pretendido' },
      { variavel: 'locatario_documento', rotulo: 'Documento do pretendente' },
      { variavel: 'locatario_renda', rotulo: 'Renda mensal do pretendente' },
      { variavel: 'fiador_documento', rotulo: 'Documento do fiador' },
      { variavel: 'fiador_renda', rotulo: 'Renda mensal do fiador' },
      { variavel: 'referencias', rotulo: 'Referências pessoais/comerciais' },
    ],
    topicosClausulas: [
      'Dados do pretendente a locatário',
      'Dados do fiador',
      'Autorização de consulta cadastral',
      'Declaração de veracidade das informações',
      'Disposições gerais',
    ],
  },
  {
    id: 'auto-vistoria',
    titulo: 'Auto de Vistoria',
    tituloNoPortal: 'Auto de Vistoria',
    finalidade:
      'Registrar formalmente o estado do imóvel em uma vistoria (entrada, saída ou conferência).',
    partes: [
      { rotulo: 'Vistoriador(a) / responsável', variavel: 'vistoriador_nome' },
      { rotulo: 'Locatário(a) / ocupante', variavel: 'locatario_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Endereço do imóvel' },
      { variavel: 'tipo_vistoria', rotulo: 'Tipo de vistoria (entrada/saída/conferência)' },
      { variavel: 'data_vistoria', rotulo: 'Data da vistoria' },
      { variavel: 'estado_geral', rotulo: 'Estado geral constatado' },
      { variavel: 'observacoes', rotulo: 'Observações e avarias registradas' },
    ],
    topicosClausulas: [
      'Identificação do imóvel e da vistoria',
      'Estado dos ambientes e itens conferidos',
      'Avarias e observações',
      'Registro fotográfico anexo',
      'Disposições gerais',
    ],
  },
  {
    id: 'termo-vistoria',
    titulo: 'Termo de Vistoria',
    tituloNoPortal: 'Termo de Vistoria',
    finalidade:
      'Termo em que as partes reconhecem o estado do imóvel vistoriado, vinculado ao contrato de locação.',
    partes: [
      { rotulo: 'Locador(a) / administradora', variavel: 'locador_nome' },
      { rotulo: 'Locatário(a)', variavel: 'locatario_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Endereço do imóvel' },
      { variavel: 'tipo_vistoria', rotulo: 'Tipo de vistoria (entrada/saída)' },
      { variavel: 'data_vistoria', rotulo: 'Data da vistoria' },
      { variavel: 'estado_geral', rotulo: 'Estado geral reconhecido pelas partes' },
      { variavel: 'prazo_contestacao_dias', rotulo: 'Prazo para contestação (dias)' },
    ],
    topicosClausulas: [
      'Identificação do imóvel e do contrato',
      'Reconhecimento do estado do imóvel',
      'Prazo e forma de contestação',
      'Disposições gerais',
    ],
  },
  {
    id: 'controle-visitas',
    titulo: 'Controle de Visitas',
    tituloNoPortal: 'Controle de Visitas',
    finalidade:
      'Registrar as visitas de interessados a um imóvel, com data, visitante e corretor acompanhante.',
    partes: [
      { rotulo: 'Corretor(a) responsável', variavel: 'corretor_nome' },
      { rotulo: 'Visitante / interessado(a)', variavel: 'visitante_nome' },
    ],
    campos: [
      { variavel: 'imovel_endereco', rotulo: 'Endereço do imóvel visitado' },
      { variavel: 'data_visita', rotulo: 'Data da visita' },
      { variavel: 'horario_visita', rotulo: 'Horário da visita' },
      { variavel: 'visitante_contato', rotulo: 'Contato do visitante' },
      { variavel: 'observacoes', rotulo: 'Observações da visita' },
    ],
    topicosClausulas: [
      'Identificação do imóvel e da visita',
      'Registro de presença do visitante',
      'Uso dos dados do visitante',
      'Disposições gerais',
    ],
  },
  {
    id: 'prestacao-servicos-corretagem',
    titulo: 'Contrato de Prestação de Serviços de Corretagem Imobiliária',
    tituloNoPortal: 'Contrato de Prestação de Serviços de Corretagem Imobiliária',
    finalidade:
      'Registrar a prestação de serviços de corretagem imobiliária ao cliente, com escopo e remuneração.',
    partes: [
      { rotulo: 'Contratante / cliente', variavel: 'contratante_nome' },
      { rotulo: 'Corretor(a) / imobiliária contratada', variavel: 'corretor_nome' },
    ],
    campos: [
      { variavel: 'servico_descricao', rotulo: 'Descrição do serviço de corretagem' },
      { variavel: 'imovel_endereco', rotulo: 'Imóvel relacionado (se houver)' },
      { variavel: 'remuneracao', rotulo: 'Remuneração / comissão' },
      { variavel: 'prazo_meses', rotulo: 'Prazo do contrato (meses)' },
      { variavel: 'data_inicio', rotulo: 'Data de início' },
    ],
    topicosClausulas: [
      'Objeto e escopo dos serviços',
      'Obrigações do corretor',
      'Obrigações do contratante',
      'Remuneração e forma de pagamento',
      'Prazo e rescisão',
      'Disposições gerais',
    ],
  },
];

/** Catálogo de modelos de referência do CRECI-MS (17 itens, seção 12). */
export const CRECI_CATALOGO: CreciCatalogEntry[] = SPECS.map((spec) => ({
  id: spec.id,
  titulo: spec.titulo,
  tituloNoPortal: spec.tituloNoPortal,
  finalidade: spec.finalidade,
  partes: spec.partes.map((parte) => parte.rotulo),
  camposVariaveis: camposVariaveisDe(spec),
  fonteUrl: CRECI_MS_FONTE_URL,
  status: 'referencia_para_revisao',
  modelo: montarModelo(spec),
}));

/** Busca um item do catálogo pelo id; devolve null se não existir. */
export function buscarModeloCreci(id: string): CreciCatalogEntry | null {
  return CRECI_CATALOGO.find((entry) => entry.id === id) ?? null;
}

export interface InstanciaModeloCreci {
  /** Id do modelo instanciado. */
  modeloId: string;
  /** Status do modelo de origem (sempre referência para revisão). */
  status: CreciCatalogStatus;
  /** Texto com os marcadores substituídos pelos dados informados. */
  texto: string;
  /**
   * Variáveis sem valor informado: permanecem como {{nome}} no texto.
   * Nunca são preenchidas com dado inventado.
   */
  faltantes: string[];
}

const MARCADOR = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

/**
 * Instancia a estrutura de um modelo do catálogo com dados reais.
 *
 * Aceita o id do modelo ou o próprio item do catálogo. Valores vazios
 * (null, undefined ou texto em branco) contam como faltantes e o
 * marcador {{nome}} permanece no texto, para ficar visível o que falta.
 * O aviso de revisão NÃO é removido: instanciar não aprova o modelo.
 *
 * Lança erro se o id não existir no catálogo.
 */
export function instanciarModeloCreci(
  modeloOuId: string | CreciCatalogEntry,
  dados: Record<string, string | number | null | undefined>,
): InstanciaModeloCreci {
  const entry = typeof modeloOuId === 'string' ? buscarModeloCreci(modeloOuId) : modeloOuId;
  if (!entry) {
    throw new Error(`Modelo CRECI-MS não encontrado no catálogo: ${String(modeloOuId)}`);
  }

  const faltantes: string[] = [];
  const texto = entry.modelo.replace(MARCADOR, (marcador, chave: string) => {
    const valor = dados[chave];
    if (valor === null || valor === undefined || String(valor).trim() === '') {
      if (!faltantes.includes(chave)) faltantes.push(chave);
      return marcador;
    }
    return String(valor).trim();
  });

  return { modeloId: entry.id, status: entry.status, texto, faltantes };
}
