# Plano de implementação

**Goal:** Corrigir as ocorrências confirmadas no escopo aprovado pelo mantenedor.

**Architecture:** Correções na fronteira que deriva os valores, datas e rótulos; agregados sem hidratar a coleção.

**Tech Stack:** Bun 1.4.2, Next.js, React, Prisma/SQLite, next-intl, Radix e Sonner existentes.

**Spec:** deltas em `specs/` e `design.md`.

**Skill mapping and observed invocation:** `brainstorming`, `writing-plans`, `executing-plans`, `test-driven-development`; implementação sob responsabilidade da autoria e revisão encaminhada pela coordenação.

## Global Constraints

Base 668a781, sem worktree/instalação/publicação. Fixtures sintéticas e sandbox conforme o projeto. Executar valores/datas primeiro, e só depois os controles. Preservar todos os não rastreados preexistentes.

## Review Focus

Fatura de débito, hoje não vencido, tipo herdado no PATCH semântico de PUT, fevereiro bissexto, estado ativo coerente com Enter e Tab.

## Task 1.1: F1: próximos vencimentos

- Depends on: none
- Outcome: O GET de próximos vencimentos MUST incluir apenas despesas recorrentes ativas no seu recorte e MUST NOT alterar as consultas de previsão, processamento ou cadastro de recorrências.
- Inputs and dependencies: escopo aprovado pelo mantenedor e delta robustez-api-datas-e-schema; sem saídas de outra tarefa.
- Scope and decisions: responsável pela implementação; arquivos src/app/api/upcoming-bills/{route.ts,route.test.ts}. Excluir migração, mudanças econômicas não pedidas e dados reais. Escrita no checkout original por aprovação de sandbox; parar se falhar teste, preflight ou controle de sandbox.
- Expected acceptance evidence: GET real em SQLite sintético: lista e totais 100; despesas semanais, faturas e locale preservados.
- RED command and observed failure: `bun --no-env-file test src/app/api/upcoming-bills/route.test.ts`: 1 falha esperada, lista incluía `salary` (3 passavam).
- GREEN command and observed result: mesmo comando, 4 passaram, montantes da lista e resumo corretos.
- Review candidate identity and reviewer: ver digest no relatório `verify.md`; revisão independente somente leitura a ser encaminhada pela coordenação.

## Task 1.2: F2/F4: valores e atraso de Parcelas

- Depends on: none
- Outcome: A carteira e o detalhe MUST somar valores das parcelas pagas e abertas separadamente, conservar o principal, e contar ou filtrar atrasos somente de parcelas abertas com vencimento antes do início do dia civil local. A coleção MUST NOT carregar todos os filhos.
- Inputs and dependencies: escopo aprovado pelo mantenedor e delta integridade-fluxos-financeiros; sem saídas de outra tarefa.
- Scope and decisions: responsável pela implementação; arquivos src/app/api/installments/{route.ts,portfolio.test.ts,route.test.ts}; src/lib/installment-selection.ts; src/components/finance/installments-view.tsx; catálogos installments PT/ES/EN e quiet-investments-installments.test.tsx. Excluir migração, mudanças econômicas não pedidas e dados reais. Escrita no checkout original, via aprovação quando requerida; parar se falhar teste, preflight ou controle de sandbox.
- Expected acceptance evidence: GET lista e detalhe em fixture; vencida ontem, hoje, amanhã, paga, status histórico; status OVERDUE e filtro do detalhe, sem filhos na coleção.
- RED command and observed failure: suite portfolio: faltavam métricas e ?status=OVERDUE trazia b em vez de a.
- GREEN command and observed result: suite portfolio + installment-selection, 17/17 em cada um de UTC/Bahia/Kiritimati.
- Review candidate identity and reviewer: ver digest no relatório `verify.md`; revisão independente somente leitura a ser encaminhada pela coordenação.

## Task 1.3: F3: mês de Contas

- Depends on: none
- Outcome: Contas MUST consultar a API inclusiva de transações usando o primeiro e o último dia civil local do mês corrente.
- Inputs and dependencies: escopo aprovado pelo mantenedor e delta robustez-api-datas-e-schema; sem saídas de outra tarefa.
- Scope and decisions: responsável pela implementação; arquivos src/components/finance/accounts-view.tsx; src/components/finance/quiet-accounts-cards.test.tsx (usa date-fns já instalado). Excluir migração, mudanças econômicas não pedidas e dados reais. Escrita no checkout original, via aprovação quando requerida; parar se falhar teste, preflight ou controle de sandbox.
- Expected acceptance evidence: Fevereiro bissexto e virada do ano em UTC, America/Bahia e Pacific/Kiritimati; mesma API inclusiva.
- RED command and observed failure: suite quiet-accounts-cards em Kiritimati: limites da consulta incorretos.
- GREEN command and observed result: 46/46 na rodada conjunta com transactions em cada um de UTC/Bahia/Kiritimati.
- Review candidate identity and reviewer: ver digest no relatório `verify.md`; revisão independente somente leitura a ser encaminhada pela coordenação.

## Task 1.4: F5: agenda das parcelas

