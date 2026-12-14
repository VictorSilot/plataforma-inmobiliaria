# Integrações externas — requisitos reais e estado atual

Este documento descreve o que cada integração externa exige **de verdade**
(contrato, credenciais, certificado, homologação) e o que já existe no
sistema. Regra da casa: **nada é simulado como real**. Onde a estrutura está
preparada mas a integração não está ativa, a tela e este documento dizem isso
explicitamente. Nenhum botão "publicar", "emitir" ou "transmitir" finge ter
feito algo que não fez.

Resumo do estado (migração 018):

| Integração | Estrutura no banco | Integração ativa |
| --- | --- | --- |
| Portais (OLX, VivaReal, ZAP, Imovelweb) | `portal_publications` | **Não** — falta contrato/credenciais de cada portal |
| Boletos bancários | `boletos` (status `rascunho`/`aguardando_banco`/…) | **Não** — falta convênio e API do banco |
| WhatsApp Business API | preferências de notificação (`notification_preferences`) | **Não** — falta conta Meta Business verificada e número |
| Assinatura eletrônica | — (documentos guardados como arquivos) | **Não** — falta contratar provedor ou usar gov.br |
| DIMOB (Receita Federal) | `dimob_records` + consolidação/validação + arquivo de teste | **Parcial** — consolida e valida; a transmissão é no programa oficial da Receita |

---

## 1. Portais imobiliários (OLX, VivaReal, ZAP, Imovelweb)

Publicar um imóvel num portal **não é** só apertar um botão: cada portal tem
seu próprio contrato comercial e seu próprio mecanismo técnico.

### O que cada um exige

- **VivaReal e ZAP** (Grupo OLX): contrato comercial de anunciante
  (plano pago por número de anúncios/destaques). A integração de catálogo é
  feita por **feed XML** no padrão do portal ou pela API de integração
  liberada para o anunciante contratado; o portal lê o feed periodicamente
  ou recebe as atualizações pela API com as credenciais da conta. Sem
  contrato ativo, não há credencial nem feed aceito.
- **OLX**: anúncios profissionais também passam por plano/contrato; a
  publicação em massa usa a integração/feed disponibilizada para anunciantes
  profissionais contratados, com as credenciais da conta.
- **Imovelweb** (QuintoAndar/Navent): contrato comercial próprio e
  integração por feed XML/API conforme o plano contratado, com credenciais
  da conta do anunciante.

### O que já existe no sistema

- Tabela `portal_publications` (imóvel × portal, `external_id`, status
  `preparado` / `aguardando_credenciais` / `publicado` / `pausado` / `erro`,
  `last_sync_at`, notas) — serve para registrar o estado de cada publicação.
- Os imóveis já têm código comercial (`commercial_code`) e vínculo com
  empresa associada, úteis para montar o feed.

### O que falta para ativar

1. Victor contratar o plano de anunciante em cada portal desejado.
2. Obter as credenciais/instruções de integração (feed XML ou API) de cada um.
3. Implementar o gerador de feed (ou o cliente da API) por portal, guardar as
   credenciais fora do frontend (variáveis de ambiente do servidor / função
   serverless — nunca no navegador) e só então marcar `publicado` quando o
   portal confirmar o anúncio (com o `external_id` real).

Enquanto isso, o status honesto é `preparado` ou `aguardando_credenciais`.

## 2. Boletos bancários

Emitir boleto registrado exige relação bancária formal; não existe emissão
"genérica" sem banco.

### O que é exigido

- **Conta PJ e convênio de cobrança** no banco escolhido (ex.: Caixa, Banco
  do Brasil, Bradesco, Itaú, Santander, Sicoob, Sicredi ou uma fintech de
  cobrança), com carteira/modalidade de cobrança registrada.
- **API de cobrança do banco** (cada banco tem a sua; alguns exigem
  certificado digital e-CNPJ e/ou homologação em ambiente de testes antes
  de liberar produção) ou, alternativamente, o **arquivo de remessa CNAB**
  (240/400) gerado e enviado pelo internet banking, com retorno processado
  depois.
- **Webhook/retorno** para saber que o boleto foi pago (baixa automática) —
  sem isso, a baixa é manual.
- As credenciais (client id/secret, certificado) ficam **no servidor**,
  nunca no frontend. Como este sistema é um frontend Vite + Supabase, a
  emissão real precisará de uma função serverless (ex.: Supabase Edge
  Function) que fale com o banco.

### O que já existe no sistema

- Tabela `boletos` ligada a contrato de locação, cobrança, locatário e
  imóvel, com valor, vencimento, `bank_provider`, `external_id`, código de
  barras, PDF e status (`rascunho`, `aguardando_banco`, `emitido`, `pago`,
  `cancelado`, `vencido`). É a estrutura de registro e acompanhamento.

### O que falta para ativar

1. Escolher o banco/fintech e abrir o convênio de cobrança.
2. Receber as credenciais de API (e certificado, se o banco exigir) e
   homologar.
3. Implementar a função serverless de emissão + webhook de pagamento.
   Só então um boleto pode passar de `rascunho`/`aguardando_banco` para
   `emitido` — com código de barras real devolvido pelo banco.

Nenhum boleto é "emitido" pelo sistema hoje; gerar um PDF com código de
barras inventado seria simulação e não é feito.

## 3. WhatsApp Business API

Mandar mensagem automática pelo WhatsApp da empresa (lembrete de aluguel,
boleto, visita) exige a API oficial da Meta — automação por WhatsApp Web
não oficial viola os termos e pode banir o número.

