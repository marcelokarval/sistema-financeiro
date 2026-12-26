# FinanceApp Quiet — Implementation Plan

Bridge task contract: 1
Bridge rule contract: 1

**Goal:** entregar os nove destinos aprovados com leitura, gravação e conferência reais.

**Architecture:** App Router e Zustand coordenam destino/contexto e preferências. A camada compartilhada preserva aparência e semântica; domínios mantêm fórmulas, mensagens e efeitos conforme APIs Prisma.

**Tech Stack:** Bun 1.4.2, Next, React, TypeScript, Tailwind, next-intl, Radix, SQLite já instalados.

**Spec:** [desenho e matriz](design.md), [interface](specs/interface-quiet-financial-os/spec.md), [integridade](specs/integridade-fluxos-financeiros/spec.md).

**Skill mapping and observed invocation:** `writing-plans` invocada nativamente para `superpowers:writing-plans`; `openspec-ff-change`, `brainstorming`, `project-documentation` e `opencode-native-orchestration` invocadas. Bundle de usuário `$HOME/.local/share/openspec/schemas/superpowers-bridge`, versão 2, contratos de tarefa e regra, planning, preflight, candidate, verify e task_dag. Forma de execução: subagent-driven-development; progresso apenas em tasks.md.

## Global Constraints

Cada ID usa um dono e revisão independente nova conforme tasks.md. Base e entradas congeladas em tasks.md e brainstorm.md. Respeitar AGENTS global e local. Cada lista de escrita delimita arquivos autorizados; criação opcional só quando consumida. Refinar antes de ampliar e reconciliar manifesto explícito antes de candidate. Fora das listas, apenas coordenação mantém a mudança e provas em `.tmp/quiet-prod/` e `download/qa-quiet-prod/`. Não editar ui, baseline, dados reais, schema ou evidências anteriores. Sem instalações, commits, worktrees ou publicação.

Em cada ID: escrever primeiro o teste nomeado de comportamento com os contrastes abaixo, executar e observar a falha pelo motivo previsto antes do código, implementar o mínimo, repetir até passar e refatorar mantendo a prova. Comando RED/GREEN: `openchamber-heavy wait "Quiet ID"` com timeout curto e `openchamber-heavy claim TICKET -- $HOME/.bun/bin/bun --no-env-file test ARQUIVO` com o teste especificado por ID e dependências pertinentes, um ticket por execução. Sem execução de build, suíte ou stand fora da fila. Anotar comando, asserção, resultado, arquivos, bytes, bloqueios e liberação. Registrar candidatos e revisores em tasks.md, RED/GREEN e pares de política em evidence.json; não confundir testes previstos com provas. Detalhes de execução podem usar arquivos listados de testes existentes mantendo cobertura equivalente ou maior. Revisão do delta e novos arquivos, referências visuais e cenários em seguida. Parar em deriva dos insumos, reserva concorrente ou falha de gate; coordenação reconcilia antes de retomar. Testes das telas usam renderWithIntl/IntlTestWrapper, `pt/es/en`, BRL e dias civis. Manter travas de envio, fechamento de mesma abertura, distinção entre erro, vazio, zero, recorte vazio, releitura pendente e resposta incerta, foco sobrevivente e proteção da máscara nas ações. Usar componentes compartilhados, `cn`, temas claro/escuro, sem framer-motion. Verificação visual e de persistência por família na integração, sem atribuir evidência de outra tela.

## Review Focus

- Atalho para parcela posterior versus primeira em aberto: 1.2 e 2.8 preservam o ID selecionado.
- Troca de idioma ou socket durante rascunho: 2.1 e 3.1 preservam estado e foco.
- Máscara ao abrir portal ou exportar: 1.1, 2.1, 2.9 e 3.1 impedem exposição indireta.
- Erro após gravação confirmada versus perda da resposta: 1.1 e 2.3 distinguem nova leitura e conferência.
- Valores grandes e strings longas a 320 px: 1.1, 2.4 e 3.1 preservam inteiros e ação alcançável.

## Task 1.1: Fundação visual e contrato de interação

- Outcome: Primitivos reais de cabeçalho, métricas, tabela responsiva, filtros, privacidade, feedback e destino consumíveis pelos nove fluxos.
- Owner/resolver: executor de fundação; coordenação congela exports para consumidores.
- Inputs: HTML linhas 6–55 e 301–365, contrato Quiet, store e primitivos existentes.
- Depends on: none
- Needs: none
- Produces: quiet-ui
- Write paths: docs/reference/design-system.premium-theme.css, src/app/globals.css, src/app/quiet-tokens.test.ts, src/components/shared/finance-dialog-shell.tsx, src/components/shared/finance-metric.tsx, src/components/shared/finance-row.tsx, src/components/shared/finance-progress.tsx, src/components/shared/query-panel.tsx, src/components/shared/quiet-layout.tsx, src/components/shared/quiet-filters.tsx, src/components/shared/quiet-feedback.tsx, src/components/shared/quiet-foundation.test.tsx, src/lib/store.ts, src/lib/store.test.ts, src/lib/quiet-format.ts, src/messages/pt/shared.json, src/messages/es/shared.json, src/messages/en/shared.json
- Exclusions: src/components/ui, src/app/page.tsx, src/app/api
- Shared resources: quiet-contract
- Acceptance: `src/components/shared/quiet-foundation.test.tsx` e store.test.ts cobrem máscara sem número no DOM/aria, revelar/cancelar, filtros coerentes, releitura só GET, navegação por dois filhos do mesmo pai e formatação decimal. Teste de tokens mede contraste e pares exatos nos dois temas.
- Stop: export incompatível com chamadas vigentes ou arranjo que remonta formulário.
- Resume: preservar interface pública e conferir regressões existentes antes de congelar.

Rule scenario: BR-QUIET => AC-HIDE
Rule scenario: BR-QUIET => AC-SHOW
Rule scenario: BR-QUIET => AC-READBACK
Rule scenario: BR-QUIET => AC-WRITE
Rule readiness: ready

Acrescentar à store `QuietTarget` com `view: ViewType`, opcionais `id`, `childId`, `categoryId`, `cardId`, `tool`, `receiptType`; `navigateTo(target: QuietTarget): void`, `target: QuietTarget | null`, `clearTarget(): void`, `compact: boolean`, `setCompact(value: boolean): void`, `refreshVersion: number`, `refresh(): void`. Ferramentas: calendar, recurring, reports, receipts, projection, advisor, budget, activity, agenda; recibos transaction/purchase. Preservar seletores existentes. `id` é o registro/pai, `childId` a transação/parcela. Expor `QuietHeading`, `QuietStrip`, `QuietTable` em quiet-layout; `QuietFilters` controlado com busca, chips, abas e painel opcional; `useQuietPrivacy` com `showValues` e `guard(action: () => void)` e diálogo compartilhado montável na raiz, `QuietFeedback` com ação de releitura; `parseQuietAmount(value: string, locale: string): number | null` para `1.234,56` versus `1,234.56`, sem interpretação parcial. Documentar assinaturas efetivas para os próximos IDs. Separar o corpo do rodapé do shell e tratar reflow, safe area, foco, reduced motion e densidade herdada.

