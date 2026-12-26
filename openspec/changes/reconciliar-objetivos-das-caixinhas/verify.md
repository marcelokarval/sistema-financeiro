# Verification report

## Candidate

41bb235543ec8e9f3241f5f285f717524efc219e25a7d4f1a33b06f4f04c54a7

## Mandatory checks

- [x] structural
- [x] tests
- [x] review

## Overall Decision

- [x] PASS

## Evidence and outstanding gaps

**Escopo.** Base e HEAD `938d867104413d1aec2dc677fafcc91ce7de1aae`. O candidato Bridge vincula os 68 caminhos declarados no manifesto aprovado e os artefatos de planejamento e progresso; não é o fingerprint das 31 saídas (`a4ed78110d4152cbe62e24b3ecc4426f9adbf7b9223c1916f67c557118d746c8`). As saídas e os insumos manifestados permanecem iguais aos do parecer integrado anterior. A correção de `quiet-card-purchases.test.tsx` pertence a uma frente separada; alterou apenas esse consumidor Bun, não o código de Cartões nem os caminhos manifestados do Bridge. Os 389 insumos atuais do navegador foram congelados separadamente (`cf055c2aea6f9d6e0f96a15b8595aa466b09559d1df37396960139a659e700ff`), conforme *Candidate coverage*: a única diferença para a lista histórica é esse teste. O BOM Prisma gerado em isolamento coincide entre os recibos relevantes, em 18 arquivos (`ac107588a8df0081476ee2f8c6c6c715f3438b0abc597f5719e133d55ba2bb81`); isso não equivale ao inventário integral do ambiente. Recibos brutos, telemetria e identidades privadas ficam fora dos artefatos versionáveis.

**Estrutura.** `openspec validate reconciliar-objetivos-das-caixinhas --strict --json`, `bridge_guard.py planning`, `preflight` e `candidate`, do bundle `superpowers-bridge` efetivo, saíram 0. `instructions apply` mostra dois checkboxes marcados. Os aceites técnicos das saídas constam dos checkpoints em `tasks.md`; o gate integrado é separado.

### 1.1 — `savings-current-state`

- `AC-SAV-REOPEN`: RED em PUT/GET para a mesma meta `100/200` ainda sinalizada como alcançada, antes do novo POST. GREEN reabre sem regravar saldo, preserva conta/extrato, permite novo aporte e termina em `201/200` com recusa posterior sem efeito. SQLite com e sem conta, revalidado na integração.
- `AC-SAV-BOUNDARY`: RED no estado de `150/120` e `150/150`, na escrita da flag legada depois da travessia em `150/150,01` e no primeiro GET da criação já no alvo. A última asserção interrompeu o caso antes dos dois estados legados divergentes. GREEN cobre esses dois estados, além dos limites e da ausência de mudança lateral.
- `AC-SAV-ASSERT`: RED aceita a asserção contraditória; GREEN devolve `400 VALIDATION_ERROR` e preserva a linha inteira, aceita a asserção coerente e conserva `404` para ID inexistente com corpo válido. Respostas localizadas demonstradas em SQLite.
- `AC-SAV-ORDER`: RED aceita o PUT que se tornou incorreto após o aporte, apesar do saldo vigente `95/100`; GREEN com seis ordens em série e seis sobreposições reais. Testemunha de tentativa de trava na segunda conexão antes de soltar a primeira, inclusive a recusa com zero linhas, e readback de respostas, linhas e sentinelas.
- `AC-SAV-ACTION-CLOSED`: no RED o callback obsoleto abriu um diálogo com `goal: null`; a asserção falhou antes da inspeção das requisições e não prova POST indevido. GREEN com ação ausente nos pontos da meta alcançada e callback obsoleto que não abre diálogo nem emite POST, preservando Editar/Excluir e cancelamento. O navegador confirmou a remoção da ação na lista.
- `AC-SAV-ACTION-OPEN`: o RED de reabertura para no estado antigo, sem observar tentativa de aporte posterior. GREEN em componentes e navegador permite novo aporte no mesmo ID após GET vigente, com filtro mantido, devolução de foco a `#savings-create` e respeito à escolha de foco no controle de componente. Sob máscara, as provas de componente verificam a proteção da ação.
- `AC-SAV-SUMMARY`: a primeira divergência RED no GET real é `isCompleted: true` em `100/200` e 50%, antes de verificar contagens e previsão. GREEN comprova meta única `100/200`, 0 de 1 alcançadas, 50%, previsão de quatro meses a R$ 25/mês e controles de contribuição zero, meta fechada e agregados mistos inalterados.
- `AC-SAV-PRECISION`: RED de falso 100% em Metas recentes e RED da ordem mista junto ao limiar; GREEN de ordenação por precisão comparável e de subcentavo, um centavo e zero, separando status dos valores apresentados. Testes exercitaram `0,28/0,29`, detalhe, progresso e atributos acessíveis, máscara interna, sentinelas e rótulos localizados. Contrastes de controle já verdes não foram classificados como RED. A prova independente visual cobriu o foco, o status e o reflow em 1440/390 nos dois temas; não certifica toda a acessibilidade nem o detalhe próprio de Caixinhas no navegador.
- `AC-SAV-READBACK`: a primeira divergência RED é a ausência da aba `goals` após o GET 503. GREEN usa o callback de edição e a montagem real dos componentes, conserva aba e detalhe pelo mesmo ID e origem, rejeita resposta substituída e recupera por GET, sem repetir o PUT. Os totais e itens da leitura D foram conferidos na prova; a previsão tem prova no GET real, não no DOM depois do retry.

