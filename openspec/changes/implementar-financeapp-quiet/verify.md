# Verification report

## Candidate

457d34f922390ea6705d80bdc4e1807d6a25cc1e3641c552e162a7e2b625c0e6

## Mandatory checks

- [x] structural
- [x] tests
- [x] review

## Overall Decision

- [x] PASS

## Evidence and outstanding gaps

**Aceite técnico local dos contratos aprovados de `implementar-financeapp-quiet`**, incluindo 3.1/R15. As 12 tarefas foram executadas e revisadas. Nenhum bloqueante demonstrado em aberto nesse recorte. A conformidade integral da especificação anterior de internacionalização tem duas pendências descritas no fim. O resultado não equivale a aceite humano do produto final, validação em produção ou autorização para publicar.

### Identidade, revisão e fontes

- Checkout `$HOME/Backup/Projetos/nextjs/sistema-financeiro`, branch `docs/arquivar-classes-condicionais`, base e HEAD `938d867104413d1aec2dc677fafcc91ce7de1aae`. Produto local sem commit, incluindo arquivos novos. Referência aprovada: `download/financeapp-quiet.html` (`af7187873420b1631440a8f101ad0ad3bb0b9247e0c70e6030d32ad2068f9174`). A prova de execução vem da aplicação Next.js com APIs reais e SQLite sintético.
- [Manifesto](candidate-manifest.json): 228 caminhos, 178 rastreados e 50 novos. Em `.tmp/quiet-prod/`, `product-3a8e0de7e1ad.sha256` tem SHA-256 `3a8e0de7e1ad47379f1acd854d731572cc224464ca3506df306933707d85323f`; `r15-proof.sha256`, com 1.338 entradas, tem SHA-256 `beae96d650ada928fb4cc23effea5827df287d1868ae05f37a6a6929e30aba14`. Ambos conferidos por `sha256sum --quiet -c`. Os arquivos de prova locais não são distribuídos pelo Git. O índice de produto inclui 21 PNG além dos 207 caminhos textuais. Os originais da galeria R15 são evidência adicional do build final.
- [Plano](plan.md), [tarefas e histórico](tasks.md), [evidência estruturada](evidence.json) e [desenho](design.md) correspondem ao mesmo candidato. O último registro em tarefas é o congelamento pré-revisão; este relatório registra o resultado posterior sem alterar a entrada revisada. O guard comprova estrutura e frescor dos caminhos declarados, não cobertura semântica ou independência.
- Executor R15 `ref-sessao-002`, escritas encerradas. Revisor novo `ref-sessao-001`, somente leitura, confirmou o candidato antes e depois e aprovou aderência e qualidade da R15 e das tarefas 1.1, 1.2, 2.1–2.9 e 3.1. Ambos com `omniroute/cx/gpt-6.3-astra#high` solicitado em Standard; modelo anunciado, esforço e modalidade sem confirmação telemétrica independente. O revisor reconferiu os índices, código e documentos, capturas, dez verificadores de evidência e releituras SQL. Avaliou Bun, build e browser pelos registros, sem executar novas suítes.

### Comandos e resultados no produto congelado

Comandos a partir da raiz, CLI `$HOME/.local/bin/openspec` e bundle de usuário `superpowers-bridge` v2 em `$HOME/.local/share/openspec/schemas/superpowers-bridge`, sem sobreposição. `openspec validate implementar-financeapp-quiet --strict` aprovado; `instructions apply` 12/12, DAG sem sucessor, `planning`, `preflight` e `candidate` sem bloqueio de regra. `git diff --check` sem ocorrências nos rastreados. Sequência do guard, com os mesmos argumentos em cada verificação:

