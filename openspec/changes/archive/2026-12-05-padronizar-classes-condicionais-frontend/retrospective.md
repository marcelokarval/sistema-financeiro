# Retrospectiva — issue #11

Esta é uma projeção da retrospectiva histórica. O vínculo com o candidato de `9781538` e os hashes dos originais preservados constam em [verify.md](verify.md#fechamento-documental-e-proveniência).

## Evidence summary

- Workspace existente, mudança padronizar-classes-condicionais-frontend, tarefa 1.1. Base 80023625dbb065b1e5f7413b28eacf9ccd50c451; HEAD 97815387d2cd93c1cdaccd7ed8b9c23ccf3d22d3; digest cf73e90d7f4e38ffde4043459b0e8e8014a8844fbd268b7f2d12c5d5310f1721.
- O RED detectou as seis exceções na fonte; GREEN confirmou sete casos focados. O check local passou com 661 testes unitários e 72 de scripts; o gate confirmou zero ocorrências, 25 avisos e zero erros. A CI obrigatória passou com SQLite isolado e build.
- A revisão independente, conforme passagem da coordenação, confirmou o candidato exato, a transição de seis para zero, sete testes focados e 93 de localização. O primeiro verify histórico foi aprovado para esse candidato.

## Wins, misses and plan deviations

- Preservamos os estados renderizados e o detector; o baseline vigente ficou vazio.
- A primeira rodada deixou divergências em um cenário de localização e na leitura dos 34 avisos históricos. Reconciliamos canônicas, deltas e inventário em commit documental separado, seguido de nova revisão.

## Capability and execution mode

| Capacidade | Modo | Evidência |
|---|---|---|
| Planejamento | OpenSpec/bridge e Superpowers, inline | Task 1.1, deltas e plano canônico |
| TDD | Inline | RED → GREEN no scanner e paridade da marcação |
| Revisão | Independente, encaminhada pela coordenação | Parecer histórico para o HEAD e o digest acima |
| Workspace | Checkout existente | Sem worktree adicional; relatórios locais separados do HEAD |

## Surprises and follow-up

- Verificar semanticamente cenários vizinhos ao retirar exceções: busca por baseline e leitura de inventários históricos evita manter duas regras vigentes.
- Fixar o HEAD antes de gravar evidências: os relatórios são excluídos do digest e não devem entrar em commit sobre o candidato. A prova de paridade local é de classes renderizadas, não de screenshots. A integração no GitHub é posterior ao verify final; sem deploy.
