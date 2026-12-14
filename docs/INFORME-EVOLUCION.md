# Informe final — Evolução do Sistema Imobiliário Mariel López

Data: 14/12/2026 · Partida local `e161f71` · Base remota esperada
`f4eab2961b951b432c334a974657250231e6b4a1` · **Não publicado**: aplicar
primeiro `db/migrations/018_evolucao_mariel_lopez.sql` no Supabase real
(dxaqxvkltjbzvdeqjine) e só depois push/deploy do frontend.

## 1. Auditoria
Ver `docs/AUDITORIA-EVOLUCION.md` (matriz por seção 2–27).

## 2. Preservado
Todos os 16 módulos, 56 tabelas, rotas, autenticação, convites (017),
portal público, homepage, RLS e dados existentes. Nenhuma tabela/coluna
removida ou renomeada; migração 018 apenas aditiva.

## 3. Corrigido/melhorado
- Logo oficial de Victor (`147471_0_arwf.png`, JPEG 677×449) como
  `src/assets/logo-mariel.jpg` + `public/logo-mariel.jpg`, sem deformar:
  cabeçalho do painel, dashboard, cartão de visita PDF, PDF de contratos.
- Sidebar hierárquica (§23): 12 categorias colapsáveis com ícones,
  hambúrguer, desktop expandido/recolhido (estado lembrado), móvel overlay,
  seção ativa destacada.
- Dashboard gerencial (§5) substitui o resumo da Etapa 2: plano do dia
  (visitas/tarefas), alertas (vencimento 30/15/7, atraso, repasses,
  clientes sem contato), 16 indicadores com filtros período/operação/corretor.
- CRM (§4): tipos de cliente múltiplos, orçamento, forma de pagamento,
  precisa financiamento; colunas de última/próxima atividade e funil.
- Cartão de visita do imóvel (§10): PDF vertical com logo, código, preço,
  áreas, quartos/suítes/banheiros/vagas, QR para `/portal/:id`,
  compartilhar WhatsApp — botão na ficha do imóvel.
- Reajuste (§15/16): simulador IPCA/IGP-M com índice informado da fonte
  oficial (IBGE/FGV), sem aplicar automaticamente; buckets de alerta 30/15/7.

## 4. Novo
- **Operações/vendas/comissões (§6)** `/operacoes`: estados
  estimada→contratada→devengada→parcial/recebida/pendente/cancelada,
  participações, líquido/saldo, gráficos mensais. Sem % inventado.
- **Associadas (§9)** `/associadas`: construtoras/imobiliárias, catálogo por
  associada, vínculo imóvel-empresa, % da Mariel por operação.
- **Regularização (§11)** `/regularizacao`: expedientes, fluxo por etapas,
  pendências, custos/honorários/saldo, alertas de prazo, histórico.
- **DIMOB (§17)** `/dimob`: painel anual, consolidação locações/intermediações,
  validação CPF/CNPJ, arquivo de **teste** (não serve para transmissão),
  registro manual de transmissão/recibo. Nunca afirma transmissão.
- **Funil e rodízio (§7)** `/funil`: 4 funis, mover com motivo + histórico,
  distribuição automática configurável com registro de atribuições.
- **Legislação (§24/25/26)** `/legislacao`: 15 fichas com fonte oficial e
  data de revisão, buscador, favoritos/notas, 12 procedimentos passo a passo
  conversíveis em expediente, 5 checklists documentais configuráveis.
  Sem artigos inventados; itens a confirmar marcados.
- **Notificações (§18)** `/notificacoes`: centro interno, marcar lida(s),
  preferências por usuário/canal/categoria. E-mail/WhatsApp só preferência:
  envio requer integração/credenciais.
- **Catálogo CRECI-MS (§12)**: portal oficial acessado em 14/12/2026
  (42 modelos); 17 modelos de referência com estrutura editável marcada
  `[REVISAR/APROVAR ANTES DE USO COMERCIAL]` — ver `docs/CONTRATOS-CRECI-MS.md`.
  Gerador/autocompletado/versionamento já existiam e foram preservados.

## 5. Banco de dados (migração 018, aditiva)
Colunas: contacts (client_kinds, budget_min/max, payment_method,
needs_financing, last/next_activity, funnel_operation/stage);
properties (partner_company_id, commercial_code, partner_commission_percent).
Tabelas novas (RLS por company_id): partner_companies, sales_operations,
rodizio_config, rodizio_assignments, funnel_history, regularization_cases,
dimob_records, boletos, portal_publications, notification_preferences,
legal_bookmarks, procedure_runs.

## 6. Integrações
Feitas: nenhuma externa nova. Preparadas/documentadas em
`docs/INTEGRACIONES.md`: portais OLX/VivaReal/ZAP/Imovelweb (contrato +
feed/API + credenciais), boletos bancários (convênio/API/webhook),
WhatsApp Business, firma eletrônica, DIMOB oficial. Nada simulado como real:
boletos nascem `rascunho`, publicações `preparado/aguardando_credenciais`.

## 7. Testes (14/12/2026)
- Suite completa: **715/715 testes, 87 arquivos** (antes 654; +61 novos).
- Typecheck limpo, ESLint limpo, build OK (aviso de chunk >500 kB pré-existente).
- `npm run verify:db`: TODO EN VERDE (inclui migração 018).
- `node scripts/rls-review.mjs`: TODO EN VERDE.
- Regressão: nenhum módulo anterior quebrado. Dados de teste só em tests/seed local.

## 8. Pendente / erros conhecidos
- Aplicar migração 018 no Supabase real e depois push/deploy (agente principal).
- Modelos CRECI-MS: revisar/aprovar juridicamente antes de uso comercial.
- URLs COFECI/CRECI-MS e algumas do Planalto: verificar em vivo (marcadas).
- Integrações externas aguardam credenciais/contratos (ver INTEGRACIONES.md).
- Logo é JPEG sobre branco (sem transparência); se houver versão PNG
  transparente, substituir mantendo o nome `logo-mariel.jpg`→ajustar import.
- Backup/restauração com dados reais continua pendente antes de dados reais.

## 9. Como usar (resumo)
Painel `/panel` = plano do dia + alertas + indicadores. Menu lateral por
categorias. Novos: Operações, Associadas, Regularização, DIMOB, Funil,
Legislação (+procedimentos/checklists), Notificações. Na ficha do imóvel:
"Cartão de visita (PDF)" e "Compartilhar no WhatsApp". Em Vencimentos:
simulador de reajuste. Checklist final: [x] auditoria [x] preservação
[x] testes [x] RLS [ ] migração 018 aplicada [ ] deploy [ ] revisão jurídica
dos modelos [ ] credenciais de integrações.