```bash
guard=$HOME/.local/share/openspec/schemas/superpowers-bridge/scripts/bridge_guard.py
change="$PWD/openspec/changes/implementar-financeapp-quiet"
base=938d867104413d1aec2dc677fafcc91ce7de1aae
python3 -B "$guard" planning --change "$change"
python3 -B "$guard" preflight --repo "$PWD" --base "$base" --change "$change"
python3 -B "$guard" candidate --repo "$PWD" --base "$base" --change "$change"
python3 -B "$guard" verify --repo "$PWD" --base "$base" --change "$change"
```

| Prova | Resultado observado | Registro em `.tmp/quiet-prod/` |
| --- | --- | --- |
| Bun 1.4.2 `bun --no-env-file run check` | Typecheck aprovado; lint 9 avisos, AST 23 avisos em 89 arquivos, ambos sem erros. 1.476 testes passaram, 41 ignorados, zero falhas em 80 arquivos; 72/72 de scripts. | `3706b041`, `check-wave15.log` |
| `bun --no-env-file run test:sqlite` | 60/60 em execuções isoladas, contabilizadas separadamente do check. | `23d9371c`, `sqlite-23d9371c.log` |
| `bun --no-env-file run build` com URL SQLite inerte | Compilado, 41/41 páginas, build `PmFtII3WdfhcjTCbBThD2`. | `1c9f167b`, `build-1c9f167b.log` |
| `bun --no-env-file test src/components/finance/quiet-obligations.test.tsx -t 'R1[45] Parcelas'` | 24 divergências e 30 controles válidos antes do reparo; depois 54/54. Regressão de seis arquivos 321/321. | `ca39f183`, `bcffcb66`, `ff115a07`; `r15-tdd-{red,green,regressions}.log` |
| Navegadores e banco sintético | Chrome e Firefox: 216 células por motor, 432/432 no total (nove destinos × pt/es/en × claro/escuro × 320/360/390/1440). Um H1, ação visível, sem os cortes, transbordamentos ou alertas inesperados medidos. | `835f979f`, `r15-integrated.log`, `r15-{chrome,firefox}` |

### Regras e contrastes observados

Os identificadores curtos remetem aos tickets e rodadas de [tasks.md](tasks.md). RED é a divergência observada antes do reparo da respectiva tarefa, não uma execução sobre bytes já corrigidos. GREEN mostra a execução após a correção, mantida na regressão final `3706b041` e nas provas de produto pertinentes. Contrastes de preservação já verdes são identificados como tais. A relação completa entre IDs e comandos representativos está em [evidence.json](evidence.json). Caminhos abreviados partem de `src/components/finance/`, exceto `shared/` em `src/components/` e `api/` em `src/app/`.

