# Retrospective: implementar-financeapp-quiet

## Evidence

- Candidato `457d34f922390ea6705d80bdc4e1807d6a25cc1e3641c552e162a7e2b625c0e6`; base e HEAD `938d867104413d1aec2dc677fafcc91ce7de1aae`. A primeira execução de `bridge_guard.py verify` com os argumentos do [relatório](verify.md) retornou `status: ok` e nenhum ID impedido por regra. O guard valida os registros e o frescor das entradas declaradas; o parecer e as provas de produto têm fontes separadas.
- [Evidência](evidence.json) de 12 tarefas e 28 pares de regra/cenário. Índices locais reconferidos: 228 arquivos de produto e 1.338 entradas de prova. `openspec validate implementar-financeapp-quiet --strict` aprovado. `bun --no-env-file run check`: 1.476 testes aprovados, 41 ignorados, 72 de scripts aprovados e zero falhas. `test:sqlite`: 60 verificações; `build`: 41 páginas. Há 9 avisos de lint e 23 de arquitetura.
- `PmFtII3WdfhcjTCbBThD2`: 432 células nos dois navegadores, nove destinos em pt/es/en e BRL, ambos os temas e quatro larguras. Cada motor confirmou 57 contrastes de diferença em Parcelas, nove cenários de recuperação de Recorrências e oito consultas de persistência na jornada integrada. Nove capturas completas do produto com dados sintéticos em `.tmp/quiet-prod/r15-gallery/chrome/`.
- Revisor independente `ref-sessao-001` aprovou aderência e qualidade da R15 e do conjunto nesse candidato. Não identificou bloqueante no escopo delimitado. A conformidade histórica de internacionalização permanece parcial. Não se infere aceite humano final ou autorização de publicação.

## Wins, misses and plan deviations

**O que funcionou.** A referência visual virou fluxos com efeitos verificáveis. Na transferência, a prova conferiu os dois saldos; no aporte e na baixa, conferiu também a ausência de débito indevido. Os controles de agenda distinguiram o filho escolhido de outra parcela aberta. A separação entre confirmação de gravação e recuperação de leitura evitou reenviar operações já aceitas. Os testes de concorrência variaram a ordem de chegada, inclusive quando a resposta antiga era a única bem-sucedida.

**O que escapou às primeiras provas.** Testes isolados de tela não reproduziam troca de destino, reabertura de diálogo, foco e respostas tardias em conjunto. A matriz de larguras tampouco detectava uma diferença monetária errada. A R14 acertou os 21 casos originais, mas em `r15-before-decimal-{c,f}` só 3/18 contrastes fracionários e 15/18 de agregado passaram por motor. O controle de 2 × 5,035 mostra por que arredondar cada filho produziria um resultado diferente da métrica. A R15 comparou os centavos dos dois indicadores já agregados com a mesma semântica decimal BRL e preservou os registros. `r15-proof.py before after` confirmou 18/18 em cada grupo por motor.

**Desvios e decisões.** Após as duas ondas integradas, os reparos adicionais foram exceções delimitadas e registradas em [tasks.md](tasks.md), sem reiniciar o orçamento automático. A R15 foi determinada pela Lead por delegação, limitada à apresentação, teste e documentação de Parcelas. A máscara passou a desmontar os gráficos e a remover o texto residual de medição conforme o desenho aprovado. A expectativa anterior está reconciliada no [delta de privacidade](specs/estabilidade-privacidade-resumo-e-cartoes/spec.md). As specs principais ainda não foram sincronizadas.

## Capability and execution mode

| Capability | Actual native name | Mode | Status | Evidence / reason |
| --- | --- | --- | --- | --- |
| Planning | `brainstorming`, `writing-plans`, `openspec-ff-change` | inline | used | Desenho aprovado recuperado em `brainstorm.md`; invocações em `plan.md:14`, contrato marcado e planning válido. |
| TDD | `test-driven-development`, `openspec-apply-change`, `subagent-driven-development` | subagent | used | `tasks.md:26` e histórico por ID; R15 `ref-sessao-002`, 24 falhas antes do reparo, 54/54 depois. |
| Review | `requesting-code-review`, `subagent` | independent | used | Novo revisor sem autoria, identidade e recorte acima. Conferiu os índices e reexecutou verificadores dos resultados armazenados. |
| Workspace / finishing | `openspec-verify-change`, `verification-before-completion`, `bridge_guard.py` | existing workspace | used | Mesma árvore, base explícita, relatórios fora do digest. Sem nova árvore, commit, sincronização, arquivamento ou publicação. |

## Surprises and follow-up

1. **Testes de idioma.** A sonda de privacidade passou nas 18 combinações por navegador, mas o runner completo parou na primeira célula pela expectativa pré-redesign “Novo lançamento” no botão agora chamado “Nova transação” (`r13-sandbox.log:9–10`). As 456 verificações do fluxo atual por motor não substituem as outras asserções. A Lead deve encaminhar a modernização e a execução conjunta dos 14 runners e `quiet-i18n.qa.mjs` em mandato próprio.
2. **Tamanho dos componentes.** Os três avisos novos em Global Search, Receipt Generator e Recorrências já aparecem em `check-31.log:46,50,54`. Permanecem em `check-wave15.log` e contrariam a exigência anterior mesmo com zero erros. Cabe à Lead delimitar a extração de responsabilidades e exigir nova prova de paridade e do gate. Estes dois itens impedem afirmar conformidade integral com a [spec de internacionalização](../../specs/internacionalizacao-frontend/spec.md).
3. **Para a próxima mudança financeira**, incluir desde o primeiro contraste a relação entre o agregado exibido e o valor de detalhe, com empates decimais, dados legados aceitos e múltiplos filhos. Nas operações assíncronas, exercitar retorno à origem durante a gravação e leituras em ordem inversa. Os testes permanentes de Parcelas e Recorrências já fornecem exemplos reproduzíveis.

Este aceite é local. Aparelho físico, teclado virtual, leitor de tela e WebSocket conectado não foram exercitados. A Lead recebe o candidato, os limites e a galeria para a apresentação do resultado.