- Depends on: 1.2
- Outcome: Ao gerar novas parcelas, o sistema MUST limitar o dia de vencimento ao último do mês-alvo a partir do dia-base original, sem editar parcelas históricas.
- Inputs and dependencies: escopo aprovado pelo mantenedor e delta integridade-fluxos-financeiros; consome fixture criada para 1.2.
- Scope and decisions: responsável pela implementação; arquivos src/app/api/installments/{route.ts,portfolio.test.ts}. Excluir migração, mudanças econômicas não pedidas e dados reais. Escrita no checkout original, via aprovação quando requerida; parar se falhar teste, preflight ou controle de sandbox.
- Expected acceptance evidence: POST real em fixture com primeiro vencimento 31/01/2026 e consulta da agenda persistida.
- RED command and observed failure: suite portfolio: 03/03 em vez de 28/02.
- GREEN command and observed result: 17/17 na rodada com seleção em cada um de UTC/Bahia/Kiritimati.
- Review candidate identity and reviewer: ver digest no relatório `verify.md`; revisão independente somente leitura a ser encaminhada pela coordenação.

## Task 1.5: F6: categorias de transação

- Depends on: none
- Outcome: O extrato MUST limpar a categoria incompatível ao alterar o tipo. POST e PUT de transações MUST validar nova associação ou mudança de tipo dentro da transação antes de alterar saldos; omissão em edição sem mudança de tipo preserva a associação e limpar explicitamente é válido.
- Inputs and dependencies: escopo aprovado pelo mantenedor e delta integridade-fluxos-financeiros; sem saídas de outra tarefa.
- Scope and decisions: responsável pela implementação; arquivos src/components/finance/{accounts-view.tsx,account-transaction-fields.tsx,quiet-accounts-cards.test.tsx}; src/app/api/transactions/{route.ts,route.test.ts}; src/messages/{pt,es,en}/api.json. Excluir migração, mudanças econômicas não pedidas e dados reais. Escrita no checkout original, via aprovação quando requerida; parar se falhar teste, preflight ou controle de sandbox.
- Expected acceptance evidence: Teste de estado visível ou interação do formulário e teste POST/PUT; casos válidos, 400 localizado e saldo intacto.
- RED command and observed failure: dois formulários retinham categoria e POST incompatível respondia 201.
- GREEN command and observed result: 46/46 na rodada conjunta em cada um de UTC/Bahia/Kiritimati; inclui PUT com saldo intacto e erros PT/ES/EN.
- Review candidate identity and reviewer: ver digest no relatório `verify.md`; revisão independente somente leitura a ser encaminhada pela coordenação.

## Task 1.6: F7/I1: resultados da busca

- Depends on: none
- Outcome: Na Busca Global, somente crédito MUST mostrar fatura, e setas no campo MUST anunciar nome e posição do resultado ativo antes de Enter sem interceptar Tab. O X MUST usar um nome localizado específico para fechar a busca.
- Inputs and dependencies: escopo aprovado pelo mantenedor e delta interface-quiet-financial-os; sem saídas de outra tarefa.
- Scope and decisions: responsável pela implementação; arquivos src/components/finance/{global-search.tsx,quiet-navigation.test.tsx,quiet-search-parity.qa.mjs}; src/messages/{pt,es,en}/shell.json. Excluir migração, mudanças econômicas não pedidas e dados reais. Escrita no checkout original, via aprovação quando requerida; parar se falhar teste, preflight ou controle de sandbox.
- Expected acceptance evidence: Resultado sintético de crédito/débito e anúncio localizado em PT/ES/EN; teclado e foco em browser quando disponível.
- RED command and observed failure: `bun --no-env-file test src/components/finance/quiet-navigation.test.tsx`: resultados de débito incluíam fatura e a área de anúncio estava ausente nos 3 idiomas.
- GREEN command and observed result: rodada de interface (quiet-navigation, language-switcher, quiet-transversal, store): 70/70; setas e Enter, Tab não interceptado, e X localizado `Fechar busca`/ES/EN.
- Review candidate identity and reviewer: ver digest no relatório `verify.md`; revisão independente somente leitura a ser encaminhada pela coordenação.

## Task 1.7: I2/I3/I4/I5/I6: controles localizados

- Depends on: none
- Outcome: O gatilho de busca MUST incluir a legenda visível no nome acessível; o seletor de idioma MUST incluir autônimo e sigla. O painel Mais MUST ter um único X localizado; Sonner MUST localizar região e X. A ação que só navega a Compras MUST identificá-lo, e o comando de notificações MUST dizer Marcar todas como lidas em português.
- Inputs and dependencies: escopo aprovado pelo mantenedor e delta internacionalizacao-frontend; sem saídas de outra tarefa.
- Scope and decisions: responsável pela implementação; arquivos src/components/finance/{app-header.tsx,language-switcher.tsx,mobile-nav.tsx,quick-actions.tsx,finance-toaster.tsx,quiet-navigation.test.tsx,language-switcher.test.tsx,quiet-componentization.qa.mjs}; src/app/layout.tsx; src/lib/store.test.ts; src/messages/{pt,es,en}/{shell,common,notifications}.json; docs/reference/design-system.contract.md. Excluir migração, mudanças econômicas não pedidas e dados reais. Escrita no checkout original, via aprovação quando requerida; parar se falhar teste, preflight ou controle de sandbox.
- Expected acceptance evidence: Contratos de render/harness em PT/ES/EN; provar nome, único X e navegação sem criação.
- RED command and observed failure: rodada de quiet-navigation e language-switcher: gatilho global sem legenda acessível, seletor sem autônimo/sigla, X do Mais sem nome localizado, marcação coletiva ainda “Ler tudo”; Sonner não tinha integração de nomes.
- GREEN command and observed result: mesma rodada conjunta 70/70, checando saída de render e handlers de PT/ES/EN.
- Review candidate identity and reviewer: ver digest no relatório `verify.md`; revisão independente somente leitura a ser encaminhada pela coordenação.