## Task 1.2: Projeções reais e controles de integridade

- Outcome: Rotas com identidade, bases financeiras e relações suficientes para os fluxos; gravação unilateral protegida.
- Owner/resolver: executor de API; Lead resolve somente mudança econômica adicional.
- Inputs: schema Prisma, testes de rotas e contratos de datas e transferências; catálogos API separados dos de cliente.
- Depends on: none
- Needs: none
- Produces: quiet-api
- Write paths: src/app/api/transactions/route.ts, src/app/api/transactions/route.test.ts, src/app/api/categories/route.ts, src/app/api/categories/route.test.ts, src/app/api/installments/route.ts, src/app/api/installments/portfolio.test.ts, src/app/api/consortiums/route.ts, src/app/api/consortiums/validation.test.ts, src/app/api/upcoming-bills/route.ts, src/app/api/upcoming-bills/route.test.ts, src/app/api/dashboard/route.ts, src/app/api/dashboard/route.test.ts, src/app/api/accounts/route.ts, src/app/api/accounts/route.test.ts, src/app/api/cards/route.ts, src/app/api/cards/route.test.ts, src/messages/pt/api.json, src/messages/es/api.json, src/messages/en/api.json, src/lib/quiet-due.ts
- Exclusions: prisma, src/components, src/lib/store.ts
- Shared resources: api-contract
- Acceptance: `src/app/api/transactions/route.test.ts`, categories, upcoming-bills, dashboard e demais testes vizinhos provam casos BR-LINKS e BR-DUE, zero e recorte, sem dependência de dados pessoais.
- Stop: necessidade de schema, nova ordem de baixa ou inferência de sentido.
- Resume: projeção comprovada a partir dos registros existentes e compatibilidade dos GETs.

Rule scenario: BR-LINKS => AC-TRANSFER
Rule scenario: BR-LINKS => AC-ORDINARY
Rule scenario: BR-LINKS => AC-LINKED
Rule scenario: BR-LINKS => AC-FREE
Rule scenario: BR-DUE => AC-DUE
Rule scenario: BR-DUE => AC-NODUE
Rule readiness: ready

Testar PUT/DELETE com valor original TRANSFER e conversão indevida, vizinho válido, categoria só com limite e livre, hoje/ontem/amanhã/fim de mês e pai encerrado. Validar na operação de escrita atômica, erro 4xx localizado. Acrescentar `_count` de relações relevantes (oito em Category), `recordId: string`, `childId?: string`, `installmentNumber?: number`, `installmentCount?: number` no feed e `nextInstallment: {id: string; dueDate: Date; amount: number; installmentNumber: number} | null` nas duas carteiras, sem filhos integrais extras. Preservar nomes do contrato anterior. Em dashboard separar `expenseTransactions`/`expensePurchases` numéricos usando somas disponíveis, crédito somente nas métricas de crédito. Fornecer contagens para explicar exclusões de contas/cartões. Não modificar o POST genérico nem a persistência de baixas. Entregar mapa exato de DTOs e provas de não escrita.

## Task 2.1: Navegação, busca e preferências

- Outcome: Shell fiel com histórico, nove destinos e busca de registros sem perda de contexto.
- Owner/resolver: executor de shell; coordenação confere integração com ferramentas.
- Inputs: HTML shell, more, search, settings, capturas 01, 04, 10 e testes de navegação.
- Depends on: 1.1
- Needs: 1.1 => quiet-ui
- Produces: shell
- Write paths: src/app/page.tsx, src/components/finance/app-header.tsx, src/components/finance/app-overlays.tsx, src/components/finance/sidebar.tsx, src/components/finance/mobile-nav.tsx, src/components/finance/quick-actions.tsx, src/components/finance/global-search.tsx, src/components/finance/global-search-result.tsx, src/components/finance/notification-panel.tsx, src/components/finance/quiet-preferences.tsx, src/components/finance/quiet-navigation.test.tsx, src/components/finance/quiet-transversal.test.tsx, src/components/finance/quiet-shell.test.tsx, src/messages/pt/shell.json, src/messages/es/shell.json, src/messages/en/shell.json, src/messages/pt/notifications.json, src/messages/es/notifications.json, src/messages/en/notifications.json, src/messages/pt/common.json, src/messages/es/common.json, src/messages/en/common.json
- Exclusions: src/lib/store.ts, src/components/ui
- Shared resources: page-composition
- Acceptance: `src/components/finance/quiet-shell.test.tsx` e quiet-navigation verificam ctrl/meta K, setas, Enter, Escape, categoria, conta/filho, poupança e recorrência, fontes indisponíveis, máscara, voltar e refresh sem desmontar.
- Stop: seletor sem alvo seguro ou regressão da escolha explícita.
- Resume: limpar alvo ausente, sinalizar escopo e restaurar foco ao destino correto.

Aplicar `navigateTo` e histórico sem loop; manter hash de destinos navegáveis sem valores privados e restaurar filtros ao voltar. Renderizar utilidades e CTA Nova transação secundário fora do Resumo. Integrar diálogo de privacidade, preferências, densidade no documento, Ferramentas via target e atividade recente com leitura local. Passar refresh por store sem key de remontagem. Manter LanguageSwitcher, X único e indicador de socket. Testar busca cancelada e indisponibilidade parcial sem seleção invisível ou saldo pesquisável sob máscara.

## Task 2.2: Resumo e compromissos

- Outcome: Posição, fluxo, atividade, orçamento e agenda reais em grade responsiva, com acesso à origem.
- Owner/resolver: executor de Resumo; coordenação valida origem com as carteiras.
- Inputs: HTML home, chart, activity, openAgenda e capturas 01, 02, 04, 06.
- Depends on: 1.1, 1.2
- Needs: 1.1 => quiet-ui
- Needs: 1.2 => quiet-api
- Produces: summary
- Write paths: src/components/finance/dashboard-view.tsx, src/components/finance/dashboard-view.test.tsx, src/components/finance/dashboard-query.ts, src/components/finance/dashboard-query.test.ts, src/components/finance/upcoming-bills.tsx, src/components/finance/monthly-budget-tracker.tsx, src/components/finance/monthly-budget-editor.tsx, src/components/finance/quiet-summary.test.tsx, src/components/finance/quiet-flow.tsx, src/components/finance/quiet-activity.tsx, src/messages/pt/dashboard.json, src/messages/es/dashboard.json, src/messages/en/dashboard.json, src/messages/pt/goals.json, src/messages/es/goals.json, src/messages/en/goals.json, src/components/finance/budget-goals.tsx, src/components/finance/quiet-goals-health.test.tsx, src/app/api/purchases/route.ts, src/app/api/purchases/route.test.ts
- Exclusions: src/app/page.tsx, src/app/api/dashboard
- Shared resources: dashboard-content
- Acceptance: `src/components/finance/quiet-summary.test.tsx` contrasta barras versus série, folga versus 260%, dados parciais, ID de origem, prioridade móvel e máscara sem tooltip.
- Stop: atividade parcial apresentada como total ou vínculo inseguro.
- Resume: rotular amostra e consultar coleção completa no detalhe; confiar nos IDs reais.