### O que é exigido

- **Conta Meta Business** (Business Manager) verificada, com a empresa
  (CNPJ) validada.
- **Número de telefone dedicado** para a API (não pode estar em uso no
  WhatsApp comum/WhatsApp Business app ao mesmo tempo; ao migrar, o número
  passa a viver na API).
- **Provedor de acesso** (BSP — Business Solution Provider) ou a Cloud API
  direta da Meta, com token de acesso guardado no servidor.
- **Templates de mensagem aprovados** pela Meta para mensagens iniciadas
  pela empresa fora da janela de 24h (ex.: cobrança, lembrete). Cada
  template passa por revisão e tem custo por conversa/mensagem conforme a
  categoria.
- **Webhook** para receber respostas e status de entrega, rodando num
  servidor/função serverless.
- Consentimento do cliente para contato (LGPD) — o CRM já registra
  consentimento e revogação por contato.

### O que já existe no sistema

- Telefones/WhatsApp nos contatos e nas associadas, consentimento LGPD no
  CRM e preferências de notificação por canal (`notification_preferences`,
  canal `whatsapp`).
- Links `wa.me` (abrir conversa manual) não precisam de API e são a forma
  honesta de contato hoje: quem envia é a pessoa, no próprio WhatsApp.

### O que falta para ativar

1. Criar/verificar a conta Meta Business e escolher BSP ou Cloud API.
2. Registrar o número dedicado e aprovar os templates.
3. Implementar o envio server-side + webhook, respeitando consentimento e
   preferências. Só então mensagens automáticas podem ser afirmadas.

## 4. Assinatura eletrônica

Assinar contrato de locação/venda com validade jurídica tem três caminhos
reais, com custos e pesos diferentes:

- **gov.br (assinatura eletrônica avançada, gratuita)**: cada signatário
  assina com a própria conta gov.br (nível prata/ouro). Não exige contrato
  com provedor; o sistema pode guardar o PDF assinado e registrar quem
  assinou e quando, mas a assinatura acontece no portal gov.br, fora daqui.
- **Provedor de assinatura eletrônica** (ex.: Clicksign, DocuSign, ZapSign,
  D4Sign): exige **contrato/plano pago** e chave de API no servidor; o
  provedor envia o link de assinatura, registra evidências (IP, data/hora,
  autenticação) e devolve o documento assinado via webhook.
- **Certificado digital ICP-Brasil (e-CPF/e-CNPJ)**: assinatura qualificada;
  exige certificado válido de cada signatário e ferramenta de assinatura
  compatível.

### O que já existe no sistema

- Documentos podem ser guardados como arquivos vinculados (contratos,
  contatos, perícias). Não há fluxo de assinatura embutido nem carimbo de
  "assinado" gerado pelo sistema.

### O que falta para ativar

1. Decidir o caminho (gov.br gratuito costuma bastar para começar).
2. Se for provedor: contratar o plano, obter a chave de API e implementar
   envio/webhook no servidor. O status "assinado" só pode ser gravado com a
   confirmação real do provedor (ou com o PDF assinado no gov.br anexado).

## 5. DIMOB — Declaração de Informações sobre Atividades Imobiliárias

A DIMOB é obrigação acessória das imobiliárias perante a **Receita
Federal**: declara, ano a ano, as locações administradas (locador,
locatário, imóvel, valores) e as intermediações de venda/compra
(alienante, adquirente, comissão). O prazo de entrega costuma ser o fim de
fevereiro do ano seguinte ao ano-calendário — confirme sempre o prazo e as
regras do ano no site da Receita, porque normas e leiautes mudam.

### Como a entrega real funciona

- A declaração é preenchida e transmitida no **programa DIMOB oficial da
  Receita Federal** (aplicativo próprio, com validação e transmissão pela
  internet, usando certificado digital ou código de acesso conforme as
  regras vigentes), que emite o **recibo de entrega**.
- Não existe "enviar a DIMOB" a partir deste sistema: quem transmite é o
  programa oficial (ou o contador, com os dados que daqui saírem).

### O que já existe no sistema (painel `/dimob`)

- Consolidação automática do ano a partir dos **contratos de locação**
  (um registro por mês vigente, com aluguel e comissão de administração
  quando o percentual está no contrato) e das **operações de venda**
  fechadas no ano (intermediação, com a comissão registrada).
- Validação de completude: partes presentes, **CPF/CNPJ válido** (dígitos
  verificadores) de locador/locatário/vendedor/comprador, imóvel vinculado
  e valores informados. Percentual não cadastrado aparece como pendência —
  nenhum valor é inventado.
- Salvamento da consolidação em `dimob_records` (substituindo apenas os
  registros ainda não transmitidos).
- **Arquivo de texto de teste** para conferência interna, com layout
  próprio documentado no cabeçalho e marcado como teste. Ele **não** é o
  leiaute oficial da Receita e **não** serve para transmissão — serve para
  conferir os números e, se quiser, passar os dados ao contador.
- Registro **manual** da transmissão: depois de transmitir no programa
  oficial, o usuário marca no painel e anota o recibo. O sistema nunca
  afirma ter transmitido.

### O que falta / cuidados

1. Manter CPF/CNPJ de todos os locadores, locatários, vendedores e
   compradores corretos no CRM — é a pendência mais comum.
2. Conferir com o contador: enquadramento da empresa, prazo do ano,
   tratamento de casos especiais (ex.: locação com mais de um locador,
   rescisões, valores recebidos em atraso).
3. Guardar o recibo oficial da entrega junto aos documentos da empresa.
