# Contratos de referência CRECI-MS (seção 12)

Catálogo em `src/features/contratos/creciCatalog.ts` (testes em
`creciCatalog.test.ts`). Este documento registra o que foi encontrado no
portal do CRECI-MS e como um modelo sai do estado de referência para o
uso comercial.

## O que foi encontrado no portal

Consulta feita em **14/12/2026** à página pública "Modelos de Contratos"
do CRECI-MS: <https://crecims.gov.br/modeloscontratos.php> — **acessível**
na data da consulta.

A página apresenta os modelos como material de apoio ao corretor de
imóveis e orienta que cada modelo seja ajustado conforme a necessidade.
Ela lista **42 links** de modelos. Os títulos, na ordem da página, são:

1. Auto de Vistoria
2. Autorização de Parceria Construtora
3. Carta Fiança
4. Carta Proposta de Compra de Imóvel
5. Comunicado de Reajuste do Valor de Aluguel
6. Contrato de Administração de Imóveis
7. Contrato de Cessão de Direitos e Obrigações
8. Contrato de Comodato
9. Contrato de Compra e Venda de Imóvel na Planta Financiado
10. Contrato de Compra e Venda de Imóvel Novo à Vista
11. Contrato de Compra e Venda à Vista
12. Contrato de Direito de Preferência para Inquilino - A
13. Contrato de Direito de Preferência para Inquilino - B
14. Contrato de Exclusividade para Stand de Vendas
15. Contrato de Intermediação da Administração
16. Contrato de Intermediação de Compra
17. Contrato de Intermediação de Locação
18. Contrato de Intermediação de Venda
19. Contrato de Locação Comercial
20. Contrato de Locação Residencial com Fiador
21. Contrato de Locação Residencial sem Garantia
22. Contrato de Parceria
23. Contrato de Parceria para Venda de Prazo Indeterminado
24. Contrato de Prestação de Serviço (Procurar Imóvel)
25. Contrato de Prestação de Serviço - Administração e Venda de Loteamento
26. Contrato de Prestação de Serviço - Stand de Vendas
27. Contrato de Prestação de Serviços (Levar Oferta)
28. Contrato de Prestação de Serviços de Corretagem Imobiliária
29. Contrato de Prestação de Serviços de Corretagem Imobiliária (entre empresa e corretor)
30. Controle de Visitas
31. Declaração de Comprador
32. Declaração de Venda
33. Distrado de Parceria _(grafia como aparece no portal)_
34. Distrado de Promessa de Compra e Venda _(grafia como aparece no portal)_
35. Ficha de Inquilino e Fiador
36. Kit Corretor
37. Locação Arbitral
38. Proposta de Locação
39. Recibo de Chaves e Rescisão Provisória
40. Rescisão Provisória de Locação
41. Termo de Vistoria
42. Venda Arbitral

### O que foi (e o que não foi) aproveitado

- **Aproveitados apenas os títulos** dos 17 modelos pedidos na seção 12:
  administração de imóveis; intermediação de compra, de venda e de
  locação; locação residencial com fiador e sem garantia; locação
  comercial; parceria; autorização de parceria com construtora; proposta
  de locação; carta proposta de compra; comunicado de reajuste; ficha de
  inquilino/fiador; auto de vistoria; termo de vistoria; controle de
  visitas; e prestação de serviços de corretagem. Cada item do catálogo
  guarda o título do portal em `tituloNoPortal` e aponta `fonteUrl` para
  a página do catálogo.
- **Nenhuma cláusula do site foi copiada.** Os arquivos individuais de
  cada modelo não foram incorporados, e as URLs individuais não foram
  registradas (para não inventar endereços não verificados). Quem for
  revisar um modelo deve abrir o arquivo correspondente a partir da
  página do CRECI-MS.
- Os demais 25 títulos da lista **não** entraram no catálogo. Se algum
  for necessário depois, entra pelo mesmo caminho: novo item com
  `status: 'referencia_para_revisao'` e estrutura própria.
- Nada neste catálogo afirma validade jurídica dos modelos, nem do
  portal nem das estruturas criadas aqui.

## O que o catálogo contém

Cada item de `CRECI_CATALOGO` tem: `id`, `titulo`, `tituloNoPortal`,
`finalidade`, `partes[]`, `camposVariaveis[]`, `fonteUrl`,
`status: 'referencia_para_revisao'` e `modelo`.

O `modelo` é uma **estrutura editável breve** em pt-BR, criada aqui:
título, aviso de revisão, seção de partes com variáveis `{{nome}}`,
quadro de dados variáveis, cláusulas numeradas **genéricas** (só o tema
de cada cláusula, marcadas `[REVISAR/APROVAR ANTES DE USO COMERCIAL]`),
local/data e assinaturas. `camposVariaveis` é exatamente o conjunto de
marcadores `{{nome}}` do texto (há teste garantindo isso).

Para preencher a estrutura com dados:

```ts
import { instanciarModeloCreci } from '@/features/contratos/creciCatalog';

const instancia = instanciarModeloCreci('locacao-comercial', {
  locador_nome: '…',
  locatario_nome: '…',
  // …
});
// instancia.texto: estrutura com os dados substituídos
// instancia.faltantes: variáveis sem valor (ficam como {{nome}} no texto)
```

Instanciar **não** aprova o modelo: o aviso de revisão permanece no
texto gerado, e variável sem valor nunca é preenchida com dado inventado.

## Como revisar e aprovar um modelo antes do uso comercial

Nenhum item deste catálogo pode ser usado com cliente enquanto estiver
como `referencia_para_revisao`. O caminho de aprovação de cada modelo:

1. **Baixar o modelo de referência** na página do CRECI-MS e comparar
   com a estrutura do catálogo (partes, dados e temas de cláusula).
   Registrar a data da consulta — o portal pode atualizar os arquivos.
2. **Redigir o texto completo** das cláusulas (a estrutura atual só tem
   os temas), adaptado à operação real da imobiliária: prazos, valores,
   garantias, multas, foro, dados do CRECI da empresa/corretor etc.
3. **Revisão jurídica**: um advogado revisa o texto contra a legislação
   aplicável ao tipo de contrato (por exemplo, locações, corretagem e
   proteção de dados pessoais na ficha de inquilino/fiador) e aprova ou
   pede ajustes. Esta etapa não é substituível pela leitura do modelo
   do portal.
4. **Registrar a aprovação**: quem revisou, quem aprovou, data e versão
   do texto aprovado. Só então o modelo aprovado entra no fluxo normal
   de modelos da plataforma (módulo de contratos), sem o aviso
   `[REVISAR/APROVAR ANTES DE USO COMERCIAL]`.
5. **Manter o catálogo como referência**: o item em `creciCatalog.ts`
   continua `referencia_para_revisao` (ele é o mapa de origem, não o
   documento aprovado). Mudanças no portal do CRECI-MS ou na legislação
   pedem nova revisão do modelo aprovado, com nova versão registrada.

Enquanto um modelo não passar por esse caminho, ele serve apenas para
estudo interno e planejamento dos campos que a plataforma precisa
coletar.