Rule scenario: BR-SUMMARY => AC-OVER
Rule scenario: BR-SUMMARY => AC-RANGE
Rule readiness: ready

Separar Agora, No período e A pagar com atalhos focáveis e urgência textual. Calcular consumo por spent e limite, sem reutilizar percentage truncado. Série com tabela e começo mensal explícito, atividade com linhas inteiras e acesso à seleção. Manter children e widgets secundários, atalhos por `target.tool`, sem perder edição de limites. Oferecer agenda completa com hoje/atraso e navegação tipada.

Refinamento 1: manter o recorte do servidor (spec robustez-api-datas-e-schema). GET de purchases aceita from/to opcionais, mesmo corte de dashboard/transactions sem alteração da exibição civil. Provar limites Bahia/UTC. `dashboard-query.ts` exporta `PurchaseRangeTarget` estendendo `QuietTarget` com `view: 'purchases'`, `from: string`, `to: string` e guard de tipo para 2.4 consumir a composição com o mesmo recorte. Releitura de BudgetGoalsWidget por recurso preserva rascunho.

## Task 2.3: Contas e extrato

- Outcome: Contas com extrato contextual e transferência conferível sem edição unilateral.
- Owner/resolver: executor de Contas; coordenação reconcilia com API.
- Inputs: HTML statement, transfer, edit e captura 07.
- Depends on: 1.1, 1.2
- Needs: 1.1 => quiet-ui
- Needs: 1.2 => quiet-api
- Produces: accounts
- Write paths: src/components/finance/accounts-view.tsx, src/components/finance/account-picker.tsx, src/components/finance/account-transaction-fields.tsx, src/components/finance/account-transfer-dialog.tsx, src/components/finance/quiet-statement.tsx, src/components/finance/quiet-statement.test.tsx, src/components/finance/quiet-accounts-cards.test.tsx, src/messages/pt/accounts.json, src/messages/es/accounts.json, src/messages/en/accounts.json
- Exclusions: src/app/api, src/components/finance/cards-view.tsx
- Shared resources: account-card-tests
- Acceptance: `src/components/finance/quiet-statement.test.tsx` verifica AC-STATEMENT, conta vazia versus erro, falha mensal, confirmação recusada, sucesso com GET falho e resposta incerta sem repetir gravação.
- Stop: associação de transferência inferida ou falha que exibe saldo zero.
- Resume: usar tipo neutro, comunicar erro e permitir nova consulta.

Rule scenario: BR-LEDGER => AC-STATEMENT
Rule readiness: ready

Compor lista por situação/tipo, extrato por conta ou categoria transversal, período, busca, filtros, ordenação, subtotal, limpeza e alvo por childId. Abrir recibo pelo target. Preservar edição de vínculo legado por omissão; antecipar efeito de excluir, registrar e transferir. Valor insuficiente tem erro associado; reler ambas as contas. CSV identificado por escopo e protegido.

## Task 2.4: Cartões e compras

- Outcome: Crédito, débito e histórico coerentes com recorte e gravação por itens.
- Owner/resolver: executor de cartões e compras; coordenação valida links cruzados.
- Inputs: HTML collection 2/3, purchaseItems, edit, capturas 03, 05, 11, 4-debito e 5-tipo. Consumir PurchaseRangeTarget da composição e recorte from/to do GET, preservando a base integral identificada.
- Depends on: 1.1, 1.2, 2.2
- Needs: 2.2 => summary
- Needs: 1.1 => quiet-ui
- Needs: 1.2 => quiet-api
- Produces: purchases
- Write paths: src/components/finance/cards-view.tsx, src/components/finance/card-editor.tsx, src/components/finance/purchases-view.tsx, src/components/finance/purchase-editor.tsx, src/components/finance/purchase-items-editor.tsx, src/components/finance/quiet-purchase-detail.tsx, src/components/finance/quiet-card-purchases.test.tsx, src/components/finance/quiet-accounts-cards.test.tsx, src/components/finance/quiet-purchases-categories.test.tsx, src/messages/pt/cards.json, src/messages/es/cards.json, src/messages/en/cards.json, src/messages/pt/purchases.json, src/messages/es/purchases.json, src/messages/en/purchases.json
- Exclusions: src/app/api, src/components/ui
- Shared resources: account-card-tests, purchase-category-tests
- Acceptance: `src/components/finance/quiet-card-purchases.test.tsx` cobre débito legado, clipboard rejeitado, três unidades, linha incompleta, edição sem itens, filtros e recorte exportado.
- Stop: total da prévia diverge do envio, descarte de itens ou perda de data civil.
- Resume: uma fonte de itens válidos e omissão explícita no caso legado.

Rule scenario: BR-LEDGER => AC-CARD
Rule scenario: BR-LEDGER => AC-ITEMS
Rule scenario: BR-LEDGER => AC-META
Rule readiness: ready

Separar tabelas por crédito e débito com histórico e navegação bidirecional. Aplicar data, cartão, categoria inclusive ausente, estabelecimento, ordenação e busca à mesma coleção de ranking e métricas. Exibir subtotais, notas, recibo; editar compra longa com total/ações fora da rolagem, foco ao remover linha, sem validar campo desativado. Proteger exportação e evitar interpretar conteúdo de usuário como fórmulas CSV.

## Task 2.5: Categorias e vínculos

- Outcome: Consulta de dependências verificadas e navegação por uso.
- Owner/resolver: executor de categorias; coordenação confere consumidores.
- Inputs: HTML usage, collection 4, dependency e modelo Category.
- Depends on: 1.1, 1.2
- Needs: 1.1 => quiet-ui
- Needs: 1.2 => quiet-api
- Produces: categories
- Write paths: src/components/finance/categories-view.tsx, src/components/finance/category-editor.tsx, src/components/finance/quiet-category-links.test.tsx, src/components/finance/quiet-purchases-categories.test.tsx, src/messages/pt/categories.json, src/messages/es/categories.json, src/messages/en/categories.json
- Exclusions: src/app/api, src/components/finance/purchases-view.tsx
- Shared resources: purchase-category-tests
- Acceptance: `src/components/finance/quiet-category-links.test.tsx` comprova vínculo só de limite, contagem incompleta, categoria livre e destino por categoryId.
- Stop: contador desconhecido interpretado como zero.
- Resume: consultar antes de confirmar e declarar indisponibilidade se necessário.

Rule scenario: BR-LEDGER => AC-USAGE
Rule readiness: ready

Busca, tipo, nome/uso, tabela com contagens nomeadas, abrir vínculo por id e aplicar categoryId em Contas/Compras. Preservar ícone/cor, editar nome com vínculo, impedir exclusão ou troca do tipo protegido e mostrar efeito no registro livre.

## Task 2.6: Carteira de investimentos