Recibos: `red-api.log`, `red-api-expanded.log`, `red-caixinhas-ui.log`, `red-central.log`, `1.1/r1/f1-red.log`, `1.1/r1/check-candidato-final.log`, `1.1/r1/instrumento-4.log`; superfícies afetadas repetidas em `1.2/r1/test-sqlite.log` e `1.2/r1/check.log`, com as provas de componente por cenário. A re-revisão de 1.1 aprovou F1–F3.

### 1.2 — `savings-achievement-retained`

- `AC-SAV-MILESTONE`: RED cronológico no GET da conquista, sem contar a tentativa de setup que falhou. Replay do teste final contra a saída de 1.1 em montagem somente leitura confirma HTTP 200, mesmo ID, `100/100` no corpo e no SQLite, com conta/extrato intactos, antes do GET bloqueado. GREEN para POST já alcançado, PUT só de alvo, PUT só de saldo e aporte: chave única, data A persistida, retenção após reabrir/excluir/reconectar e novo alcance. `99/100` sem marco é controle já verde na base, não RED.
- `AC-SAV-LEGACY`: RED no GET da base anterior atribui data de leitura ao legado; GREEN reaplica o upgrade SQL real, distingue flag verdadeira de saldo suficiente sem flag, preserva data SQL `NULL` ou data nativa existente, faz readback após reconexão e aporte nativo, comprova aborto após o DDL e reaplicação dos mesmos bytes sem alterar apenas por ler. O widget sem data é caracterização em pt/es/en por componente, não RED nem prova do navegador integrado.
- `AC-SAV-MILESTONE-ATOMIC`: RED mostra que uma operação elegível ainda termina bem na base mesmo sob a condição de falha do marco; GREEN força falha de `INSERT` real no SQLite em POST, PUT só alvo, PUT só saldo e aporte, preservando a linha inteira, conta/extrato e ausência de marco. O controle sem falha conclui. Duas Caixinhas cruzam sob sobreposição real testemunhada no mesmo SQLite e mantêm uma PK e a primeira data.

Recibos anteriores: `red-milestone.log`, `red-final.log`, `1.2/r1/replay-red.log`, `1.2/r1/green-focal.log`, `1.2/r1/test-sqlite.log`, `1.2/r1/stand.log` e QA independente `stand-qa.log`. A re-revisão de 1.2 resolveu a sequência da asserção do PUT só de saldo e o procedimento do runbook. A prova SQLite antecedente foi requalificada pelos insumos preservados, não reexecutada: 96 aprovações ao todo, 46 na lane Caixinhas, e sete sobreposições com testemunha de `strace` (seis de 1.1, uma de 1.2).

**QA focal atual.** Em 24/12/2026, 02:05:34–02:08:16 UTC, `bash .tmp/reconciliar-objetivos-das-caixinhas/1.2/r1/stand.sh` saiu 0 em fixture sintética nova (log `b99feb5edfea9c25fe464ec16953ed05afe6953d66947658e81263c2edd8f3bf`). Marco inicialmente bloqueado, 0/1 e sem data. Após as três respostas de mutação esperadas sobre a mesma Caixinha, o retorno ao Resumo no mesmo documento acionou dois GETs reais com HTTP 200. A UI exibiu «Em andamento» e a conquista desbloqueada. `140/200` foi confirmado no GET, não por asserções individuais dos números no DOM. A primeira data permaneceu no GET e na única PK SQLite; conta e extrato ficaram intactos. Browser e stand encerrados. O observador não exclui pedidos abortados antes da resposta; não foi reexecutado navegador para legado ou es/en. Fontes substitutas offline; o timeout histórico não se repetiu e sua causa permanece indeterminada.

**Gate geral atual.** O `bun --no-env-file run check` completo e isolado, sem filtro, saiu 0 de 01:48:29 a 01:50:44 UTC em 24/12/2026. Typecheck, lint, arquitetura, suíte e scripts executados; 1.817 aprovados, 78 ignorados, zero falhas em 81 arquivos, mais 72 testes de scripts. A composição de Cartões e o SHA da fixture foram conferidos no mount somente leitura; os demais caminhos relevantes foram reconciliados com as listas protegidas. A comparação das 1.895 identidades por caminho, nome e multiplicidade encontrou somente os quatro resultados de Cartões alterados para aprovação. O predecessor 1.813/78/4 permanece histórico. Log atual `75a6700f681aa15aa8c0742a8a71986f47f234f070d18346df4634ea28730926`; comparação e composição no pacote privado de revalidação. Avisos: sete de lint e 20 de arquitetura, zero erros. O check não executa a lane SQLite opt-in.

**Limites de operação.** README e runbook reconciliados; `sqlite3`, `python3` e `strace` são pré-requisitos da lane Caixinhas, mas não houve prova da disponibilidade desses binários no CI. Build de produção, tarball, instalação, ativação e release estão fora desta verificação local; specs principais não sincronizadas.

**Revisão integrada.** Parecer independente anterior no Bridge `632a2e4fbc8ec40f2500e22327150bff219ba41408903cbb70498ba81647747d` foi favorável às quatro regras, 12 cenários e correções I1–I3, sem residual da primeira onda. O produto de Caixinhas manteve os mesmos bytes. O parecer independente pós-Cartões, em 24/12/2026, das 02:11:56 às 02:15:03 UTC, foi favorável em aderência, qualidade e integração no candidato acima. O parecer cobre os corpos preservados anteriores à projeção: `verify.md` `b50a6b437cd24e644572301ae2169ae6d7e770014518605e6abddef5d3f9580c` e `evidence.json` `e4e00e449fa9dbf0d0604a47189922409b4ceb7471fa1cab12ed8d74c42517d5`. A Piloto aceita tecnicamente o conjunto para fechamento local no mesmo candidato. Nenhuma ativação.
