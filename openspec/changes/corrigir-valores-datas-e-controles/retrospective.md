# Retrospectiva: corrigir-valores-datas-e-controles

## Evidências

- Candidato original `ba80194a2b09499dc4af0b15228ae56c4756fab5b89ac21646a3eda6812bb7b0`; base e HEAD `668a781e2ef4c928a2221e62cc7cba3125fe005f`, branch `fix/resumo-transferencias`. O primeiro `bridge_guard.py verify` retornou status `ok` e exit 0 para esse digest, antes da escrita deste relatório. O guard verifica a estrutura e a correspondência dos registros com o candidato; não emite parecer independente.
- [Verificação](verify.md) e [evidências](evidence.json): autoria registrou RED/GREEN, 698 testes padrão, 72 de scripts e 129/129 por fuso na matriz ampliada. Typecheck, lint com 18 avisos e zero erros, arquitetura e OpenSpec strict passaram. As suítes não foram repetidas no fechamento documental.
- A coordenação encaminhou o resultado da execução independente: comando oficial SQLite, 6/6 execuções, 60/60 testes, 438 expectativas, exit 0; isso não atesta execução do workflow remoto. Na execução de navegador da revisão independente, Firefox r1553 teve 102/102 cenários pareados na matriz PT, mais quatro fluxos focados (candidato PT/ES/EN e baseline PT).
- A revisão independente emitiu o parecer final para todos os critérios escritos 1.1–1.7, confrontados com as quatro specs, o [plano](plan.md) e as provas do digest. A coordenação aceitou o parecer somente nesse escopo. O parecer da terceira rodada e a proveniência das execuções permanecem no relatório. O autor registrou o aceite, não o emitiu.

## Acertos, falhas e desvios

- As fixtures em três fusos expuseram diferenças entre data civil e instante, entre agenda mensal e apresentação, e entre domingo UTC e domingo local. O conserto do relógio da fixture em F1 preservou as asserções e a regra semanal.
- A revisão encontrou uma diferença que a primeira prova de persistência não cobria: PUT de notas podia devolver o saldo intermediário de 0,30 apesar do saldo final de 0,10. A regressão passou a comparar resposta e releitura, verificar as duas contas em troca de vínculo e provar rollback. Nos controles, a reabertura com resposta pendente distinguiu lista oculta de seleção ainda ativa por Enter.
- A execução local do autor parou no preflight do bwrap; não houve contorno. O registro separa esse fato das execuções SQLite e Firefox relatadas pela coordenação. A identidade do candidato ficou estável porque os relatórios estão fora do fingerprint.

## Capacidades e modo de execução

| Capacidade | Nome nativo ou ferramenta | Modo | Estado e evidência |
| --- | --- | --- | --- |
| Planejamento | `brainstorming`, `writing-plans`, OpenSpec com `superpowers-bridge` 2.0.0 | Direto | Usados; decisões e IDs no plano canônico. |
| TDD | `test-driven-development`, `executing-plans` | Direto | Usados; regressões e resultados no plano e JSON. |
| Revisão | Revisor sem autoria no candidato | Independente, somente leitura | Parecer encaminhado pela coordenação e vinculado ao digest. |
| Checkout e fechamento | Checkout existente, `bridge_guard.py` | Direto | Sem worktree novo, sync, archive, commit, publicação ou deploy. |

## Pendências do pedido mais amplo

- **Chrome 0/102** e **fala real por leitor de tela não executada**. O teste no Firefox comprova DOM, teclado e foco nos recortes documentados, não a fala nem a matriz em Chrome. Se essas provas forem retomadas, a coordenação deve encaminhá-las a executor autorizado com o preflight aplicável. Elas permanecem fora do veredito limitado a esta mudança.