- Outcome: Posição e diferença rotuladas, movimentações com efeitos reais.
- Owner/resolver: executor de investimentos; coordenação confere escopos.
- Inputs: HTML collection 5, movement e rota investments/transactions.
- Depends on: 1.1
- Needs: 1.1 => quiet-ui
- Produces: portfolio
- Write paths: src/components/finance/investments-view.tsx, src/components/finance/investment-entry-editor.tsx, src/components/finance/investment-editor.tsx, src/components/finance/investment-delete-confirmation.tsx, src/components/finance/quiet-position.test.tsx, src/components/finance/quiet-investment-mutations.test.tsx, src/components/finance/quiet-investments-installments.test.tsx, src/messages/pt/investments.json, src/messages/es/investments.json, src/messages/en/investments.json
- Exclusions: src/app/api, src/components/finance/portfolio-i18n.ts
- Shared resources: portfolio-tests
- Acceptance: `src/components/finance/quiet-position.test.tsx` verifica diferença, base zero, ETF, Outros, erro parcial e efeitos de compra/aporte, venda, dividendo e taxa conforme tipos reais.
- Stop: retorno anualizado inferido ou dividendo duplicado.
- Resume: usar fórmulas do handler e base registrada.

Rule scenario: BR-ASSETS => AC-POSITION
Rule readiness: ready

Compor indicadores, filtro de todos os tipos, busca por ativo/ticker/corretora, ordenação e histórico pelo ID. Explicar fórmula e ausência de base; abrir movimento com prévia de posição e investido. Distinguir exclusão de histórico de ação de abrir.

## Task 2.7: Metas independentes

- Outcome: Caixinhas com prazo, referência e aporte verificável.
- Owner/resolver: executor de Caixinhas; coordenação verifica saldo externo.
- Inputs: HTML collection 8 e contribute, captura 08, rota savings/deposit.
- Depends on: 1.1
- Needs: 1.1 => quiet-ui
- Produces: goals
- Write paths: src/components/finance/savings-view.tsx, src/components/finance/savings-goal-editor.tsx, src/components/finance/savings-contribution-dialog.tsx, src/components/finance/quiet-goal.test.tsx, src/components/finance/quiet-consortiums-savings.test.tsx, src/messages/pt/savings.json, src/messages/es/savings.json, src/messages/en/savings.json
- Exclusions: src/app/api, src/components/finance/portfolio-i18n.ts
- Shared resources: savings-tests
- Acceptance: `src/components/finance/quiet-goal.test.tsx` cobre meta com e sem vínculo, atingida, sem prazo, aporte único e reconsulta.
- Stop: efeito alegado em conta ou rendimento calculado sem fonte.
- Resume: preservar apenas incremento da meta e texto informativo.

Rule scenario: BR-ASSETS => AC-GOAL
Rule readiness: ready

Mostrar registrado, planejado, faltante, situação e referência; busca, filtros por tipo/situação/prazo e ordenação por prioridade/faltante. Abrir alvo por ID, editar opcionais sem alterar saldo, confirmar antes/depois da meta e reler.

## Task 2.8: Parcelas e consórcios

- Outcome: Agenda e baixa com identidade preservada nas duas carteiras.
- Owner/resolver: executor de obrigações; coordenação confere ligação ao Resumo.
- Inputs: HTML show, pay, capturas 09 e séries 1, 2, 3; handlers de baixa.
- Depends on: 1.1, 1.2
- Needs: 1.1 => quiet-ui
- Needs: 1.2 => quiet-api
- Produces: obligations
- Write paths: src/components/finance/installments-view.tsx, src/components/finance/installment-plan-editor.tsx, src/components/finance/installment-delete-confirmation.tsx, src/components/finance/consortiums-view.tsx, src/components/finance/consortium-editor.tsx, src/components/finance/consortium-installment-payment.tsx, src/components/finance/consortium-delete-confirmation.tsx, src/components/finance/quiet-obligations.test.tsx, src/components/finance/quiet-investments-installments.test.tsx, src/components/finance/quiet-consortiums-savings.test.tsx, src/components/finance/quiet-investment-mutations.test.tsx, src/lib/consortium-selection.ts, src/lib/installment-selection.ts, src/messages/pt/installments.json, src/messages/es/installments.json, src/messages/en/installments.json, src/messages/pt/consortiums.json, src/messages/es/consortiums.json, src/messages/en/consortiums.json
- Exclusions: src/app/api, prisma
- Shared resources: portfolio-tests, savings-tests
- Acceptance: `src/components/finance/quiet-obligations.test.tsx` verifica AC-PAY, AC-STALE, fim de mês, hoje, contagem versus dinheiro, ausência de assembleia e prefixo único.
- Stop: parcela selecionada substituída por padrão ou nova sequência imposta.
- Resume: identidade pai/filho conferida em abertura, confirmação e releitura.

Rule scenario: BR-ASSETS => AC-PAY
Rule scenario: BR-ASSETS => AC-STALE
Rule readiness: ready

Implementar busca, filtros e ordem, próxima aberta, detalhe por ID e agenda completa. Prévia de principal, soma, mensal, diferença, datas e taxa informada. Em consórcio separar acumulado, soma paga, progresso por quantidade e assembleia. Provar que selecionar 9 quando 8 está aberta não envia 8 e que trocar pai impede envio antigo. Não debitar conta.

## Task 2.9: Ferramentas na origem

- Outcome: Ferramentas acionáveis por contexto, recorrência certa e recibo integral só após revelação.
- Owner/resolver: executor de ferramentas; coordenação integra atalhos.
- Inputs: HTML toolButtons, recurrences, receipt e capacidades reais dos widgets.
- Depends on: 1.1, 2.1, 2.2
- Needs: 1.1 => quiet-ui
- Needs: 2.1 => shell
- Needs: 2.2 => summary
- Produces: tools
- Write paths: src/app/page.tsx, src/components/finance/quiet-tools.tsx, src/components/finance/receipt-generator.tsx, src/components/finance/receipt-preview.tsx, src/components/finance/receipt-fields.ts, src/components/finance/recurring-transactions.tsx, src/components/finance/recurring-transaction-editor.tsx, src/components/finance/financial-calendar.tsx, src/components/finance/financial-calendar-grid.tsx, src/components/finance/financial-reports.tsx, src/components/finance/balance-projection.tsx, src/components/finance/ai-advisor.tsx, src/components/finance/quiet-tools.test.tsx, src/components/finance/quiet-recurring-receipts.test.tsx, src/messages/pt/receipts.json, src/messages/es/receipts.json, src/messages/en/receipts.json, src/messages/pt/recurring.json, src/messages/es/recurring.json, src/messages/en/recurring.json, src/messages/pt/analytics.json, src/messages/es/analytics.json, src/messages/en/analytics.json
- Exclusions: src/components/ui, src/app/api
- Shared resources: page-composition, dashboard-content
- Acceptance: `src/components/finance/quiet-tools.test.tsx` exercita recibo fora dos 20 recentes, cópia/TXT com mesmo total, privacidade, recorrência pelo ID, foco e ferramentas sem consulta automática de assistente.
- Stop: ferramenta duplicada, contexto perdido ou exportação indevida.
- Resume: usar renderer único e abrir ID consultado.

