# Auditoria — Projeto de Evolução do Sistema Imobiliário (Mariel López)

Data: 14/12/2026 · Commit de partida local: `e161f71` (Etapa 18, convites) ·
Base remota esperada: `f4eab2961b951b432c334a974657250231e6b4a1` ·
Árvore limpa no início (respaldo = histórico git + este commit de partida).

## Arquitetura real encontrada

- Vite + React 19 + TypeScript strict + React Router 7 (rotas descobertas
  automaticamente por `src/features/*/routes.tsx`) + TanStack Query +
  Tailwind v4 + Supabase (PostgreSQL/Auth/Storage) + pdf-lib.
- UI completa em pt-BR, responsiva (Android/tablet/desktop).
- 17 migrações, 56 tabelas públicas, RLS por `company_id`
  (`public.current_company_id()`), convites únicos por pessoa (017).
- Módulos: landing pública, portal público, CRM/clientes, imóveis/captações,
  corretores, visitas, contratos/modelos, locações/cobranças/repasses,
  vistorias, reparações, avaliações/PTAM, perícias, finanças, formulários
  públicos, WhatsApp/IA (simulação), auditoria/backups/LGPD, empresas/usuários.

## Matriz por seção da especificação

| Seção | Estado | Evidência / lacuna |
|---|---|---|
| 2 Identidade visual/logo | INCOMPLETO | Logo oficial não estava no projeto; aplicado nesta evolução (painel + PDFs) |
| 4 CRM especializado | INCOMPLETO | contacts/contact_profiles/interactions/tasks/documents existem; faltam tipos comprador…financiamento como classificação múltipla, orçamento, forma de pagamento, última/próxima atividade |
| 5 Dashboard gerencial | NÃO EXISTE | HomePage era só resumo da empresa (Etapa 2) |
| 6 Vendas e comissões | INCOMPLETO | commissions/commission_rules existem (locação); faltam operações de venda, estados estimada→recebida, participações, gráficos |
| 7 Rodízio e funil | NÃO EXISTE | Sem funil nem distribuição automática |
| 8 Portais | NÃO EXISTE | Portal próprio existe; OLX/VivaReal/ZAP/Imovelweb sem integração — documentar requisitos, feed preparado |
| 9 Construtoras/associadas | NÃO EXISTE | Sem tabela de parceiros nem vínculo imóvel-empresa |
| 10 Cartão de visita do imóvel | INCOMPLETO | Ficha/portal e visitas existem; falta PDF comercial com logo/QR e compartilhamento |
| 11 Regularização | NÃO EXISTE | Sem expedientes de regularização |
| 12 Contratos CRECI-MS | INCOMPLETO | Gerador/modelos/versionamento/PDF existem; falta catálogo de referência CRECI-MS e logo nos documentos |
| 13 Financeiro de locações | EXISTENTE FUNCIONANDO | rental_contracts/rent_charges/payments/receipts/settlements, regras de comissão |
| 14 Integração bancária/boletos | NÃO EXISTE | Documentar requisitos; estrutura de boletos preparada, sem simular emissão |
| 15 Multas/juros/reajustes | INCOMPLETO | Parâmetros por contrato + cálculo de mora existem; falta simulação de reajuste IPCA/IGP-M |
| 16 Alertas de contratos | INCOMPLETO | reminders/notifications existem; faltam alertas 30/15/7 e de reajuste/inadimplência no dashboard |
| 17 DIMOB | NÃO EXISTE | Sem módulo DIMOB |
| 18 Notificações | INCOMPLETO | notifications/reminders/WhatsApp simulado; falta centro interno + preferências por usuário |
| 19 Segurança/LGPD | EXISTENTE FUNCIONANDO | RLS, papéis, convites, auditoria, consentimentos, exportação/anonimização |
| 20 Testes | EXISTENTE FUNCIONANDO | 654 testes, verify:db, rls-review (ampliar nesta evolução) |
| 23 Sidebar hierárquica | INCOMPLETO | Menu plano com hambúrguer só no móvel; faltam categorias colapsáveis e recolher no desktop |
| 24 Biblioteca jurídica | NÃO EXISTE | Sem seção Legislação |
| 25 Procedimentos internos | NÃO EXISTE | Sem manuais/checklists reutilizáveis |
| 26 Integração menu/CRM/biblioteca | NÃO EXISTE | Depende de 23/24/25 |

Nada foi removido: todas as rotas, tabelas e módulos existentes são preservados.
Migrações novas apenas aditivas (018+).
