# Conformidade Quiet — Implementation Plan

Bridge task contract: 1
Bridge rule contract: 1

**Goal:** executar e comprovar a cobertura dos quinze programas, a redução real dos três componentes, o retorno de foco e rascunho, a continuidade em diálogos e o isolamento das operações autorizadas no [delta de interface](specs/interface-quiet-financial-os/spec.md).

**Architecture:** referência PT isolada da base Git; candidato atual por domínio e por célula; integração final sobre todos os arquivos efetivos. Sem código de teste no produto.

**Tech Stack:** Bun 1.4.2, React, TypeScript, next-intl, Playwright CLI 0.1.22, bwrap, Python 3 e SQLite instalados.

**Spec:** [contrato](specs/internacionalizacao-frontend/spec.md), [desenho](design.md), [contrato visual](../../../docs/reference/design-system.contract.md).

**Skill mapping and observed invocation:** `superpowers:writing-plans` invocada como `writing-plans`, com `openspec-ff-change`, `project-documentation`, `opencode-native-orchestration`, `test-driven-development`, `subagent-driven-development`, `dispatching-parallel-agents` e `requesting-code-review`. Bundle de usuário `$HOME/.local/share/openspec/schemas/superpowers-bridge`, v2.

## Global Constraints

Mesma árvore de tasks.md, sem commit, instalação, worktree, publicação, sync, archive, `.env`, banco real, mudanças em AGENTS, Insights, pagamentos, gate, baseline ou specs principais. Uma autoria por reserva. Usar `openchamber-heavy wait` e `claim` em primeiro plano para cada grupo de testes, build e stand. Provas exclusivas por ID em `.tmp/conformidade-quiet/`, nunca sobrescrever as anteriores. Coordenação controla OpenSpec e reserva dos builds e stands; executor designado fornece a prova integrada. Perfil da piloto adotado por adendo: antes da próxima delegação em sessão nova ou retomada, reler `opencode-native-orchestration` e a matriz vigente de `references/workflow-and-models.md` (revisão `piloto-v2`), conferir papel, risco, complexidade, catálogo, seleção e protocolo de quatro linhas. Preservar seleções existentes. Um executor responsável e um revisor independente novo por candidato, sem autoria e somente leitura, conforme perfil vigente. Sem subdelegação. Reproduzir o contraste negativo antes de corrigir; repetir a mesma prova e controles. Encerrar escritas e identificar bytes antes da revisão de aderência e qualidade. Guardar tickets, comandos, divergências, controles, delta e parecer por ID em tasks.md. Até cinco rodadas por tarefa e duas ondas finais sob política global; sem ampliar o mandato.

Para cada 2.x, ler o log correspondente de `.tmp/idiomas-r15-base/r15/`, enumerar os casos históricos por nome com a correspondência atual, executar RED dirigido no sandbox, migrar sem perder o controle anterior, demonstrar que uma divergência real é rejeitada e executar GREEN com o supervisor 1.1 na seleção da reserva. Manter todos os casos nas células a que se aplicam, incluindo os detalhes antes exclusivos de uma largura. Conferir pt/es/en × 360/390/1440 × light/dark em Chrome para cada programa com observação real da interface, locale e tema, traduções independentes, BRL, controles acessíveis, foco, erros, ausência de overflow, sem skip, force, atalho de seletor ou divergência preexistente aberta. Não inflar cobertura por repetição de resultados. Baseline PT preservada, sem exigir nela as regras novas. Preservar paridade de invariantes por caso, não igualdade textual entre idiomas. Compartilhar somente os contratos congelados de 1.1/1.2. Testes focados por execução em sandbox privado, sem ler fontes em escrita de outra tarefa. Entradas, atas e relatórios são auxiliares; único checklist em tasks.md.

## Review Focus

- Resultado verde com célula repetida, métrica inventada ou divergência aberta: 1.1 e 3.1 recusam.
- Gráficos montados em momentos diferentes: 2.1 exige conjunto completo, não só cardinalidade positiva.
- ID igual em origens diferentes, exclusão e retorno tardio: 2.2–2.4 preservam origem, foco e identidade.
- 422 versus 503, transporte e 202: 2.3 e 2.6–2.8 distinguem rascunho, conferência e releitura sem segunda escrita.
- Extração esconde dívida ou quebra máscara: 1.2 e 3.1 conferem caminhos, scanner e fluxo real.
- Retorno ao H1 quando a opção que sobrevive está travada, restauração após a pessoa mudar o foco e reaproveitamento de transferência em outra visita: 1.3/1.4 exigem controles positivos e negativos e a prova em 3.1.

### Oráculo 17 — 2.1, 2.8 e conferência integrada 3.1

A Lead confirmou a aplicação do desenho Quiet aprovado ao candidato. A comparação anterior (inclusive a checagem 44×44 no desktop de HEAD e a interrupção da R15 em 2.1) fica documentada separadamente. O cenário normativo `acessibilidade-validacoes-e-fluxos:78–83` é móvel. A verificação não autoriza edição do produto. F6 autoriza separadamente reparos de usabilidade apenas no recibo (1.10) e botões de abas (1.12), sem alterar tema, CSS global, UI gerada ou norma. Na leitura do token minificado tolerar apenas espaços sintaticamente irrelevantes.

- Asserções independentes: raiz padrão de 16 CSS px; observar o valor de `--ds-target` e confrontar com o token esperado de `design-system.premium-theme.css:45,198–199` (2.4375rem em 1440, max de 44px e 2.75rem até 900). A dimensão mínima não pode ser calculada do valor lido. Confrontar cada `getBoundingClientRect` real, sem arredondar para cima ou tolerar fração menor. Largura mínima 44 em todos; altura mínima 44 em 360 e 390, 39 em 1440. Medir explicitamente 390×844. Regras locais mais fortes, inclusive as do calendário, são independentes e continuam valendo.
- Para cada controle exercitar o estado em que fica visível, exigir identidade e conjunto não vazio. 2.1 mede ações, linhas, filtros e retorno nas quatro visões Contas, Cartões, Investimentos e Parcelas, incluindo as ações de editar, excluir e copiar onde disponíveis. 2.8 mede também os controles no detalhe real de Parcelas, ações de retorno, abrir, editar, excluir, filtro e pagamento sem inventar baixa. Registrar medidas por controle, largura, tema e idioma em evidência recuperável; não limitar a prova a uma lista PT. Contraprovas de cada eixo abaixo do mínimo e do token incorreto por breakpoint e controle de fronteira exata. Rodar a grade completa de 18 células de cada programa; 3.1 reconcilia mapas, leituras, disparidades históricas e limites em README e na referência de cobertura.

## Task 1.1: Supervisor e prova das células

- Outcome: Executar controles históricos íntegros e coletar resultados reais por runner, com validação negativa e modo focado reproduzível.
- Owner/resolver: executor de infraestrutura QA; coordenação congela interface e controla a referência.
- Inputs: `.tmp/idiomas-r15-base/{baseline.py,controle.py,r15/inputs.json}`, 15 nomes explícitos, 31 blobs e suas 10 refs locais, programa de referência de HEAD 938d867, política CLI.
- Depends on: none
- Needs: none
- Produces: qa-contract
- Write paths: .zscripts/quiet-qa.py, .zscripts/tests/quiet_qa_test.py, src/components/finance/quiet-qa-support.mjs
- Exclusions: .zscripts/check-frontend-architecture.ts, .zscripts/frontend-architecture-baseline.json, src/app, src/components/ui
- Shared resources: qa-reference
- Acceptance: `python3 -B .zscripts/tests/quiet_qa_test.py` rejeita relatório ausente, duplicação, cenário ausente, saltos, erros, divergência aberta e hash falso; aceita a matriz exata. `python3 -B .zscripts/quiet-qa.py --help` documenta seleção por nome, controle e candidato. Rodar controles históricos PT dos 14 em sandbox com fontes congeladas, registrar porções pareadas e respectivos resultados para comparação; `quiet-i18n` é transversal. Não usar módulos em escrita por 1.2 para teste de infraestrutura.
- Stop: referência indisponível, sandbox não comprovado, controle quebrado ou atividade de outro autor no insumo.
- Resume: conferir proveniência, isolamento e causa com coordenação antes de liberar interface.

Rule scenario: BR-COVERAGE => AC-INCOMPLETE
Rule readiness: ready