Conectar `target.tool` ao componente real em vez de simulações. Preservar widgets anteriores, alternativas de consulta e filtros. Resolver recibo de conta/compra por tipo e ID e recorrência por ID; bloquear saídas integrais sob máscara. Testar rejeição de clipboard e de leitura.

## Task 3.1: Integração da jornada e documentação

- Outcome: Travessia entre destinos e retorno com restauração de foco e filtros, evidência de produto e documentação coerente.
- Owner/resolver: executor de integração; coordenação possui gates, QA, evidências e revisão final.
- Inputs: matriz do desenho, relatório e contrato vigente, testes de regressão e seed sintético.
- Depends on: 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9
- Needs: 2.3 => accounts
- Needs: 2.4 => purchases
- Needs: 2.5 => categories
- Needs: 2.6 => portfolio
- Needs: 2.7 => goals
- Needs: 2.8 => obligations
- Needs: 2.9 => tools
- Produces: product
- Write paths: src/app/page.tsx, src/lib/store.ts, src/components/finance/quiet-journey.test.tsx, src/components/finance/quiet-journey.qa.mjs, src/components/finance/quiet-core-residuals.test.tsx, src/i18n/invariants.test.ts, src/components/finance/quiet-navigation.test.tsx, src/components/finance/language-switcher.test.tsx, src/components/finance/conditional-classes.test.tsx, README.md, docs/reference/design-system.contract.md, docs/reference/frontend-componentization-coverage.md, download/README.md, src/components/shared/quiet-filters.tsx, src/components/finance/app-header.tsx, src/app/globals.css, src/messages/pt/shared.json, src/messages/es/shared.json, src/messages/en/shared.json, src/messages/pt/api.json, src/messages/es/api.json, src/messages/en/api.json, src/app/api/upcoming-bills/route.test.ts, src/components/finance/cards-view.tsx, src/components/finance/quiet-card-purchases.test.tsx, src/app/api/quick-stats/route.ts, src/app/api/quick-stats/route.test.ts, src/app/api/networth/route.ts, src/app/api/networth/route.test.ts, src/app/api/insights/route.ts, src/app/api/insights/route.test.ts, src/app/api/advisor/route.ts, src/app/api/advisor/route.test.ts, src/app/api/achievements/route.ts, src/app/api/achievements/route.test.ts, src/app/api/transfer/route.ts, src/app/api/transfer/route.test.ts, src/app/api/receipt/route.test.ts, src/app/api/transactions/route.test.ts, src/app/api/export/route.test.ts, src/components/finance/budget-goals.tsx, src/components/finance/budget-goal-editor.tsx, src/components/finance/quiet-goals-health.test.tsx, src/components/finance/quiet-analysis-calendar.test.tsx, src/components/finance/quiet-insights-flow.test.tsx, src/components/finance/quiet-integration.test.tsx, src/components/finance/smart-insights.tsx, src/components/finance/cash-flow-forecast.tsx, src/components/finance/spending-timeline.tsx, src/components/finance/savings-challenge.tsx, src/components/finance/expense-breakdown.tsx, src/components/finance/networth-evolution.tsx, src/components/finance/debt-overview.tsx, src/components/finance/transaction-analytics.tsx, src/components/finance/goals-dashboard.tsx, src/components/finance/achievement-badges.tsx, src/components/finance/financial-health-score.tsx, src/components/finance/dashboard-view.tsx, src/components/finance/recurring-transactions.tsx, src/components/finance/quiet-recurring-receipts.test.tsx, src/components/finance/quiet-tools.test.tsx, src/components/finance/accounts-view.tsx, src/components/finance/quiet-statement.tsx, src/components/finance/quiet-statement.test.tsx, src/components/finance/quiet-activity.tsx, src/components/finance/sidebar.tsx, src/components/finance/categories-view.tsx, src/components/finance/quiet-category-links.test.tsx, src/components/finance/savings-view.tsx, src/components/finance/quiet-goal.test.tsx, src/components/finance/quiet-purchase-detail.tsx, src/components/finance/global-search.tsx, src/components/finance/quiet-shell.test.tsx, src/components/finance/consortiums-view.tsx, src/lib/quiet-format.ts, src/lib/consortium-selection.ts, src/messages/pt/goals.json, src/messages/es/goals.json, src/messages/en/goals.json, src/hooks/use-quiet-refresh.ts, src/app/api/transactions/route.ts, src/app/api/dashboard/route.ts, src/app/api/dashboard/route.test.ts, src/components/finance/dashboard-query.ts, src/components/finance/dashboard-query.test.ts, src/components/finance/dashboard-view.test.tsx, src/components/finance/quiet-summary.test.tsx, src/lib/transaction-day.ts, src/components/shared/quiet-feedback.tsx, src/components/shared/quiet-foundation.test.tsx, src/components/finance/purchases-view.tsx, src/components/finance/quiet-purchases-categories.test.tsx, src/hooks/use-quiet-list-readback.ts, src/components/finance/quiet-list-readback.test.tsx, src/components/finance/installments-view.tsx, src/components/finance/investments-view.tsx, src/components/finance/consortium-installment-payment.tsx, src/components/finance/monthly-budget-tracker.tsx, src/components/finance/quiet-accounts-cards.test.tsx, src/components/finance/quiet-consortiums-savings.test.tsx, src/components/finance/quiet-investment-mutations.test.tsx, src/components/finance/quiet-investments-installments.test.tsx, src/components/finance/quiet-obligations.test.tsx, src/components/finance/quiet-position.test.tsx, src/components/finance/quiet-read-states.test.tsx, src/hooks/use-quiet-read-state.ts, src/components/finance/quiet-transitions.test.tsx, src/messages/pt/accounts.json, src/messages/es/accounts.json, src/messages/en/accounts.json, src/components/finance/account-picker.tsx, src/components/finance/quiet-account-picker.test.tsx, src/components/finance/account-transfer-dialog.tsx, src/components/finance/consortium-delete-confirmation.tsx, src/components/finance/quiet-dialog-recovery.test.tsx, src/components/finance/savings-goal-editor.tsx, src/lib/installment-selection.ts, src/messages/en/consortiums.json, src/messages/en/installments.json, src/messages/en/savings.json, src/messages/es/consortiums.json, src/messages/es/installments.json, src/messages/es/savings.json, src/messages/pt/consortiums.json, src/messages/pt/installments.json, src/messages/pt/savings.json, src/components/finance/quiet-history-return.test.tsx, src/components/finance/quiet-statement-return.test.tsx, src/components/shared/finance-row.tsx, src/app/api/installments/portfolio.test.ts, src/app/api/installments/route.ts, src/app/api/installments/validation.test.ts, src/components/finance/financial-calendar-grid.tsx, src/components/finance/financial-calendar.tsx, src/components/finance/installment-plan-editor.tsx, src/components/finance/quick-stats-overview.tsx, src/components/finance/quiet-i18n.qa.mjs, src/components/finance/quiet-r13.test.tsx, src/components/finance/quiet-tools.tsx, src/lib/installment-amount.test.ts, src/lib/installment-amount.ts, src/messages/en/dashboard.json, src/messages/es/dashboard.json, src/messages/pt/dashboard.json, src/components/finance/quiet-recurring-recovery.test.tsx, src/components/finance/recurring-transaction-editor.tsx, src/messages/en/recurring.json, src/messages/es/recurring.json, src/messages/pt/recurring.json
- Exclusions: AGENTS.md, src/components/ui, prisma
- Shared resources: page-composition, quiet-contract, production-check, browser-stand
- Acceptance: `src/components/finance/quiet-journey.test.tsx`, gates do projeto e prova dos fluxos em ambos os navegadores com releitura em base sintética isolada, matriz real e links verificados.
- Stop: falha integrada, ausência de prova, escrita concorrente ou dados fora da base isolada.
- Resume: falha atribuída ao dono e corrigida com novo candidato e revisão, isolamento comprovado.