| Tarefa e regra | Cenário e teste de política | RED → GREEN e efeito exigido |
| --- | --- | --- |
| 1.1 BR-QUIET | AC-HIDE · `shared/quiet-foundation.test.tsx:69,144,317` | `01c06539`, `6e5bde7e` → `a340f992`, `c8b729f7`: nenhum valor ou estado privado reaproveitado nos três slots ou portal; cancelamento invalida ação. |
| 1.1 BR-QUIET | AC-SHOW · `shared/quiet-foundation.test.tsx:193,227,381` | `a3ad0e8b`, `0287f41c` → `04d3efdb`: BRL e unidades localizadas, filtros coerentes; limitar só a barra. |
| 1.1 BR-QUIET | AC-READBACK · `shared/quiet-foundation.test.tsx:131,406` e `quiet-list-readback.test.tsx:270` | `e7cd78ed` → `e2aba397`; R6 `c2696701`/`02bbae25` → `f3b7e11d`: após confirmação, recuperar pela leitura vigente sem repetir escrita. |
| 1.1 BR-QUIET | AC-WRITE · `shared/quiet-foundation.test.tsx:247,428,469`, `quiet-journey.test.tsx:671,741` | `0287f41c` → `04d3efdb`; R3 `dcec9270`/`9402afaa` → 295 regressões: trava por intenção e por SPA, recusa preserva editor, incerteza exige conferência. |
| 1.2 BR-LINKS | AC-TRANSFER · `api/transactions/route.test.ts:119` e `api/transfer/route.test.ts` | `fa77d487` → `5e5a2f02`: PUT/DELETE unilateral e conversão recusados; rota própria reconcilia os dois saldos. |
| 1.2 BR-LINKS | AC-ORDINARY · `api/transactions/route.test.ts:58,72,157` | Controle positivo já verde no RED `fa77d487`, mantido em `5e5a2f02`: validação e reconciliação de operação comum e alteração só de notas. |
| 1.2 BR-LINKS | AC-LINKED · `api/categories/route.test.ts:51,58,73` | `fa77d487` → `5e5a2f02`: oito vínculos, inclusive limite isolado; recusa sem cascata e renomeação válida. |
| 1.2 BR-LINKS | AC-FREE · `api/categories/route.test.ts:82` | Controle positivo já verde no RED `fa77d487`, mantido em `5e5a2f02`: trocar tipo e excluir categoria livre. |
| 1.2 BR-DUE | AC-DUE · `api/upcoming-bills/route.test.ts:51,94`, `api/installments/portfolio.test.ts:42` | `4fcd150f`/`4abc8d54` → `b251524e`/`9eb82529`: dia civil, pai, filho e primeira aberta nos dois fusos. |
| 1.2 BR-DUE | AC-NODUE · `api/upcoming-bills/route.test.ts:153,169`, `api/consortiums/validation.test.ts:86` | Mesmos RED e GREEN de BR-DUE: excluir pais encerrados e débito, sem inventar vencimento ou apagar histórico. |
| 2.2 BR-SUMMARY | AC-OVER · `quiet-summary.test.tsx:81–86` | `36e2b575` → `000251cd`: 260% e R$ 799 acima; posição e fluxo identificados. |
| 2.2 BR-SUMMARY | AC-RANGE · `quiet-summary.test.tsx:52`, `api/purchases/route.test.ts` | `f724f44f`, `2cbe7900`/`f912f683` → `000251cd`, `27f2cc7f`/`461b3804`: série mensal, intervalo de compras e agenda independentes. |
| 2.3 BR-LEDGER | AC-STATEMENT · `quiet-statement.test.tsx:559,681`, `quiet-accounts-cards.test.tsx:1243` | `bdf46199`, `99e010d7` → `a2af5dbd`, `3e1068cf`: escopo, CSV, transferência neutra e prévia das duas contas. |
| 2.4 BR-LEDGER | AC-CARD · `quiet-card-purchases.test.tsx:124,158,171` | `9bbd0bd8` e complementares → `661598d9`: excluir débito da dívida, omitir campos de crédito e tratar erro de cópia. |
| 2.4 BR-LEDGER | AC-ITEMS · `quiet-card-purchases.test.tsx:192,225,253` | Mesmo ciclo 2.4 e `a9921fbb` → `955197ae`: três unidades de 40 totalizam 120; bloquear item incompleto; ranking e CSV no recorte. |
| 2.4 BR-LEDGER | AC-META · `quiet-card-purchases.test.tsx:214` | Ciclo `9bbd0bd8` e complementares → `661598d9`: metadados sem sobrescrever itens, valor, vínculos ou instante. |
| 2.5 BR-LEDGER | AC-USAGE · `quiet-category-links.test.tsx:115,133,145` | `8ba287fc`, `c10ee084` → `5db394d9`: contagem incompleta não libera exclusão; conferir vínculos e ID da confirmação. |
| 2.6 BR-ASSETS | AC-POSITION · `quiet-position.test.tsx:18`, `quiet-investment-mutations.test.tsx` | `9057842f`, `56228f34` → `5a35395a`: diferença simples sem dividendos, sem divisão por zero, prévia por operação. |
| 2.7 BR-ASSETS | AC-GOAL · `quiet-goal.test.tsx:257` | `aa973120`, `516ca1af` → `4ccecb10`: aporte único de 100 só na meta, conta de referência; prioridade restrita à visita. |
| 2.8 BR-ASSETS | AC-PAY · `quiet-obligations.test.tsx:389,427` | `c0744cde` → `0976c217`: confirmar o filho 9 com 8 em aberto, sem débito automático; distinguir acumulado, dinheiro e contagem. |
| 2.8 BR-ASSETS | AC-STALE · `quiet-obligations.test.tsx:409,416` | `7339c6aa`, `5b075840` → `0976c217`; `1300384e` → `6ff5c239`: ID ausente ou trocado invalida confirmação; recuperar sem perder rascunho. |
| 3.1 BR-ASSETS | AC-INSTALLMENT-CENTS · `quiet-obligations.test.tsx:754`, `api/installments/validation.test.ts:96` | `8358448e`, `fd3fb57e` → `f92483a9`: teto só sobre resto real; UI 6/6 e POST 12/12, inclusive manual. |
| 3.1 BR-SUMMARY | AC-QUICK-STATS · `quiet-analysis-calendar.test.tsx:480,504` | `29825854`, `44817eb5` → `f92483a9`, `5fad51a0`: só consulta vigente muda resultado, erro e espera; 10/10. |
| 3.1 BR-LEDGER | AC-MASK-FOCUS · `quiet-statement.test.tsx:147` | `d72e5d0a` → `587126f7`: preservar o acionador público e o foco com V, Enter e Espaço; 8/8. |
| 3.1 BR-QUIET | AC-CALENDAR-TARGETS · `quiet-analysis-calendar.test.tsx:1781` | `2d3b2328` → `587126f7`: 42/42 alvos a partir de 44 × 44 CSS px, alinhamento, foco e contenção. |
| 3.1 BR-PRIVACY | AC-HIDE-CHARTS · `quiet-journey.test.tsx:91`, sonda nº 3 `quiet-i18n.qa.mjs` | `d72e5d0a` → `587126f7`: remover gráficos e texto residual de medição, restaurar ao revelar. 6/6 e sonda 18/18 por motor. |
| 3.1 BR-QUIET | AC-RECURRING-RECOVERY · `quiet-tools.test.tsx:894–1010` | `6ec65948` → `56a28ea5`: cinco cenários com dados, um vazio e três de confirmação incerta ou concorrência por motor. Uma escrita por intenção. |
| 3.1 BR-ASSETS | AC-SCHEDULE-DIFFERENCE · `quiet-obligations.test.tsx:778–843` | `6ec65948` → `56a28ea5` para zero; `ca39f183` → `bcffcb66` para empates e agregados. 57/57 por navegador na R15. |