Teste primeiro com contrato de saída unitário negativo/positivo e programas mínimos de controle. Supervisor sem dependências novas, nomes e hashes fixos do lado histórico; excluir jornada do glob. Oferecer suporte de sessão, bundle e validação reutilizável para candidatos sem acoplar às APIs simuladas de cada domínio. Relatar assinatura e exemplo de consumo para congelar antes dos 2.x. Execução integral só é aceita em 3.1.

## Task 1.2: Limite dos componentes

- Outcome: Três extrações pequenas e coesas, com proteção permanente do teto de 500 e zero novos excessos.
- Owner/resolver: executor de componentes, sem mudar interfaces consumidas no produto.
- Inputs: AST 0222f4f7, gate e JSON atuais, quiet-navigation, quiet-transversal, quiet-tools e quiet-recurring-receipts, contratos R15.
- Depends on: none
- Needs: none
- Produces: surfaces
- Write paths: src/components/finance/global-search.tsx, src/components/finance/global-search-sources.ts, src/components/finance/receipt-generator.tsx, src/components/finance/receipt-fields.ts, src/components/finance/recurring-transactions.tsx, src/components/finance/recurring-panel.tsx, src/components/finance/quiet-component-size.test.ts, src/components/finance/quiet-recurring-receipts.test.tsx
- Exclusions: .zscripts, src/app, src/components/ui, src/messages
- Shared resources: component-tests
- Acceptance: RED `bun --no-env-file test src/components/finance/quiet-component-size.test.ts` pelos três excessos atuais. GREEN mesmo teste, quatro suítes consumidoras e quiet-shell. Conferir `bun --no-env-file run arch:check` e presença efetiva dos alvos. Sem editar o scanner.
- Stop: nova dependência circular, mudança de comportamento, necessidade de tocar código fora dos arquivos reservados ou falta de RED dos excessos.
- Resume: reconciliar a reserva com a coordenação e provar o contrato sem alterar consumidores indevidos.

Rule scenario: BR-SIZE => AC-SIZE
Rule scenario: BR-SIZE => AC-EXCESS
Rule readiness: ready

Usar `scanFrontend` com entradas atuais e contraprova 500/501. O conjunto de avisos de tamanho deve ser subconjunto dos caminhos acima do teto em 938d867. Avaliar explicitamente as extrações inclusive módulos TS pelo mesmo contador TypeScript. Não exigir permanência dos avisos antigos. Mover `global-search.tsx:132–205` (Zod e dez fontes), `receipt-generator.tsx:161–211` (texto puro) e `recurring-transactions.tsx:67–203` (painel e tipos relacionados). Manter cancelamento, exports e tradutores, trava por SPA, efeito de clipboard e máscara nos donos atuais. Ampliar a cobertura das leituras de fonte quando necessário.

## Task 1.3: Foco e rascunho em Contas

- Outcome: O controle correto da abertura atual conserva o foco na confirmação; o rascunho cancelado não migra para outro contexto.
- Owner/resolver: um autor de Contas; coordenação reconcilia as condições de prova e a Lead resolve qualquer mudança de regra.
- Inputs: `origins.sha256`, provas de transferência e lançamento com 422 seguido de sucesso, contraste anterior de HEAD primary-operations, `accounts-view.tsx:144–176,270–313,558–559,660`, contrato visual e delta de interface.
- Depends on: 1.1, 1.2
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Produces: account-return
- Write paths: src/components/finance/accounts-view.tsx, src/components/finance/quiet-accounts-cards.test.tsx
- Exclusions: src/app, src/lib/store.ts, src/components/shared, src/components/ui, prisma, .zscripts
- Shared resources: product-inputs, accounts-tests
- Acceptance: RED focado e permanente em `bun --no-env-file test src/components/finance/quiet-accounts-cards.test.tsx` com a identidade realista do acionador e da visita. Repetir GREEN com `quiet-statement`, `quiet-navigation`, `quiet-shell` e lint. No produto Chrome e Firefox: controle conectado no fechamento e depois de GET natural e retido, 422 seguido de sucesso com dados preservados, nenhuma duplicação, perda de privacidade ou roubo de foco. Conferir os saldos e os IDs relidos em SQLite sintético.
- Stop: consumidor ativo sobre os 358 insumos, ausência de prova real de lançamento/transferência para o respectivo reparo, contexto inválido que permita vazamento ou necessidade de alteração de outro fluxo.
- Resume: liberação explícita, prova real e hashes de entrada reconciliados, sem exigir GREEN dos programas bloqueados; novo preflight sobre o conjunto antes de escrever.

Rule scenario: BR-RETURN => AC-ACCOUNT-RETURN
Rule scenario: BR-RETURN => AC-ENTRY-RETURN
Rule scenario: BR-RETURN => AC-RETURN-SCOPE
Rule scenario: BR-DRAFT => AC-TRANSFER-DRAFT
Rule scenario: BR-DRAFT => AC-DRAFT-CLEAR
Rule readiness: ready

Antes do reparo, demonstrar em teste que a origem desabilitada leva ao título e que o cancelamento antes do envio descarta o rascunho no mesmo contexto. Focar Nova conta quando a origem foi excluída, Nova transação e Transferir na origem local sobrevivente. Manter trava real inclusive Enter/Espaço/clique e não interferir no seletor global ou na recuperação da lista. Testar a escolha de outro controle, troca de visita, escopo ou idioma, conta inativa/ausente, máscara, sucesso e incerteza, incluindo 503/202. Nada de armazenamento, URL, estado global, persistência, gravação automática ou retenção indevida no histórico.

## Task 1.4: Retorno ao controle de criação de plano

- Outcome: Novo plano sobrevive à confirmação e à releitura bloqueado para criação duplicada e disponível para foco.
- Owner/resolver: autor de Parcelas; coordenação reconcilia a prova contra a origem.
- Inputs: `plan-origin-{c,f}`, controle histórico de 2.8, `installments-view.tsx:222–226,285,435` e delta de interface.
- Depends on: 1.1, 1.2
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Produces: plan-return
- Write paths: src/components/finance/installments-view.tsx, src/components/finance/quiet-obligations.test.tsx
- Exclusions: src/app, src/components/shared, src/components/ui, src/components/finance/consortiums-view.tsx, prisma, .zscripts
- Shared resources: product-inputs, obligations-tests
- Acceptance: RED permanente para POST confirmado com GET retido em `bun --no-env-file test src/components/finance/quiet-obligations.test.tsx`, depois GREEN com controles de cancelamento, consulta normal, outra abertura e troca de escolha. Regressões de obrigações, consórcios e parcelas, lint e comparação real de foco nos dois motores. Provar `activeElement` no acionador `plan-new` nos dois momentos; o campo ok da sonda anterior não é oráculo de foco.
- Stop: consumidor ativo do produto congelado, risco de permitir outra criação, alteração de baixa ou de regra econômica.
- Resume: liberação dos consumidores, identidade reconciliada e preflight; não depender do sucesso de 2.8 para iniciar.

Rule scenario: BR-RETURN => AC-PLAN-RETURN
Rule readiness: ready

Manter acionador presente e focável na atualização sem abrir por teclado, ponteiro ou callback obsoleto. Não reagendar foco incondicionalmente; provar que o GET não o traz de volta se a pessoa escolheu outro controle, visita ou modal. Não mudar a forma de gravar, editar ou pagar. O mesmo ID deve ser exercitado no Chrome e Firefox antes/depois com duas parcelas sintéticas de 300 e controle de cancelamento.

## Task 1.5: Anúncio durante o envio de Consórcios

- Outcome: Os dois cliques sobre Salvar após recusa preservam o foco no anúncio interno com um único reenvio explícito, sem mudar a dispensa normal de diálogos.
- Owner/resolver: um único autor da casca financeira e seu teste. Coordenação valida alcance dos consumidores e a Lead resolve divergência material.
- Inputs: `overlay-widgets.sha256`, `overlay.js`, `2.6/matriz-02`, `consortium-editor.tsx:36–56`, `finance-dialog-shell.tsx:43–54,93–119`, contrato visual e delta de interface.
- Depends on: 1.1, 1.2
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Produces: pending-focus
- Write paths: src/components/shared/finance-dialog-shell.tsx, src/components/shared/quiet-foundation.test.tsx
- Exclusions: src/components/ui, src/components/finance, src/app, src/lib, prisma, .zscripts
- Shared resources: product-inputs, dialog-tests
- Acceptance: Contraste de perda de foco sob ponteiro e teste permanente RED em `bun --no-env-file test src/components/shared/quiet-foundation.test.tsx`, depois GREEN, lint e regressão de todos os consumidores diretos e indiretos afetados com inventário e ligação às provas. No produto PT 360×900 claro Chrome e Firefox reproduzir 422, PUT retido, clique simples e duplo real no mesmo ponto atingindo a sobreposição, Escape, anúncio ativo antes/depois e duas tentativas totais; comparar dispensa normal por clique externo, Cancelar, Escape e teclado. Sem clique forçado ou Tab para mascarar o foco perdido.
- Stop: necessidade de alterar UI gerada, CSS, contrato normal de dispensa, consumidor fora da reserva ou ausência de evidência da causa comum.
- Resume: somente com recursos liberados, causa demonstrada, contraste anterior preservado e escopo reconciliado.