Rule scenario: BR-ASSETS => AC-INSTALLMENT-CENTS
Rule scenario: BR-SUMMARY => AC-QUICK-STATS
Rule scenario: BR-LEDGER => AC-MASK-FOCUS
Rule scenario: BR-QUIET => AC-CALENDAR-TARGETS
Rule scenario: BR-PRIVACY => AC-HIDE-CHARTS
Rule scenario: BR-QUIET => AC-RECURRING-RECOVERY
Rule scenario: BR-ASSETS => AC-SCHEDULE-DIFFERENCE
Rule readiness: ready

Exceção quiet-centavos, rodada 15 única determinada pela Lead sobre `5d22953f`. Um executor de 3.1 para AC-SCHEDULE-DIFFERENCE, reserva exclusiva apenas em `src/components/finance/installments-view.tsx`, `src/components/finance/quiet-obligations.test.tsx`, README.md e `docs/reference/design-system.contract.md`. Conversão local dos dois valores exibidos com semântica decimal de `currencyFmt` (precedente `Intl.NumberFormat.formatToParts` em monthly-budget-tracker); manter o agregado da métrica, zero sem sinal negativo, exatidão em empates e ±1 centavo. Não alterar indicadores, filhos, API, persistência, regra de mensalidade ou formatação global. RED permanente antes do reparo, GREEN, gates e controles R1–R14. Coordenação prova 18 casos fracionários, 21 anteriores e múltiplos filhos nos três idiomas em Chrome e Firefox com SQLite sintético e revisa o candidato com revisor novo. Manter explícitas as ressalvas formais da capability de internacionalização sem reescrever o runner nem refatorar outros arquivos.

Exceção quiet-recorrencias, rodada 14 única determinada pela Lead sobre `57f9a920`. Um executor de 3.1. Reserva exclusiva em `src/components/finance/`: recurring-transactions, installments-view, testes quiet-tools, quiet-recurring-receipts, quiet-obligations, quiet-journey e opcional quiet-recurring-recovery.test.tsx. Só se necessário ao ciclo de Recorrências: quiet-tools.tsx, recurring-transaction-editor.tsx, `src/hooks/use-quiet-read-state.ts` e catálogos recurring pt/es/en. Reconciliar README e contrato visual apenas para as duas regras. RED permanente, GREEN e regressões para estados terminais, pendência, incerteza, fechamento e nova abertura nas duas ordens, ausência de reenvio e preservação do vazio genuíno. No detalhe de Parcelas, apenas apresentação local da diferença, preservando sinais e centavos reais. Coordenação: provas de 5+1 e valores assinados nos dois motores, fluxo de Nova transação em três idiomas, gates, regressão R1–R13 e parecer limitado ao aceite aprovado. A modernização do runner de i18n tem mandato próprio: preservar a falha registrada e delimitar a cobertura equivalente sem declarar atendida a exigência de execução integral.

Na mesma reserva de privacidade, `src/components/finance/dashboard-view.tsx` e `dashboard-view.test.tsx` também estão disponíveis para tratar exclusivamente o texto sensível residual da medição dos gráficos sob máscara. O nó auxiliar fica em `document.body`, fora da área visível e da árvore acessível; não confundir esse resíduo textual com um gráfico visível. Conservar o isolamento da máscara e o retorno dos gráficos ao revelar.

Exceção quiet-integracao, rodada 13 única determinada pela Lead sobre `c519edf3`. Reserva de implementação exclusiva em 3.1: `src/components/finance/` nos arquivos installments-view, installment-plan-editor, quick-stats-overview, accounts-view, financial-calendar-grid, financial-calendar, quiet-tools (somente calendário), quiet-i18n.qa.mjs e nos testes quiet-{obligations,statement,tools,analysis-calendar,summary,journey}, dashboard-view.test e opcional quiet-r13.test. Se necessário, `src/lib/{installment-amount,installment-amount.test,installment-selection,quiet-format}.ts`, `src/app/api/installments/{route,validation.test,portfolio.test}.ts`, `src/components/shared/{finance-row,quiet-foundation.test}.tsx`, `src/app/globals.css` limitado à grade, catálogos installments/dashboard/shared pt/es/en. Documentos README, contrato visual e seção vigente de frontend-componentization-coverage. RED permanente de cada comportamento antes de produção, inclusive RED próprio no POST sem mensalidade e prova do contrato antigo de privacidade. Preservar privacidade, Cartões, efeitos financeiros, sinais de erro, idiomas e layout. Coordenação reexecuta os contrastes em Chrome/Firefox e SQLite sintético, gates e controles R1–R12, com revisão independente consolidada do candidato exato. Sem sincronização principal, commit ou publicação.

Exceção quiet-extrato, rodada 12 única determinada pela Lead sobre `b0f8104d`. Um executor de 3.1 para os dois P2 do Extrato no fim de tasks.md. Escrita em `src/components/finance/{accounts-view,quiet-statement}.tsx`, testes `quiet-{statement,journey,accounts-cards,navigation}.test.tsx` e opcional `quiet-statement-return.test.tsx` no mesmo diretório. Apenas se necessário para os P2: `src/components/finance/sidebar.tsx`, `src/components/shared/{finance-row,quiet-foundation.test}.tsx`. Reconciliar README e contrato visual. RED permanente em DOM composto e retorno por entrada, GREEN e regressões. Provar uma expansão por ID sem sacrificar máscara, ações, TRANSFER, notas ou recibos; retorno de filtro e IDs distintos nos escopos individual e geral, mesmo com leitura tardia, sem confundir entrada simples com busca nova ou conta removida. Coordenação: roteiro r11-statement e contrastes novos, Chrome/Firefox a 1440 e 320, SQLite sintético, controles R1–R11 e parecer independente consolidado. Nenhuma mudança de domínio ou gravação na navegação.

