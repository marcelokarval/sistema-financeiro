# Retrospective: reconciliar-objetivos-das-caixinhas

## Evidence

- **Candidato e base.** Candidato Bridge `41bb235543ec8e9f3241f5f285f717524efc219e25a7d4f1a33b06f4f04c54a7`; base e HEAD `938d867104413d1aec2dc677fafcc91ce7de1aae`, no checkout adotado. As duas saídas aceitas constam de [tasks.md](tasks.md). Os 68 caminhos da cobertura Bridge e os 389 insumos do navegador têm identidades distintas.
- **Verificações.** `openspec validate reconciliar-objetivos-das-caixinhas --strict --json` e o guard `planning`, `preflight` e `candidate` saíram 0. O primeiro `bridge_guard.py verify` saiu 0 às **02:16:26 UTC de 24/12/2026** com a revisão e o veredito registrados, antes desta retrospectiva. Esse guard verifica formato, identidade e frescor das entradas; não substitui a prova independente.
- **Provas de comportamento.** O `check` isolado completo saiu 0: 1.817 aprovações, 78 ignorados e zero falhas, mais 72 testes de scripts. SQLite isolado: 96 aprovações, 46 em Caixinhas, com sete sobreposições reais testemunhadas; essa prova foi reaproveitada por identidade, não reexecutada na retomada. O QA focal posterior a Cartões saiu 0 e confirmou a mesma Caixinha em andamento, `140/200` no GET, conquista mantida e data igual à da única chave SQLite, sem mudança de conta ou extrato.
- **Revisão e aceite.** A revisão integrada independente de 02:11:56–02:15:03 UTC foi favorável às quatro regras e aos 12 cenários no candidato acima. [verify.md](verify.md) e [evidence.json](evidence.json) preservam o escopo da prova revisada e a projeção do aceite técnico local. O check verde de Cartões sustenta o gate geral, mas o delta dessa fixture não é uma entrega de Caixinhas.

## Wins, misses and plan deviations

- **Estado atual separado do histórico.** Reabrir a Caixinha não regrava saldo nem gera efeitos financeiros laterais. A primeira conquista fica persistida, com data apenas quando há fato registrado. Os ensaios de concorrência, aborto e reaplicação preservaram a chave única e a atomicidade. Tratar o dado legado sem data como `NULL` evita inventar histórico.
- **As provas melhoraram com a revisão.** A primeira prova do PUT só de saldo precisava ler `100/100` antes de consultar Conquistas; o replay distinguiu a falha esperada de uma premissa não verificada. O primeiro QA integrado expirou na Central e ficou inconclusivo. O ensaio passou com prontidão e requisições instrumentadas, sem atribuir uma causa ao timeout anterior. Na descrição de RED, relatar só as asserções efetivamente alcançadas evitou atribuir passos posteriores às execuções que já tinham falhado.
- **Cartões foi uma frente separada.** A comparação da base com o novo código impediu atribuir a Caixinhas as quatro falhas da fixture Quiet. O ajuste oportuno foi somente na fixture; a guarda real de Editar foi preservada e a re-revisão confirmou o teste negativo. O novo check conservou as 1.895 identidades, mudando somente os quatro resultados esperados. As provas e reservas de Quiet foram devolvidas à sua coordenação sem reabrir a tarefa de foco nem seus aceites históricos.
- **Alocação de modelos.** Sol Medium executou 1.1 e Sol High executou 1.2; cada fatia teve uma rodada de correção, sem troca de autor. Isso informa adequação ao recorte observado, não compara causalmente custo, velocidade ou qualidade entre tarefas diferentes. O esforço da frente Cartões e o da revalidação de fechamento são registrados separadamente, no histórico privado.

## Capability and execution mode

| Capability | Actual native name | Mode | Status | Evidence / reason |
|---|---|---|---|---|
| Planejamento e retomada | OpenSpec `status`, `instructions apply`; `bridge_guard.py` | Leitura e estrutura no checkout adotado | usado | Revisão do plano preservada; dependência 1.1 → 1.2 e checkpoints em `tasks.md`. |
| TDD | Bun 1.4.2, runner SQLite isolado e testes de componentes | Worker próprio OpenChamber | usado | RED cronológico, replay identificado, GREEN, controles e regressões descritos no relatório. |
| Revisão | OpenChamber `session.create` com `ownWork` | Independente e somente leitura | usado | Revisões por fatia, correção documental e parecer integrado no candidato e nas provas finais. |
| QA focal | Playwright CLI no stand descartável | Worker próprio OpenChamber | usado | Reteste no conjunto pós-Cartões com BOM Prisma isolado e encerramento dos recursos próprios. |
| Workspace / entrega | Checkout existente; `bridge_guard.py verify` | Fechamento técnico local | usado | Sem criar worktree, versionar, sincronizar, arquivar, publicar ou ativar. |

## Surprises and follow-up

- **Reutilizar provas conforme o alcance.** A montagem do navegador incluía um arquivo Bun de Cartões não consumido pelo stand. Atualizar a lista e repetir só o cenário focal deu prova para o conjunto vigente sem reexecutar indiscriminadamente o SQLite. O QA numérico é pelo GET, não por cada número do DOM; não exclui uma requisição abortada antes de resposta. Os demais contrastes visuais e de idiomas mantêm seu escopo original.
- **CI e ativação são recortes futuros.** O operador de CI deve verificar `sqlite3`, `python3` e `strace` no job efetivo se for qualificar a esteira. O operador de release deve seguir o [runbook](../../../docs/operacao-empacotamento.md#preparar-a-base-e-iniciar) para upgrade autorizado e prova do pacote, sem ativação parcial. Este fechamento não prova CI remoto, build, tarball, implantação ou alteração de banco real.