Rule scenario: BR-TOOL-FOCUS => AC-SAVE-OVERLAY
Rule scenario: BR-TOOL-FOCUS => AC-NORMAL-DISMISS
Rule readiness: ready

O editor entrega `pending` à casca, que possui o anúncio e o tratamento externo ao conteúdo. Demonstrar a necessidade antes de tocar nela. Conter a perda no evento causal da abertura pendente, sem interceptação global, sem reagendar foco após fechamento ou tocar em portal alheio. Preservar rodapé inerte e acessibilidade. Conferir todos os consumidores por imports e composições, mapear testes existentes e lacunas; 2.6 protege o fluxo em navegador e 3.1 repete as regressões no conjunto.

## Task 1.6: Exclusão mensal e Novo limite

- Outcome: O DELETE mensal preserva o foco e a trava. No cadastro, a recuperação continua acessível ao escolher o mês e ano afetados sem alterar a lista do mês civil.
- Owner/resolver: mesmo autor de orçamento `ref-sessao-079` em r2/5; prova de produto pelo executor designado, reconciliação da coordenação.
- Inputs: `widgets-r15-{c,f}`, `widgets.js`, `2.7/par-03`, `1.6/r1-report.md`, candidato 7848f7e4cc26, `monthly-budget-tracker.tsx:142–150,321–324,387–410,423–427`, `monthly-budget-editor.tsx:82,104–113,164,183,203`, contrato visual:30–37,48 e delta de interface.
- Depends on: 1.1, 1.2
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Produces: budget-return
- Write paths: src/components/finance/monthly-budget-tracker.tsx, src/components/finance/quiet-goals-health.test.tsx, src/components/finance/monthly-budget-editor.tsx, src/messages/pt/goals.json, src/messages/es/goals.json, src/messages/en/goals.json
- Exclusions: src/app, src/components/shared, src/components/ui, src/lib, prisma, .zscripts
- Shared resources: product-inputs, budget-tests, budget-editor-messages
- Acceptance: `bun --no-env-file test src/components/finance/quiet-goals-health.test.tsx` RED de pendência e identidade, GREEN com recusa, incerteza, cancelamento, GET imediato, retido e frustrado, privacidade e outra escolha; lint. Nos dois motores confirmar foco no anúncio durante DELETE e no mesmo Novo limite ao fechar e após GET. Uma gravação por intenção, Enter, Espaço e clique ineficazes sob trava e sem roubo após mover foco ou sair.
- Stop: alterar cálculo, payloads ou guarda do envio, interferir em outro período/visita, exceder 500 linhas AST nos componentes ou precisar de outro contrato ou caminho, incluindo mensagens fora do recorte.
- Resume: conferir liberação de 1.8, entrada de seis arquivos sobre r1, contraste, planejamento e preflight antes da escrita.

Rule scenario: BR-TOOL-FOCUS => AC-BUDGET-RETURN
Rule scenario: BR-TOOL-FOCUS => AC-BUDGET-DESTINATION
Rule scenario: BR-TOOL-FOCUS => AC-BUDGET-DESTINATION-SCOPE
Rule readiness: ready

Testar a confirmação própria com o DELETE retido e o caminho de erro não JSON. Não confundir o alvo de navegação `#budget` com o controle de retorno. Manter o editor mensal e o caminho de conferência explícita. Não criar segunda gravação para recuperar consulta.

R2/5: preservar os 75 testes de r1 e incluir RED permanente sobre 7848f7e4cc26 com calendário avançando para fevereiro e permanecendo em fevereiro. Usar o editor real para selecionar janeiro, verificar o ano e o contraste de janeiro de outro ano. Exercitar DELETE inconclusivo e confirmado com GET frustrado. Verificar motivo, mês e ano, Criar desabilitado e submit impedido mesmo por callback, Conferir registro ou Atualizar lista conforme o estado. Conferir falha e sucesso do GET explícito de janeiro, troca de destino durante leitura retida, cancelamento, nova abertura e resposta antiga. Conferir sequência, método e URL exatos, ausência de POST/PUT/DELETE adicional, rascunho, foco, máscara e lista de fevereiro intactos, sem usar o relógio como navegação. Preservar as travas de um envio real e provar que destino desimpedido continua utilizável. Não abrir nova intenção automaticamente. Em `goals.json`, somente se necessário, chaves do impedimento mensal com paridade pt/es/en e ICU. GREEN focado, regressões, lint, tipos e scanner AST para tracker e editor, sem novo excesso ou compactação artificial.

## Task 1.7: Exclusão e concorrência de recorrências

- Outcome: Criador persistente e protegido no retorno de exclusão, resposta tardia do PUT de A isolada da abertura distinta B e comportamento de recuperação preservado.
- Owner/resolver: um autor sucessor nos três caminhos transferidos de 1.2, coordenação valida o delta contra a extração e o controle de HEAD.
- Inputs: `1.2/candidate-0a2aaf8d16ff.sha256`, `widgets-r15-{c,f}`, `2.7/par-03`, `recurring-panel.tsx:78–91`, `recurring-transactions.tsx:121–126,324–354,395–399`, `quiet-recurring-receipts.test.tsx:524–598`, decisão A/B e delta de interface.
- Depends on: 1.1, 1.2
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Produces: recurring-return
- Write paths: src/components/finance/recurring-transactions.tsx, src/components/finance/recurring-panel.tsx, src/components/finance/quiet-recurring-receipts.test.tsx
- Exclusions: src/app, src/components/shared, src/components/ui, src/lib, prisma, .zscripts
- Shared resources: product-inputs, component-tests
- Acceptance: RED permanente de retorno de foco em `bun --no-env-file test src/components/finance/quiet-recurring-receipts.test.tsx`, GREEN com cenários R14, identidade do registro e teste adicional de PUT tardio A/B distinto pelos callbacks reais. Provar discriminação com controle negativo caso o isolamento já funcione. Repetir `quiet-component-size`, `quiet-navigation`, `quiet-transversal`, `quiet-tools`, `quiet-shell`, `quiet-recurring-receipts`, lint e `bun --no-env-file run arch:check`; revalidar limites dos seis alvos de 1.2 e nenhum novo excesso. Chrome e Firefox: DELETE único, foco no anúncio e no criador ao fechar e após GET imediato/retido, sem roubo ou reativação indevida.
- Stop: necessidade de alterar exclusão mútua, permitir acesso a B pelo browser com PUT em curso, sugerir recadastro em recuperação, vazar dados ou exceder teto e reserva.
- Resume: novos bytes de entrada e liberação de recursos conferidos; preservar os contratos de tamanho e semântica de 1.2 com revisão nova.

Rule scenario: BR-TOOL-FOCUS => AC-RECURRING-RETURN
Rule scenario: BR-RECURRING-ORDER => AC-PUT-STALE
Rule readiness: ready

Exercitar via callbacks reais as duas identidades e rascunhos diferentes, confirmar A após trocar a abertura para B no teste de componente e observar B antes/depois do GET, inclusive destino e sequência de chamadas. Não enfraquecer a guarda para facilitar essa prova. Manter privacidade, trava, conferência após incerteza e recuperação da lista sem criar nova intenção. O ensaio de callbacks é complementar; as duas disputas observáveis no navegador pertencem a 2.7.

## Task 1.8: Retorno ao acionador de Investimentos