Exceção humana quiet-historico, rodada 11 única sobre `b8353dd0`. Um executor de 3.1 para os dois contrastes no fim de tasks.md. Em `src/components/finance/`, limitar mudanças a sidebar e views de Parcelas, Consórcios, Investimentos, Compras, Categorias, Caixinhas e Contas; `src/app/page.tsx`, `src/lib/store.ts`, `src/lib/{installment,consortium}-selection.ts` apenas se indispensáveis. Testes permitidos nessa pasta: quiet-{journey,navigation,shell,statement,accounts-cards,card-purchases,category-links,goal,purchases-categories,consortiums-savings,investment-mutations,investments-installments,obligations}.test.tsx e opcional quiet-history-return.test.tsx. Reconciliar `docs/reference/design-system.contract.md` e README.md. Sem alterar Cartões ou as regras financeiras. RED permanente antes da produção, GREEN e regressão: seleção por entrada, fechamento, lista, troca A→B, B removido, GET tardio, retorno seguro após 503 pelos dois meios. Preservar filtros, foco, privacidade, navegação por filho e a precedência de intenção nova. Coordenação reexecuta r10-history e r10-cancel antes/depois, incluindo variante móvel, controles R1–R10, integração nos dois motores, SQLite sintético e revisão independente nova. Sem nova rodada automática.

Exceção humana quiet-dialogos, rodada 10 única sobre `c2671a5d`. Executor único de 3.1: em `src/components/finance/`, editar apenas accounts-view, account-transfer-dialog, savings-view, savings-goal-editor, installments-view, consortiums-view, consortium-installment-payment e consortium-delete-confirmation; testes quiet-accounts-cards, quiet-statement, quiet-goal, quiet-consortiums-savings, quiet-investments-installments, quiet-obligations, quiet-list-readback e opcional quiet-dialog-recovery. Se necessário à correção, `src/hooks/use-quiet-read-state.ts`, `src/lib/{installment,consortium}-selection.ts`, `src/components/shared/quiet-feedback.tsx` e catálogos accounts/savings/installments/consortiums/shared pt/es/en. Reconciliar `docs/reference/design-system.contract.md`. Escopo: P2-A e P2-B do parecer R9 no fim de tasks.md. RED antes de corrigir, GREEN e regressões dos seis diálogos e das duas carteiras, incluindo identidade, rascunho, dados inválidos, falha e sucesso vigentes nas duas ordens, retomada sem envio automático e baixa exata. Coordenação: reprodução com os mesmos r9-dialogs.js e r9-reopen.js e variantes, Chrome e Firefox, SQLite sintético, regressão integrada R1–R9 e nova revisão independente. Parar diante de impedimento material ou nova rodada necessária.

Exceção humana quiet-seletor, rodada 9 única sobre `27e74fa7`. Reserva exclusiva limitada a `src/components/finance/accounts-view.tsx`, `account-picker.tsx`, testes `quiet-accounts-cards.test.tsx`, `quiet-statement.test.tsx`, `quiet-navigation.test.tsx`, `quiet-journey.test.tsx`, opcional `quiet-account-picker.test.tsx` no mesmo diretório, catálogos accounts pt/es/en se necessários e `docs/reference/design-system.contract.md`. Ajustar apenas a integração entre o seletor de Nova transação e a primeira conta. A consulta da operação e a do portal precisam concordar, inclusive em 503 e recuperação. Diferenciar vazio válido, pendência e erro; só abrir lançamento para conta ativa relida, nunca oferecer ação inoperante, impedir duplicidade, preservar foco e navegação pelo cabeçalho e pela tecla N. TDD e repetição dos contrastes `picker.js` e `launch.js` com SQLite inicialmente vazio em Chrome e Firefox, controles R1–R8 e revisão nova do conjunto. Sem rodada automática adicional.

Exceção humana quiet-transicoes, rodada 8 única sobre `795092fd`: apenas as três transições reproduzidas e suas variantes. Um novo executor exclusivo dentro dos 110 caminhos: nove views/controladores financeiros de R7 (cards-view, categories-view, purchases-view, savings-view, accounts-view, investments-view, monthly-budget-tracker, installments-view, consortiums-view), consortium-installment-payment, testes diretos já listados de leituras, contas/extrato, investimentos, resumo e obrigações, quiet-transitions.test.tsx opcional, hooks use-quiet-read-state e use-quiet-list-readback, catálogos accounts pt/es/en se necessários, contrato visual. Não alterar API, regras econômicas nem Metas de orçamento. Contas: não descartar a intenção válida de registrar quando falha o extrato; respeitar vínculo, prévia, rascunho e validação de operação nova ou existente. Investimentos: ao sair/reabrir histórico a leitura relevante da posição atual deve substituir a anterior; distinguir outra identidade, manter a carteira e demais fontes necessárias. Primeira criação: ocultar ausência e métricas zeradas anteriores entre confirmação e leitura válida nas nove áreas, mantendo pendência, erro e recuperação sem reenviar. TDD e comparação nos dois navegadores, controles R1–R7, gates e nova revisão independente sem rodada adicional.

Exceção humana quiet-leitura, rodada 7 única sobre `83203133`. Só a família de leitura e recarga reproduzida nas nove áreas, matriz prévia ao fim de tasks.md. Um executor exclusivo no seguinte subconjunto dos 106 caminhos: em `src/components/finance/`, `cards-view`, `categories-view`, `purchases-view`, `savings-view`, `accounts-view`, `investments-view`, `monthly-budget-tracker`, `installments-view`, `consortiums-view`, `consortium-installment-payment` e respectivos testes diretos já listados, inclusive `quiet-list-readback.test` e opcional `quiet-read-states.test`; `src/hooks/use-quiet-list-readback.ts`, opcional `src/hooks/use-quiet-read-state.ts`, `src/components/shared/quiet-feedback.tsx` e `quiet-foundation.test.tsx` apenas se necessário sem alterar o comportamento dos demais consumidores, `docs/reference/design-system.contract.md`. Não editar Metas de orçamento, API, calendário, dados, regras de baixa ou outros fluxos. Preservar última leitura explicitamente identificada se válida e do mesmo recorte; sem ela distinguir indisponibilidade de resposta verdadeiramente vazia. Evitar ação sobre identidade obsoleta, confirmação de sucesso de outra consulta e divergência entre leitura corrente e resolução da gravação. Consultas compostas exigem resultado válido das fontes pertinentes. Revalidar privacidade, troca de recorte, identidade de detalhes, recuperação sem reenvio, falhas vigentes e as duas ordens. TDD permanente em cada família de desvio antes de código de produto. Comparar os mesmos roteiros Chrome/Firefox com SQLite isolado, preservar controles R1–R6, executar gates completos e revisão independente do conjunto. Sem outra rodada automática.