**Tarefas sem pares próprios.** 2.1: `quiet-shell`, `quiet-navigation` e `quiet-transversal`, `9026401f` e `c1b90370` → `abf6a448`, `35da0643` (126 testes); busca, seleção por identidade, histórico, preferências e teclado. 2.9: `quiet-tools`, `quiet-recurring-receipts` e `src/i18n/invariants.test.ts`, `f9b701d2` → `3313327a`, `c2f62654` → `146eca53`; seletor por ID, 79 verificações DOM após `55817cb5`, plural, privacidade e assistente sob demanda. Em ambos os casos a comprovação integrada usa os fluxos vigentes.

### Integração e reaceite

- R15 alterou apenas `installments-view.tsx`, `quiet-obligations.test.tsx`, [README](../../../README.md) e [contrato visual](../../../docs/reference/design-system.contract.md). A diferença subtrai os centavos decimais do principal dos centavos do total exibido (`paid + remaining`). Usa `Intl.NumberFormat.formatToParts` em BRL e `BigInt`, antes da formatação local da diferença. Não arredonda cada parcela. Agenda 10,065 e principal 10,075 dão −0,01; a inversão dá +0,01. Duas de 5,035 contra 10,07 dão zero e duas de 5,0375 contra 10,065 dão +0,01.
- `r15-proof.py before after` e `r15-recovery-proof.py after header controls` (Python 3 com `-B`, em `.tmp/quiet-prod/`): tickets `e948d3de` e `6a226049`. Por motor, 3/18 → 18/18 fracionários, 15/18 → 18/18 agregados; 21/21 casos originais preservados. Comparação decimal independente dos indicadores, consulta dos planos e filhos no SQLite, quatro saldos intactos e nenhuma gravação durante a navegação. `r15-comparison.png` registra exemplos. Recorrências continua recuperando somente por GET, sem processamento indevido.
- `835f979f`: `r15-direct-proof.py`, `r15-statement-proof.py`, `r15-history-proof.py`, `r15-previous-proof.py`, `r15-controls.py`, `r15-read-proof.py`, `lists-proof.py` e `r15-reconcile.py` conferiram os grupos descritos no fim de `tasks.md`. Por motor: F1–F7 25/25, leituras 81/81, quatro listas 27/27 cada, histórico 17/17 e cancelamento 12/12 por largura testada, um acionador por lançamento em 31 linhas, duas sequências de extrato 14/14 e corridas 8/8. Em Chrome, UTC e Bahia 38/38 por sentido.
- Jornada 7/7, retorno 2/2, ferramentas e privacidade 24/24, mutações 32/32, estados 7/7 e oito consultas SQL por motor: transferência de 500 deixa 4.000 e 13.000, compra registra 3 × 40, aporte não debita a conta, baixas atingem só os filhos confirmados. 57 ambientes e 67 sessões encerrados no lote integrado com galeria. Nove PNG `r15-gallery/chrome/full-*.png`, 1440 px de largura e 900–1965 px de altura, sem cortes no conteúdo principal medido, alertas ou escritas. Dados sintéticos.
- Conferidos 80 links locais e suas âncoras nas cinco entradas revisadas. Descoberta independente por `README.md:19,137` e `AGENTS.md:74–79,87` → `docs/reference/design-system.contract.md:60–64` convergiu com o delta de interface. O desenho black/light foi aplicado aos nove destinos sem importar a simulação do protótipo. Os quatro deltas de interface, integridade, acessibilidade e privacidade permanecem locais; atualização das specs principais e arquivamento exigem mandato distinto.