- Outcome: Preservar o acionador exato de Novo investimento e Editar investimento na carteira e no detalhe, inclusive em incerteza e erro de releitura.
- Owner/resolver: autor exclusivo de Investimentos; coordenação confere as provas de estabilização, Lead resolve qualquer ampliação.
- Inputs: `portfolio-proof.sha256`, `2.6/contraste-origem.json`, `portfolio-settled.js` e resultados estabilizados, `investments-view.tsx:303,457–461,485,533,647,720`, delta de interface, casca congelada após encerrar escrita 1.5.
- Depends on: 1.1, 1.2
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Produces: asset-origin
- Write paths: src/components/finance/investments-view.tsx, src/components/finance/quiet-investment-mutations.test.tsx
- Exclusions: src/components/shared, src/components/ui, src/app, src/lib, prisma, .zscripts
- Shared resources: product-inputs, investment-tests, portfolio-dialogs
- Acceptance: RED permanente em `bun --no-env-file test src/components/finance/quiet-investment-mutations.test.tsx`, GREEN com `quiet-investments-installments`, `quiet-list-readback`, lint e scanner. Chrome e Firefox: criação e duas origens de edição por ID; Cancelar normal, 422 corrigível, 503/transporte/202, confirmação seguida de GET imediato, tardio e frustrado. Assertar nó no fechamento e após GET, impedimento de ação por ponteiro/Enter/Espaço, recuperação por leitura e não roubo. Verificar total de tentativas, payload, posição, saldos, GET de carteira, dividendos e histórico por ID separadamente.
- Stop: escritor ou consumidor concorrente, extensão a exclusão ou movimentação, guarda enfraquecida, nova dívida de tamanho ou correção final sem prova de perda persistente.
- Resume: encerrar reservas anteriores, revalidar índices, preflight e provas pertinentes de estabilização. Sem exigir GREEN de 2.6.

Rule scenario: BR-PORTFOLIO-ORIGIN => AC-ASSET-ORIGIN
Rule scenario: BR-PORTFOLIO-ORIGIN => AC-ASSET-RECOVERY
Rule readiness: ready

Focar a origem ainda travada sem abrir editor ou permitir reenvio, preservar privacidade e os demais fluxos. Na retirada da ação de recuperação, exigir leitura concluída, estado final observado, origem conectada e estável. Só reparar nos caminhos demonstrados, se a ação removida possuía foco e a origem ainda corresponde à mesma operação. Contraprovas com outra escolha, visita, painel, registro, privacidade ou modal, inclusive enquanto GET está retido. Nenhum foco tardio incondicional.

## Task 1.9: Retorno ao acionador de edição de Consórcios

- Outcome: Preservar Editar da cota correta ao fechar, com releitura retida, erro e recuperação, sem transferir foco para criar ou para outra cota.
- Owner/resolver: autor original de Consórcios `ref-sessao-080`, distinto do responsável pela casca; coordenação reconcilia ambos no conjunto.
- Inputs: `portfolio-proof.sha256`, `settled-proof.sha256`, `1.1/controle-01/consortiums-editor.log`, `1.9/entrada.sha256` a65b74c4, `1.9/red-tests.diff` 79bd0236, `1.9/measure-final.log`, `consortium-editor.tsx` 95955a80, `consortiums-view.tsx:150–154,296,316,419`, delta de interface e casca 18fb420d4fcf.
- Depends on: 1.1, 1.2
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Produces: consortium-origin
- Write paths: src/components/finance/consortiums-view.tsx, src/components/finance/quiet-consortiums-savings.test.tsx, src/components/finance/consortium-editor.tsx
- Exclusions: src/components/shared, src/components/ui, src/components/finance/consortium-installment-payment.tsx, src/components/finance/consortium-delete-confirmation.tsx, src/app, src/lib, src/messages, prisma, .zscripts
- Shared resources: product-inputs, consortium-tests, portfolio-dialogs
- Acceptance: Reaplicar `red-tests.diff` e comprovar RED permanente em `bun --no-env-file test src/components/finance/quiet-consortiums-savings.test.tsx` na entrada antes de editar o produto. GREEN e regressões com `quiet-obligations`, `quiet-list-readback`, `quiet-journey`, lint, tipos, scanner real nos dois módulos (cada um ≤500 linhas AST) e `arch:check` sem aviso novo por identidade. Nos dois motores conferir lista e detalhe, cancelamento normal, 422 com nova intenção, incerteza e conferência, PUT confirmado e GET imediato, retido e 503. Exigir o mesmo Editar conectado no fechamento e ao final, sem abrir por clique, Enter ou Espaço sob trava. Medir PUT por ID, GET da coleção e consultas das parcelas separadamente, proteger pagamentos e saldos. Regressão do duplo clique de 1.5 em conjunto.
- Stop: necessidade de outro caminho além da visão, editor e teste, deslocamento de efeitos ou estado financeiro para o hook, alteração da baixa/exclusão, liberação de outro envio, perda de identidade, aviso novo, excesso de tamanho ou compactação artificial.
- Resume: entrega inicial com o mesmo autor e contadores, liberação dos recursos e três entradas reconciliadas, planning, strict e preflight. A sonda 8306295e e seus 417 testes não aprovam os bytes atuais. Não exigir aprovação antecipada de 2.6.

Rule scenario: BR-PORTFOLIO-ORIGIN => AC-CONSORTIUM-ORIGIN
Rule scenario: BR-PORTFOLIO-ORIGIN => AC-CONSORTIUM-RECOVERY
Rule readiness: ready

No módulo existente `consortium-editor.tsx`, encapsular exclusivamente identidade, guarda e retorno de foco da edição e recuperação em hook chamado incondicionalmente pela visão, mantendo o ciclo de vida além do fechamento do portal. Não mover PUT, GET, estado de gravações por pai, exclusão ou baixa. Preservar feedback, casca, privacidade, trava por pai, seleção, data civil, contagem e consulta de parcelas. Exigir contrastes A→A e A→B após nova operação de mesmo status e troca de visita: callbacks antigos de abertura, fechamento ou recuperação não consultam, não consomem a intenção nem deslocam foco; o callback vigente mantém a leitura correta. Não mover o foco em resposta a um GET genérico. Provar retorno após estabilização apenas quando a ação de recuperação focada desaparece, sem interferir em outra escolha, visita, origem, painel, registro ou modal.

## Task 1.10: Origem e recibo em Contas

- Outcome: Recibo com largura mínima, Nova transação local após DELETE da transação, Nova conta após POST e Editar da conta correta após PUT.
- Owner/resolver: um autor de Contas F6; coordenação confirma contraste por método e transfere o teste comum após liberação.
- Inputs: decisão delegada F6, `tx-origin/report.md`, índices 1d8455f0, 5420fe8f e 30ffb115, `accounts-view.tsx:209–255,379–389,655–657,675,762`, 2.1 e83cb11c e 2.3 dac057cf como diagnósticos, não pré-requisitos de aceite.
- Depends on: 1.3
- Needs: 1.3 => account-return
- Produces: statement-origin
- Write paths: src/components/finance/accounts-view.tsx, src/components/finance/quiet-accounts-cards.test.tsx
- Exclusions: src/app, src/lib, src/components/shared, src/components/ui, src/messages, prisma, .zscripts
- Shared resources: product-inputs, accounts-tests, component-tests
- Acceptance: RED permanente e GREEN em `bun --no-env-file test src/components/finance/quiet-accounts-cards.test.tsx`. Conferir `quiet-statement`, `quiet-navigation`, `quiet-shell`, `quiet-list-readback`, lint, tipos e scanner. Em Chrome e Firefox preservar a origem visível ao fechar e após GET natural ou retido, Cancelar e correção após 422. Conferir identidade, efeitos SQLite e dimensões do recibo.
- Stop: consumidor ativo, nova dívida, mudança de payload, outra mutação, retomada de foco sem intenção vigente ou perda da recuperação.
- Resume: liberações explícitas, reconciliação dos dois caminhos, mandato por método e preflight sobre a mesma base.

Rule scenario: BR-LOCAL-TARGETS => AC-RECEIPT-WIDTH
Rule scenario: BR-LOCAL-TARGETS => AC-TARGET-BOUNDARY
Rule scenario: BR-LOCAL-ORIGIN => AC-STATEMENT-DELETE
Rule scenario: BR-LOCAL-ORIGIN => AC-ACCOUNT-CREATE
Rule scenario: BR-LOCAL-ORIGIN => AC-ACCOUNT-EDIT
Rule scenario: BR-LOCAL-ORIGIN => AC-LOCAL-INTENT
Rule readiness: ready

Provar primeiro o desvio ao H1 nos três métodos e os 36 px do recibo. Capturar o nó antes de abrir; ao confirmar DELETE no extrato retornar a Nova transação, nunca à linha excluída. POST e PUT de conta admitidos separadamente pela perda persistente e reutilização demonstradas. Comparar nome e ID após renomear, 10,35 em cada conta criada e saldo 4500 inalterado ao trocar só o nome. Controlar Cancelar sem escrita, GET frustrado, Tentar novamente com origem indisponível, primeira conta, tecla N, navegação, transferência e rascunhos. O GET não constitui licença para recuperar foco incondicionalmente. Sem estender a edição de transação. Recibo e controles vizinhos pela regra 17 e prova compartilhada com 1.12.