## Reaceite das tarefas 1.2, 1.4, 1.5, 1.6 e revisão do runner

- A coordenação recusou o digest `354df1e737264ae80521faa79926e19cd5aa90d68aa28e191d7169b3bb9b462f`. Mesma base, mesmo autor e escopo; o manifesto não ganhou caminhos.
- 1.2/F4: RED no rótulo de carteira de plano legado OVERDUE, mesmo com zero atrasos. GREEN com filtro e cabeçalhos coerentes, sem regravar o estado.
- 1.4/F5: RED no POST/GET formatado, 3 falhas em Bahia e 1 em Kiritimati (UTC já passava). GREEN para civil limpa/com espaços, meia-noite ISO, instante com hora e fevereiro bissexto; mesma função de formatação que o detalhe consome.
- 1.5/F6: RED no editor ao reenviar categoria incompatível em alteração de notas. GREEN em captura do payload e PUT em SQLite sintético: omissão preserva vínculo e saldo, troca incompatível sem limpar recebe 400, null limpa, categoria compatível reassocia.
- 1.6/I1: RED quando Enter ativava resultado invisível com carga ativa. GREEN no componente com fechar/reabrir, promessa pendente e resultados novos; confere lista, contagem, anúncio e teclado sem interceptar Tab. Isto não é evidência DOM.
- Runner: leitura via Git do ref 55fa76d7 confirmou nomes antigos, diferentes dos nomes no candidato. Locators exatos por variante e comparação de foco por identidade conectada do elemento. O preflight bwrap voltou a falhar no loopback; sintaxe verificada, execução e aceitação de navegador abertas.
- I6: tradução aceita. Limitação pré-existente e fora da rodada: item com data futura pode continuar não lido, porque a marca coletiva registra o instante atual. Sem mudanças no armazenamento de leitura.

## Terceira rodada: reaceite de 1.5 e fixture de 1.1

- Candidato `5d270af0f709125ac3ba30fbf6e1b8fb0a7edf0310f3917625e0f6f00589f1f2` recusado em F6. Base, branch, escopo e autor confirmados; demais resultados da segunda revisão preservados com os limites de prova já registrados.
- 1.5/F6: teste em SQLite descartável reproduziu 200 com saldo 0,30 na resposta e 0,10 na releitura ao editar notas de despesa 0,20 com categoria legada. Outros REDs: limpar categoria com campos financeiros iguais; mudar valor, tipo e conta. O PUT não escreve se os campos financeiros efetivos não mudarem. Concilia antes de incluir a relação de conta, mantendo uma transação; teste de aborto SQLite verifica rollback em ambas as contas e no lançamento. PUT/GET e leitura das contas conferidos para omissão/null, alteração legítima e rejeição. Nenhum reparo de dados históricos.
- 1.1/F1: o teste de domingo em Kiritimati retornava contagem 2 em vez de 1, pois meio-dia UTC já era segunda no fuso. Fixture agora usa domingo local; regra e asserções inalteradas.
- O passo de SQLite opt-in de CI permanece obrigatório e inalterado; o bwrap local não permite configurar loopback. A suíte padrão com fixtures descartáveis não substitui esse passo. Navegador e tecnologia assistiva continuam não verificados, sem contornar sandbox.

## Checkpoint histórico da autoria

- Mandato: escopo aprovado pelo mantenedor e registrado em [brainstorm.md](brainstorm.md). Workspace: checkout original, branch fix/resumo-transferencias e base 668a781. Bundle `superpowers-bridge` efetivo do usuário, versão declarada 2.0.0.
- IDs 1.1–1.7: implementação/testes locais por um único autor. Os checkboxes representam a execução da fatia, não o aceite. As métricas, comportamento, nomes e retorno de foco devem ser conferidos pela revisão independente. Não alterar o candidato durante a revisão.
- Suite SQLite opt-in e QA DOM dependem do preflight bwrap; ele falhou ao criar loopback. Não contornar. Provas RED/GREEN usaram fixtures sintéticas da suíte padrão; harness de componentes não comprova a fala de leitor de tela ou foco real. Próximo passo registrado à época: a coordenação encaminharia revisão integral e, em ambiente homologado, as provas opt-in. Deltas não sincronizados com specs principais e mudança não arquivada.