Exceção humana quiet-listas, rodada 6 consolidada sobre `da12d2c6`. Reserva exclusiva dentro dos 94 caminhos: `src/components/finance/{categories-view,purchases-view,cards-view,savings-view}.tsx`, testes `quiet-{category-links,card-purchases,purchases-categories,goal,list-readback}.test.tsx`, `src/hooks/use-quiet-list-readback.ts` opcional, `src/components/shared/quiet-feedback.tsx` e `quiet-foundation.test.tsx` somente para recurso isolado às quatro telas, e `docs/reference/design-system.contract.md`. Os quatro consumidores passaram pela reprodução prévia em ambos os motores, registrada em tasks.md. Não alterar Metas de orçamento nem demais consumidores. Resolução da operação e projeção de lista devem obedecer à mesma leitura vigente nas duas ordens; erro vigente preserva tentativa apenas por GET; gravação incerta continua exigindo conferência explícita. TDD permanente por tela, comparação idêntica com `lists.js` em Chrome e Firefox e releitura SQLite, controles R1–R5, gates completos e nova revisão do conjunto. Sem outra rodada automática.

Exceção humana quiet-overlap, rodada 5 única sobre `9d987db1`. Somente a recuperação concorrente de Metas de orçamento, sem alterar outras operações. Novo executor único, reserva dentro dos 90 caminhos: `src/components/finance/budget-goals.tsx`, seus testes `quiet-journey.test.tsx`, `quiet-goals-health.test.tsx` e `quiet-tools.test.tsx`, `docs/reference/design-system.contract.md`; somente se indispensável ao tratamento isolado da operação de metas, `src/components/shared/quiet-feedback.tsx` e `quiet-foundation.test.tsx`, preservando o comportamento dos demais consumidores. Garantir um resultado coerente por consulta vigente, em ambas as ordens, mesmo se o transporte ignorar cancelamento. Recarregar após iniciar a recuperação deve adotar a consulta vigente, não bloquear a lista atualizada por resultado obsoleto nem ocultar o erro verdadeiro. Preservar pendência de escrita, incerteza, privacidade, recuperação após remontagem e foco. Testes de comportamento RED/GREEN, prova exata de `overlap.js` e contrastes nos dois motores, gates completos e revisão final nova. Sem nova rodada automática.

Exceção humana quiet-feedback, rodada 4 única: sobre `ab8389a7`, só os dois P2 de interface de Metas de orçamento ao fim de tasks.md. Reserva exclusiva dentro dos 90 caminhos: `src/components/finance/budget-goals.tsx`, `budget-goal-editor.tsx`, testes `quiet-tools.test.tsx`, `quiet-goals-health.test.tsx`, `quiet-journey.test.tsx`, `dashboard-view.test.tsx` no mesmo diretório, `src/components/shared/quiet-feedback.tsx` e respectivo `quiet-foundation.test.tsx` somente se necessário para expor a referência da ação de recuperação, `docs/reference/design-system.contract.md`. Sem mudanças em regras de outras operações, dados ou rotas. Testar antes de alterar: o sucesso da operação em curso ainda aparece, mas não sobrevive à leitura seguinte como confirmação obsoleta; preservar incerteza, trava e recuperação. Escape e X depois de criar com releitura frustrada devem focar a ação externa visível; nova tentativa somente por GET, sem perder foco para a página nem roubá-lo de uma escolha posterior. Contrastes originais com `terminal.js` nos dois navegadores, validação integrada, provas anteriores preservadas e nova revisão do conjunto. Nenhuma nova rodada automática.

Exceção humana posterior quiet-metas (1797258916036), rodada 3 única: sobre a entrega 26b60383, corrigir somente os dois P2 de Metas de orçamento definidos ao fim de tasks.md. Reserva exclusiva restrita, dentro dos 90 caminhos, a `src/app/page.tsx`, dashboard-view, budget-goals, budget-goal-editor, testes quiet-tools, quiet-goals-health, dashboard-view, quiet-journey e quiet-navigation, catálogos goals pt/es/en se necessários e `docs/reference/design-system.contract.md`. A operação pertence à instância persistente da SPA, sem singleton entre sessões. Uma lista não lida não pode ser substituída por zeros; manter a leitura indisponível ou a última leitura identificada até a recuperação. Verificar identificação e liberação da trava após sucesso, erro e nova consulta. Manter os cenários AC-READBACK, AC-WRITE e AC-HIDE, privacidade e contrastes anteriores, incluindo abas e fusos. Provar RED/GREEN, repetir `adjacent.js` na aplicação com banco sintético e revalidar integração completa. Sem nova rodada automática.

Onda 2/2, exceção quiet-r2 autorizada por Marcelo: somente os três contrastes da revisão `5ef7a05f`. O universo de 90 caminhos acima inclui as reservas históricas; nesta onda limitar escrita às rotas e testes de transactions/dashboard, a `transaction-day.ts` opcional, consumidores de data de transferência (dashboard-query, quiet-activity, accounts-view, quiet-statement, global-search, quiet-format), a dashboard-view, budget-goals, budget-goal-editor, quiet-feedback, goals-dashboard, aos testes correlatos já enumerados e ao contrato visual. Manter a data original e transportar o dia civil do servidor sem recalcular pelo navegador, inclusive histórico e atividade, sem afetar Compra. Preservar trava e recuperação por GET de PUT/DELETE de meta ao ocultar/revelar, privacidade do DOM e contexto da leitura vigente. Preservar a aba e o detalhe expandido da Central em recarga e evento. Regressões RED/GREEN, `.tmp/quiet-prod/review1.js` antes/depois, fusos opostos, controles F1–F7 e gates completos, capturas e revisão nova do conjunto. Nenhum novo fato financeiro, schema, alteração de outras telas ou terceira rodada automática.

Refinamento da integração após primeira revisão do conjunto: aplicar os sete contrastes de `tasks.md` numa só onda, mantendo a população de crédito e o contrato civil local já usados pelos produtores principais. Não mudar a fórmula econômica, dados históricos ou elegibilidade de pagamentos. Regressões atravessam consumidores; a reserva ampliada é exclusiva e cobre interfaces, apresentadores e testes pertinentes. Validar saídas de dívida, retenção de rascunho e recuperação, atualização manual e por evento, fuso, navegação, filtros mascarados e prefixos, depois os gates completos e revisão nova do conjunto. A força de cada evidência fica limitada ao que realmente mediu.

Testar jornada completa filtrada → detalhe relacionado → voltar e restaurar foco/rolagem do registro de origem, inclusive se ele desapareceu durante refresh. Integrar restauração no shell usando identidade e não índice. Executar `bun --no-env-file run check`, `test:sqlite`, `build` com DATABASE_URL isolada e fila obrigatória. Usar Playwright CLI nomeado, loopback e dados de prisma/seed.ts exclusivamente em `.tmp/quiet-prod/`; testar Chrome/Firefox, pt/es/en, claro/escuro, 320/390/1440 e regressão 360, H1, overflow, alvos, foco/Tab/Escape, reduced motion, portais, busca/voltar, recortes, falha, vazio, privacidade, gravações com releitura e saldos não afetados. Comparar capturas ao HTML, registrar diferenças e limites (não extrapolar para leitores de tela ou teclado virtual). Encerrar recursos próprios. Atualizar README, contrato visual, cobertura e índice das capturas com comportamento verificado e processo de validação. Conferir manifesto com diff e novos arquivos, candidato, revisão final independente, verify, retrospectiva e verify. Sincronização normativa e archive ficam fora do mandato.