Retomada planejada: reaceite histórico, não nova implementação presumida; o teste comum já sucedeu esta autoria. Reconciliar a prova nativa pendente de POST/PUT de conta e DELETE de transação, recibo e retorno antes, durante e após GET conforme o contrato; para o recibo aplicar os mínimos e controles de [1.12](#task-112-abas-de-filtro-compartilhadas). QA objetivo recomendado Terra 6.1 High; defeito confirmado retorna ao autor existente. Na reserva F6, 1.10 → 1.11 → 1.12 → 1.13 expressa sequência de recursos, não arestas novas; exigir prova nativa e recongelamento antes dos consumidores. Para todas as retomadas, a menção a piloto-v2 no caput é histórica daquela etapa: o [checkpoint de coordenação](tasks.md#continuidade-da-coordenação--111-entregue) e a [matriz local vigente]($HOME/.agents/skills/opencode-native-orchestration/references/workflow-and-models.md#matriz-canônica-de-roteamento) orientam a retomada atual. OmniRoute é o provedor e Standard a velocidade; modelos e reasoning recomendados não são pins. Auto já foi pedido para a coordenadora e para novos elegíveis, sujeito à capacidade efetiva confirmada; em continuidade preservar sessão, autor e binding admitido. Seleção observada no despacho não comprova execução efetiva. Para nova revisão ordinária necessária, Sol 6.2 High explícito, candidato congelado e revisor novo sem autoria, salvo concessão específica aplicável. Usar `test-driven-development` em reparo comportamental ou regressão, sem RED artificial para documento, releitura ou integração já verde; `playwright-cli` para prova própria no browser sem substituir runners; `accessibility-testing` para foco, teclado e testemunho assistivo. Busca Global e LanguageSwitcher têm lacunas assistivas distintas, não um gate geral.

## Task 1.11: Editar o cartão exato

- Outcome: Mesmo Editar visível e focado no fechamento e na estabilização após PUT do cartão, sem reabertura sob trava.
- Owner/resolver: autor de Cartões F6, com reserva própria posterior à de Contas; coordenação compara o delta do teste comum.
- Inputs: `tx-origin/card-edit-{chrome,firefox}-pt-r1/browser.log`, 2.3 contas-07, `cards-view.tsx:139,254–276,321`, teste comum no último hash liberado por Contas.
- Depends on: 1.1, 1.2
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Produces: card-edit-origin
- Write paths: src/components/finance/cards-view.tsx, src/components/finance/quiet-accounts-cards.test.tsx
- Exclusions: src/app, src/lib, src/components/shared, src/components/ui, src/messages, prisma, .zscripts
- Shared resources: product-inputs, accounts-tests, component-tests
- Acceptance: RED permanente do body em `bun --no-env-file test src/components/finance/quiet-accounts-cards.test.tsx`, GREEN integral preservando 1.10, `quiet-list-readback`, `quiet-navigation`, `quiet-shell`, lint, tipos e scanner. Provar em Chrome/Firefox com cartão por ID, lista em Mais ações e detalhe, PUT direto e 422 corrigido, GET natural/retido, Cancelar e proteção de seleção posterior.
- Stop: sobreposição de leitura ou escrita no teste, necessidade de mudar o controle de criação, exclusão, saldo ou outra mutação, perda do rascunho ou arquivo acima de 500 linhas AST.
- Resume: reconferir teste e visão após liberação, hashes por reserva e preflight; não depender do GREEN de 2.3.

Rule scenario: BR-LOCAL-ORIGIN => AC-CARD-EDIT
Rule scenario: BR-LOCAL-ORIGIN => AC-LOCAL-INTENT
Rule readiness: ready

Nos dois IDs 1.10 e 1.11, exigir o mesmo nó conectado, ativo e visível antes de hover, Tab ou rolagem corretiva e após a resposta. Exercitar clique físico, Enter e Espaço sob trava; nenhuma abertura ou chamada adicional. Distinguir recusa de incerteza, preservar Cancelar normal, rascunho privado e recuperação por leitura. Contrastar A→A, A→B, visita, saída, máscara, modal e outra escolha com callbacks antigos. No cartão renomeado, comparar campos e saldo pelo ID, não pelo nome anterior. Não trocar uma origem ausente por outro registro. A ordem do teste comum é uma reserva de recurso e não uma dependência de comportamento. Não alterar código de 1.10 em 1.11.

Retomada planejada: seguir o [checkpoint de coordenação — 1.11 entregue](tasks.md#continuidade-da-coordenação--111-entregue) e a [orientação comum de retomada](#task-110-origem-e-recibo-em-contas): reconciliar status, `instructions apply` somente leitura, base, autoria e reservas, e congelar os bytes do candidato `0a23c13a7b06`; reaproveitar parecer aplicável válido se localizado ou solicitar revisão nova somente leitura antes de liberar 1.12. QA objetivo Terra 6.1 High em Chrome e Firefox para Editar do cartão exato, renomeação, 422 e GET retido; defeito confirmado retorna ao mesmo autor.

## Task 1.12: Abas de filtro compartilhadas

- Outcome: Botões das abas de QuietFilters respeitam a largura mínima com traduções curtas sem alterar os outros controles.
- Owner/resolver: autor de filtros F6; coordenação confronta a fixture com as caixas em uso no build.
- Inputs: 2.8 b3701ca0, `tx-origin/plan-retry-{chrome,firefox}-en-r1/browser.log`, `quiet-filters.tsx:76–79`, regra 17 e fonte Geist do produto.
- Depends on: 1.1, 1.2
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Produces: tab-width
- Write paths: src/components/shared/quiet-filters.tsx, src/components/shared/quiet-foundation.test.tsx
- Exclusions: src/app, src/components/finance, src/components/ui, src/lib, src/messages, docs/reference, .zscripts
- Shared resources: product-inputs, component-tests
- Acceptance: RED permanente em `bun --no-env-file test src/components/shared/quiet-foundation.test.tsx` e contraste de largura de All, GREEN preservando seleção, foco, cancelamento e layout; regressões dos consumidores, lint, tipos, scanner e medição no produto real em Chrome e Firefox.
- Stop: alteração externa aos botões das abas, necessidade de tocar tema ou CSS global, tolerância numérica, perda de seleção ou overflow.
- Resume: liberar insumos, confrontar caixa, raiz, fonte, token e escopo; novo preflight antes da escrita.

Rule scenario: BR-LOCAL-TARGETS => AC-FILTER-WIDTH
Rule scenario: BR-LOCAL-TARGETS => AC-TARGET-BOUNDARY
Rule readiness: ready

Mapear usos reais de QuietFilters em Contas/extrato, Cartões, Compras, Categorias, Investimentos, Consórcios, Parcelas e Caixinhas. Distinguir telas sem abas. Testar nomes curtos e longos, ativo/inativo, chips e caixa de pesquisa intactos. Para 1.10 e 1.12, medir recibo e abas por ID em pt/es/en, claro/escuro, 320 sem overflow, 360, 390×844 e 1440; conferir os dois eixos independentemente, com negativos fracionários, raiz e token. Gravar caixas brutas em prova complementar, fora da paridade textual entre idiomas. Não substituir Geist por fonte da fixture nem exigir igualdade das larguras entre as duas.

Retomada planejada: conforme [orientação comum](#task-110-origem-e-recibo-em-contas), somente após parecer favorável e liberação da reserva 1.11; Sol 6.2 Medium é referência para implementação e Terra 6.1 High para QA. Nos alvos cobertos, medir mínimos de 44×39 CSS px em 1440 e 44×44 em 360 e 390×844, com eixos independentes e fração abaixo do mínimo reprovada; conferir raiz, token e caixa independentemente. Controle de 320 sem overflow é separado; preservar regra mais forte do calendário.

## Task 1.13: Recuperação da criação em Parcelas

- Outcome: Retirada da recuperação focada devolve foco a Novo plano travado; nova falha devolve à recuperação da mesma criação ainda vigente.
- Owner/resolver: autor de Parcelas F6; coordenação exige demonstração da necessidade antes da passagem opcional no módulo comum.
- Inputs: `tx-origin/plan-retry-{chrome,firefox}-en-r1/browser.log`, 2.8 `created.retry.active`, `installments-view.tsx:164,220–229,376–382`, `consortium-installment-payment.tsx:53–88`, `quiet-feedback.tsx:180–184` em leitura.
- Depends on: 1.4
- Needs: 1.4 => plan-return
- Produces: plan-recovery
- Write paths: src/components/finance/installments-view.tsx, src/components/finance/quiet-obligations.test.tsx, src/components/finance/installment-plan-editor.tsx, src/components/finance/consortium-installment-payment.tsx
- Exclusions: src/app, src/components/shared, src/components/ui, src/lib, src/messages, prisma, .zscripts
- Shared resources: product-inputs, obligations-tests, component-tests, portfolio-dialogs
- Acceptance: RED permanente em `bun --no-env-file test src/components/finance/quiet-obligations.test.tsx`, GREEN com controles de 1.4, regressões de Consórcios, Parcelas e demais consumidores, lint, tipos e scanner. Provar nos dois motores por teclado e ponteiro o POST 201 único, GET 503, GET explícito retido, nova falha e sucesso, duas parcelas pendentes de 300 para total de 600 e saldos inalterados.
- Stop: necessidade de modificar pagamentos, exclusão, trava, estado financeiro ou feedback global; interferência em outro consumidor, mais de 500 linhas AST ou compactação artificial.
- Resume: comprovar escopo do hook e necessidade da passagem opcional, conferir liberação, entradas e preflight.

Rule scenario: BR-PLAN-READBACK => AC-PLAN-RETRY
Rule scenario: BR-PLAN-READBACK => AC-PLAN-RETRY-SCOPE
Rule readiness: ready

Capturar a retirada do botão efetivamente focado e testar ausência de ação quando o foco já mudou. No editor existente, encapsular somente a guarda de identidade de operação, visita e foco em hook de ciclo da visão. Em `consortium-installment-payment.tsx` admitir unicamente passagem opcional de ref/onReadback para criação se indispensável, documentar por que a visão não basta e provar os usos em Parcelas e Consórcios. A cada tentativa exigir um GET e nenhum POST extra. Provar que um resultado antigo não captura foco, nem libera outra intenção após Tab, máscara, nova abertura, outra seleção, modal ou saída.

Retomada planejada: conforme [orientação comum](#task-110-origem-e-recibo-em-contas), após a reserva de 1.12, Sol 6.2 High é candidato recomendado para o recorte crítico de diagnóstico de efeito e risco, não pin nem classificação antecipada do despacho; Terra 6.1 High para o roteiro nativo objetivo. Provar foco ao retirar o botão, GET em cada nova tentativa sem novo POST, falha seguinte e resposta obsoleta sem roubar foco.

## Task 2.1: Idiomas e privacidade

- Outcome: Sonda transversal trilíngue, navegação e privacidade estabilizada com leitura acessível.
- Owner/resolver: executor de i18n.
- Inputs: `quiet-i18n:212–267,325–640`, diagnóstico de 360/light/pt, diagramas de destinos R15, catálogos e DTOs reais.
- Depends on: 1.1, 1.2, 1.10, 1.12
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Needs: 1.10 => statement-origin
- Needs: 1.12 => tab-width
- Produces: locales
- Write paths: src/components/finance/quiet-i18n.qa.mjs
- Exclusions: src/app, src/messages
- Shared resources: qa-locales
- Acceptance: RED da sonda incompleta e do botão antigo; GREEN 18 células com 10 gráficos identificados → 0 → os mesmos 10 e conteúdo acessível restaurado, sem texto de medição. Verificar agenda bills, header vs título, nove destinos, débito, plurais, taxas, relatórios, recibos, abas, atividade, assistente e troca móvel por Mais com cookie, lang e refetch.
- Stop: gráfico ou foco não restaurado no produto, divergência de regra ou ausência de testemunha.
- Resume: provar o contraste na fixture e no produto, com decisão da Lead se ultrapassar QA.

Rule scenario: BR-COVERAGE => AC-CHARTS
Rule scenario: BR-LOCAL-TARGETS => AC-RECEIPT-WIDTH
Rule scenario: BR-LOCAL-TARGETS => AC-FILTER-WIDTH
Rule readiness: ready

Retomada planejada: conforme [orientação comum](#task-110-origem-e-recibo-em-contas), após 1.10 e 1.12, Sol 6.2 Medium é referência para a sonda e Terra 6.1 High para QA separado quando houver. Cobrir PT/ES/EN, BRL e os mesmos dez gráficos na sequência 10 → 0 → 10, sem confundir fixture com produto. A inspeção assistiva do LanguageSwitcher no cabeçalho e menu Mais permanece pendente, sem afirmar defeito: conferir nome acessível, teclado, bandeiras decorativas e leitor real quando houver ambiente autorizado, conforme o [cenário canônico](../../specs/interface-quiet-financial-os/spec.md#scenario-acessibilidade-bandeiras-decorativas-e-conformidade-visual).

## Task 2.2: Shell e identidade

- Outcome: Três programas de lançamento, rotas e operações com árvore e dados compatíveis.
- Owner/resolver: executor do shell.
- Inputs: hash antigo do shell, `primary-operations:689–743`, `search-parity:313–324`, navegação, busca por dez fontes e referências antigas fixadas.
- Depends on: 1.1, 1.2, 1.3, 1.10
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Needs: 1.3 => account-return
- Needs: 1.10 => statement-origin
- Produces: shell
- Write paths: src/components/finance/quiet-account-transaction-focus.qa.mjs, src/components/finance/quiet-search-parity.qa.mjs, src/components/finance/quiet-primary-operations.qa.mjs
- Exclusions: src/app, src/messages
- Shared resources: qa-shell
- Acceptance: RED hash/bundle/heading; GREEN 18 células por runner com os casos dos 96/102/42 controles de origem. Incluir seleção por conta e filho, busca e vínculo por ID, fontes indisponíveis, Extrato e descrição, clique e teclado, foco de retorno, notificações e assistente. Usar módulos reais acoplados de obrigações.
- Stop: identidade perdida no produto ou comparação que exige adulterar hash.
- Resume: separar versões, comprovar a origem e obter decisão sobre falha de produto.

Correção r1/5 sobre 2f99f89c7f6b: restaurar clique externo real em região neutra sem force em `search-parity`, além de abrir busca. RED sem a dispensa por ponteiro externo, sem usar blur ou outra ação que já feche o painel. GREEN da matriz preservando casos, identidade e transferência.

Retomada planejada: conforme [orientação comum](#task-110-origem-e-recibo-em-contas), após 1.10, manter o autor r1 se a atribuição estiver vigente; Sol 6.2 Medium é referência, não novo binding. Comprovar painel aberto antes do clique neutro, sem abrir Busca nem forçar blur para produzir a dispensa. Na Busca Global a fala real do nome e posição do resultado ativo em PT/ES/EN não foi verificada; seguir o [roteiro de leitor de tela F2](../../../docs/validacao-complementar-pr15.md#anúncios-por-leitor-de-tela-f2) quando o ambiente for autorizado: DOM e teclado não comprovam fala.

## Task 2.3: Contas e exclusões

- Outcome: Recuperação, exclusões e foco por registro, controle de rascunho e duplicidade.
- Owner/resolver: executor de contas.
- Inputs: 30 casos de accounts-cards e 78 de keyed-deletion-focus, contrato de escrita, contas de saldo suficiente e controle insuficiente.
- Depends on: 1.1, 1.2, 1.3, 1.10, 1.11
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Needs: 1.3 => account-return
- Needs: 1.10 => statement-origin
- Needs: 1.11 => card-edit-origin
- Produces: deletions
- Write paths: src/components/finance/quiet-accounts-cards.qa.mjs, src/components/finance/quiet-keyed-deletion-focus.qa.mjs
- Exclusions: src/app, src/messages
- Shared resources: qa-accounts
- Acceptance: RED dos payloads, reenvio e heading; GREEN 18 células por runner, incluindo os 30 casos e os 13 por célula de keyed-deletion-focus. Das quatro exclusões, provar `account/Excluir/late` e `card/Excluir/late` aqui, com GET retido, confirmação e origem por ID. Provar foco tardio, 422, 503, 202, perda de transporte e GET frustrado com contagem de escritas.
- Stop: divergência de efeito financeiro, foco ou perda de rascunho no produto.
- Resume: reproduzir com a coordenação e encaminhar à Lead se real.

Rule scenario: BR-COVERAGE => AC-WRITE
Rule scenario: BR-COVERAGE => AC-IDENTITY
Rule scenario: BR-LOCAL-ORIGIN => AC-ACCOUNT-CREATE
Rule scenario: BR-LOCAL-ORIGIN => AC-ACCOUNT-EDIT
Rule scenario: BR-LOCAL-ORIGIN => AC-STATEMENT-DELETE
Rule scenario: BR-LOCAL-ORIGIN => AC-CARD-EDIT
Rule readiness: ready

Após F6, tornar estritas a identidade e visibilidade de Nova conta, Editar da conta e do cartão e Nova transação no fechamento, sob trava e depois da releitura. Preservar 422 corrigido, cancelamento e controles anteriores, sem aceitar H1 ou body como destino válido.

Retomada planejada: conforme [orientação comum](#task-110-origem-e-recibo-em-contas), após 1.10 e 1.11, Sol 6.2 High é candidato recomendado ao recorte crítico de identidade e efeito, não pin de despacho; QA separado objetivo Terra 6.1 High. Nos dois runners conferir ID, resposta tardia, escrita e GET, recusa, incerteza e releitura; defeito real retorna ao dono do produto.

## Task 2.4: Cancelamento e coleções

- Outcome: Controles de cartões, compras e categorias alcançáveis com vínculo e retorno por ID.
- Owner/resolver: executor de coleções; coordenação prova Cancelar no produto.
- Inputs: 120 controles de origem, contraste geométrico no stand sintético, casca e CSS reais.
- Depends on: 1.1, 1.2
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Produces: collections
- Write paths: src/components/finance/quiet-cards-purchases-categories.qa.mjs
- Exclusions: src/app, src/messages
- Shared resources: qa-collections
- Acceptance: RED de Cancelar com identificação da versão, viewport e geometria; GREEN 18 células com clique normal, foco reconectado, nenhuma escrita em cancelamento, temas, itens, vínculos e exclusões.
- Stop: controle inalcançável no produto ou divergência não explicada.
- Resume: discriminar fixture de produto e obter decisão da Lead para o que exceder o mandato.

## Task 2.5: Composição e agenda

- Outcome: Composição, calendário, gráficos, abas e análise com máscara e layout reais.
- Owner/resolver: executor de composição.
- Inputs: provas dos 54 e 48 cenários, estrutura de QuietHeading, agenda e contrato de privacidade.
- Depends on: 1.1, 1.2
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Produces: analytics
- Write paths: src/components/finance/quiet-componentization.qa.mjs, src/components/finance/quiet-analytics-calendar.qa.mjs
- Exclusions: src/app, src/messages
- Shared resources: qa-analysis
- Acceptance: RED H2 antigo e nome da agenda; GREEN 18 células por programa com um H1, rotas, região e lista bills, dias acionáveis, erros, privacidade e reflow; nenhuma divergência aberta.
- Stop: perda de cobertura de gráficos ou controle de largura.
- Resume: isolar cenário e distinguir a versão e a causa com a coordenação.

Correção 1/5 após ADJUST: medir os dias acionáveis 10 e 15 e a visibilidade integral ao receber foco, exigir 44×44 em 360/390 e manter a prova de 320 em ambos os temas; testar Enter e Espaço. Verificar seleção, agenda e estado pressionado imediatamente depois do clique no dia vazio e separadamente depois do teclado. Registrar método e URL de toda mutação antes de analisar corpo e rejeitar escritas inesperadas mesmo sem corpo ou com JSON inválido. Negativas dirigidas, 18 células por programa e prova complementar de 320 sem inflar a matriz.

Correção r2/5 sobre 8667e0c3823d: em análises, registrar URL e método efetivos de Request, incluindo precedência de init, antes de responder. RED com DELETE sem corpo no lugar do GET previsto de `/api/debts`, GREEN recusando a escrita mesmo com erro capturado e aceitando leitura genuína. Preservar as contraprovas de r1, calendário, reflow e os 17 IDs.

Retomada planejada: conforme [orientação comum](#task-110-origem-e-recibo-em-contas), manter o autor r2 se a atribuição estiver vigente; Sol 6.2 Medium é referência. Fechar a lacuna do runner observando método e URL efetivos de `Request` com precedência de `init`, preservando GET legítimo e rejeitando escrita inesperada mesmo sem corpo. 2.5 e 2.6 estão prontas por dependência, não por isolamento: conferir F6, reservas e recongelamento; não despachar automaticamente o lote projetado.

## Task 2.6: Carteiras e diálogos

- Outcome: Exercitar abertura, edição, exclusão, retorno e revalidação nas duas carteiras.
- Owner/resolver: executor de carteiras.
- Inputs: 45, 108 e 55 cenários de origem, contrato de dialogs e carteiras, linhas de ação, menus e seleções atuais.
- Depends on: 1.1, 1.2, 1.5, 1.8, 1.9
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Needs: 1.5 => pending-focus
- Needs: 1.8 => asset-origin
- Needs: 1.9 => consortium-origin
- Produces: portfolios
- Write paths: src/components/finance/quiet-investments-editor.qa.mjs, src/components/finance/quiet-consortiums-editor.qa.mjs, src/components/finance/quiet-finance-dialog-shell.qa.mjs
- Exclusions: src/app, src/messages
- Shared resources: qa-portfolios
- Acceptance: RED de abertura/edição antiga; GREEN 18 células por programa, acionadores de movimentações e mais ações, cancelamento, origem conectada antes/depois do GET e controle de cliques repetidos, sem divergência aberta. Em `list/Excluir/late` de Consórcios, verificar que o GET retido remove o registro após fechamento e o foco permanece num controle conectado distinto do body.
- Stop: ação indisponível ou efeito inesperado comprovado no produto.
- Resume: revisar dados e prova de produto antes de prosseguir.

Preservar o 422 seguido do duplo clique real no mesmo ponto, verificando anúncio antes e após Escape pendente, sem substituir o clique ou recuperar artificialmente o foco perdido. Comparar com clique simples e dispensa fora de pendência. Após 1.8/1.9, exigir o acionador exato da abertura e registro, não H1 ou fallback arbitrário. Cancelar após incerteza não consulta ou reenvia; provar trava funcional e recuperação por GET distinguindo coleção, detalhe e demais leituras. Observar estabilização e não roubo de foco após escolha. Preservar denominadores e o mapa histórico.

Correção r1/5 sobre 4e853fd45ed3: nos três programas, restaurar o duplo clique real nos envios que o executavam em 87b7b538c4af, mantendo os simples e o contraste de sobreposição específico. Comprovar dois pressionamentos confiáveis, uma intenção e uma escrita, mesmo anúncio focado antes e após Escape sem Tab corretivo. Não exigir sobreposição onde ela não pertence ao cenário. Contraste negativo da perda de um pressionamento e nova grade completa; se houver falha real, preservar e devolver apenas o delta.

Retomada planejada: conforme [orientação comum](#task-110-origem-e-recibo-em-contas), manter o autor r1 se a atribuição estiver vigente; Sol 6.2 Medium é referência. Recuperar duplos reais somente nos cenários aplicáveis, preservar cliques simples e a sobreposição específica, provando uma intenção e uma escrita. A prontidão por dependência de 2.5 e 2.6 não prova isolamento: conferir F6 e recongelamento sem despachar automaticamente o lote projetado.

## Task 2.7: Metas e recorrências

- Outcome: Validar ações diretas do orçamento e a recuperação das operações de recorrência.
- Owner/resolver: executor de ferramentas.
- Inputs: 60 e 42 casos históricos, testes de recuperação R14 e parser de entrada localizada.
- Depends on: 1.1, 1.2, 1.6, 1.7
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Needs: 1.6 => budget-return
- Needs: 1.7 => recurring-return
- Produces: widgets
- Write paths: src/components/finance/quiet-goals-widgets.qa.mjs, src/components/finance/quiet-recurring-focus.qa.mjs
- Exclusions: src/app, src/messages
- Shared resources: qa-widgets
- Acceptance: RED menu antigo e escrita ausente; GREEN 18 células por runner, trocar ações diretas por identidade, distinguir 77,50 de 77.50 por idioma com valores e chamadas observados; manter controles de erro e foco.
- Stop: reenvio ou bloqueio indevido real.
- Resume: revalidar intenção e GETs com a coordenação.

Rule scenario: BR-RECURRING-ORDER => AC-PUT-GUARD
Rule scenario: BR-RECURRING-ORDER => AC-GET-STALE
Rule scenario: BR-RECURRING-ORDER => AC-UNCERTAIN-CANCEL
Rule readiness: ready

Correção 1/5 após ADJUST: exigir foco no anúncio pendente e identidade do criador em ambos os momentos nos dois DELETE, recusar body, section e div. Preservar a cobertura anterior e distinguir em browser B bloqueada durante PUT de A e GET antigo resolvendo com B legitimamente aberta (ID, valores e foco inalterados). Não substituir a prova de callbacks 1.7 ou afirmar paridade literal com HEAD. Somar Cancelar direto de criação, edição e exclusão após 503/transporte sem GET implícito ou reenvio, retorno de foco utilizável e conferência explícita posterior. Manter o caminho de conferência antes de cancelar. Revalidar cada programa em 18 células com controles negativos de identidade, foco e tráfego.

Incluir no mapa de Orçamento mensal a escolha pelo editor real do mês e ano da exclusão bloqueada sem retroceder a data civil. Verificar mensagens, ações e leituras por período em pt/es/en; preservar os casos anteriores e as 18 células de cada programa. A prova nos dois motores pertence à integração e não aumenta a contagem das células dos runners.

## Task 2.8: Parcelas e caixinhas

- Outcome: Exercitar diálogos, prévia, aporte, recuperação e cancelamento sem reenvio.
- Owner/resolver: executor de planos e metas de poupança.
- Inputs: 54 casos de origem, primeira interrupção em Criar Plano e regras atuais de escrita.
- Depends on: 1.1, 1.2, 1.4, 1.12, 1.13
- Needs: 1.1 => qa-contract
- Needs: 1.2 => surfaces
- Needs: 1.4 => plan-return
- Needs: 1.12 => tab-width
- Needs: 1.13 => plan-recovery
- Produces: obligations
- Write paths: src/components/finance/quiet-installments-savings-dialogs.qa.mjs
- Exclusions: src/app, src/messages
- Shared resources: qa-obligations
- Acceptance: RED trava do botão após erro; GREEN 18 células, estados de leitura, rascunho em recusa, confirmação explícita em incerteza, foco e ausência de baixa ou aporte indevido. Em `caixinhas/exclusao/late`, verificar que o GET retido remove o registro após fechamento e o foco permanece num controle conectado distinto do body.
- Stop: divergência do valor ou da ação no produto.
- Resume: provar a distinção com a coordenação e escalar defeito externo.

Rule scenario: BR-LOCAL-TARGETS => AC-FILTER-WIDTH
Rule scenario: BR-PLAN-READBACK => AC-PLAN-RETRY
Rule readiness: ready

Substituir a mera coleta de `created.retry.active` por asserção de foco contextual durante o GET e após a resposta, incluindo nova falha. Reter os nove IDs e o controle tardio de Caixinhas. Medir All na lista e conferir detalhe nos três idiomas.

Retomada planejada: conforme [orientação comum](#task-110-origem-e-recibo-em-contas), após 1.12 e 1.13, Sol 6.2 Medium é referência para a sonda e Terra 6.1 High para QA separado. Preservar nove cenários e 18 células, verificando foco durante e depois da leitura, inclusive após nova falha.

## Task 3.1: Documentação e aceite

- Outcome: Instruções utilizáveis, mapa de casos, execuções integradas e pareceres do candidato final.
- Owner/resolver: executor documental e executor de validação integrada em reservas sucessivas. A coordenação confere a prova, o delta e os pareceres antes da entrega.
- Inputs: deltas revistos, matriz R15, relatório de casos e hash dos insumos.
- Depends on: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8
- Needs: 2.1 => locales
- Needs: 2.2 => shell
- Needs: 2.3 => deletions
- Needs: 2.4 => collections
- Needs: 2.5 => analytics
- Needs: 2.6 => portfolios
- Needs: 2.7 => widgets
- Needs: 2.8 => obligations
- Produces: acceptance
- Write paths: README.md, docs/reference/frontend-componentization-coverage.md, docs/reference/design-system.contract.md
- Exclusions: AGENTS.md, openspec/specs, src, .zscripts
- Shared resources: integrated-build, sqlite, browser-stand, qa-reference
- Acceptance: contraste inicial 0/15 e relatório incompleto recusado; executar quinze runners no candidato, conferir 270 identidades únicas e casos reais, 14 suítes + invariantes, `bun --no-env-file run check`, `test:sqlite`, build inerte e jornada real independente em Chrome/Firefox com SQLite, 432 células e controles atingidos de busca, recibos, recorrências, gráficos e navegação. Validar links pelas duas entradas e concordância, preservar histórico, registrar limites e parecer novo.
- Stop: evidência faltante, revisão negativa, deriva de insumo ou defeito além do mandato.
- Resume: reconciliar efeitos, revisar correção delimitada e repetir provas afetadas antes de verify, retrospectiva e novo verify.

Rule scenario: BR-COVERAGE => AC-MATRIX
Rule readiness: ready

F6: reconciliar no README §CI, contrato visual §Fundamentos, §Privacidade e §Telas e referência §§5.2–5.3 e Jornada as regras de 1.10–1.13 e os limites dos diagnósticos anteriores. Revalidar no produto integrado recibos e consumidores das abas em uso, recuperação de criação e cada método admitido, com dados sintéticos e índices de rede e foco. Guardar medições brutas por ID, tema, largura e idioma fora dos fatos de paridade. Recongelar insumos após editar docs/reference e repetir os quinze programas, incluindo os já aceitos individualmente. Executar 270 células únicas dos programas e 432 do produto, com controles de 320 separados. Não converter resultados parciais ou observações da fixture em provas do build.

Atualizar a seção de foco do contrato visual para identificar Nova conta, Nova transação, Transferir e Novo plano, a trava durante a releitura e os limites de conservação do rascunho. No README e na referência de cobertura distinguir os casos históricos dos observados na matriz final, preservando os REDs prévios. Comparar a mesma sequência com SQLite em Chrome/Firefox e o foco em ambos os instantes, testar não roubo, não reenvio e saída de contexto. Vincular o relatório final ao novo índice de insumos, inclusive os testes, documentos e módulos extraídos.

Reconciliar no contrato visual:33,48,55 a pendência da casca, Novo limite e Nova transação recorrente e a recuperação sem recadastro. No README e referência de cobertura distinguir as três provas A/B, Cancelar direto e após conferência, mapa de todos os consumidores da casca, contraste #17 e calendário incluindo 320. Conferir os dois motores, a contagem de escritas, o fechamento e a releitura nos cenários F3/F4, as regressões e o scanner de tamanho nos novos bytes, inclusive 2.4 r1 preservada. Cada prova declara insumos e limites; reusar evidências intactas, repetir as afetadas.

Incluir F5 na referência de cobertura e no contrato visual:48,58–59. Documentar retorno à origem exata sob trava, condições de recuperação, contraste de foco após estabilização, contagem separada de consultas e os limites das provas. Revalidar nos dois motores sobre o candidato integrado e incluir os três programas de 2.6 no mapa de 15 sem contar diagnósticos de H1 como aceite.

1.6 r2: atualizar o contrato visual:33–37,48 e a referência de cobertura de Metas e Orçamento mensal (0017), distinguindo lista por mês civil e recuperação por mês e ano escolhidos no cadastro. Conferir a indicação do Resumo no README. Validar em Chrome e Firefox com dados sintéticos e relógio isolado da página avançando de janeiro para fevereiro, nunca retrocedendo: selecionar janeiro no editor verdadeiro, conferir ano, erro e sucesso da recuperação, troca de destino com GET retido, cancelamento e ausência de mutação adicional. Registrar por idioma, período, controle, URL e foco, distinguindo esta prova da matriz dos nove destinos. Não alterar relógio do host ou recuar o da página para simular acesso histórico.

Retomada planejada: conforme [orientação comum](#task-110-origem-e-recibo-em-contas), consumir as oito saídas 2.x, inclusive 2.4 e 2.7 já aceitas, sem reabri-las por rotina. Usar `project-documentation`; Terra 6.1 High é referência para documentação e validação objetiva, Sol 6.2 High candidato recomendado como executor para juízo integrado, distinto do revisor independente novo Sol 6.2 High. Conciliar 270 células de fixture (15×18, larguras 360/390/1440) e 432 do produto (9×3×2×4×2, incluindo 320, Chrome/Firefox e SQLite sintético); controles dirigidos de 320 são separados. Registrar separadamente a inspeção assistiva pendente de [LanguageSwitcher](#task-21-idiomas-e-privacidade) e a fala real não verificada da [Busca Global](#task-22-shell-e-identidade), com seus limites, sem somar denominadores, criar gate geral ou impor essas provas às telas independentes. Conferir gates e documentos do contrato sem escrever specs canônicas.