### Limites do aceite

1. **Runner histórico.** `r13-sandbox.log:9–10` registra `360/light/pt missing header newEntry aria-label (Novo lançamento)` após a sonda nº 3. A expectativa de `quiet-i18n.qa.mjs:325,438–442` correspondia à base; o redesign passou a usar “Nova transação” no cabeçalho (`app-header.tsx:149–159`, `src/messages/pt/shell.json:52`). “Novo lançamento” continua sendo o título do seletor. Foram verificados o fluxo atual com e sem contas (24 + 24 combinações, 456 verificações por motor), a sonda de privacidade e os controles adjacentes. As asserções restantes do runner interrompido e a aprovação conjunta dos 14 runners e `quiet-i18n.qa.mjs` não foram comprovadas. A modernização requer escopo próprio.
2. **Avisos de tamanho.** `global-search.tsx`, `receipt-generator.tsx` e `recurring-transactions.tsx` tinham 489/392/478 linhas físicas na base. Já na integração inicial o gate contou 557/503/542 (`check-31.log:46,50,54`); no conjunto atual, 559/503/571 (`check-wave15.log:46,50,54`). São três novos `large-tsx-file` do redesign, anteriores à R15. O gate sem erros não resolve essa dívida. Cabe à Lead encaminhar a redução por escopo próprio.

Esses dois itens impedem declarar conformidade plena com [internacionalização, linhas 44–56](../../specs/internacionalizacao-frontend/spec.md). A Lead delimitou o aceite aos contratos desta mudança; não dispensou as exigências anteriores. Não há prova de aparelho físico, teclado virtual, leitor de tela, WebSocket conectado ou CI remoto. Não houve acesso à base pessoal, migração, publicação, sincronização ou arquivamento.
