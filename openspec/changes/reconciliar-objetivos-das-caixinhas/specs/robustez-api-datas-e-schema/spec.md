## ADDED Requirements

### Requirement: Determinar a situação de Caixinha pelo objetivo vigente
Rule: BR-SAV-CURRENT
Decision: approved

As APIs MUST projetar `isCompleted` como `currentAmount >= targetAmount` sobre valores efetivos, independentemente da marca antiga ou do cliente. O PUT preserva os valores omitidos. A elegibilidade do aporte MUST ser testada antes do incremento na mesma transação, sem movimentar contas ou extrato.

#### Scenario: Reabrir a mesma Caixinha após alterar objetivo
Scenario ID: AC-SAV-REOPEN
- **WHEN** uma Caixinha com conta de referência recebe R$ 100 e atinge o objetivo de R$ 100, e o `PUT /api/savings` leva só o objetivo para R$ 200
- **THEN** o PUT e o GET devolvem o mesmo ID, saldo R$ 100, alvo R$ 200 e `isCompleted: false`; a conta, vínculo, descrição, outros registros e extrato permanecem como estavam. Só um novo aporte explícito de R$ 40 eleva o saldo a R$ 140, sem movimentação bancária. Aporte final de R$ 61 deixa R$ 201 e conclui; nova tentativa recebe 400 `GOAL_COMPLETED` e não altera a linha. O aceite de aporte é igual sem conta de referência.

#### Scenario: Limite efetivo e dados legados nos dois sentidos
Scenario ID: AC-SAV-BOUNDARY
- **WHEN** o saldo é R$ 150 e o objetivo muda para R$ 120, R$ 150 ou R$ 150,01; ou uma leitura encontra um registro legado com a marca contrária aos valores
- **THEN** só R$ 150,01 deixa aberto. Mesmo com marca legada falsa, estado no objetivo ou acima recusa aporte. Mesmo com marca verdadeira abaixo do objetivo, a primeira leitura já mostra aberto e aceita aporte válido, sem exigir edição. Criar com saldo inicial igual ao objetivo ou reduzir o objetivo aberto para o saldo torna a meta alcançada, sem aporte implícito.

#### Scenario: Booleano explícito é asserção sem poder de gravação
Scenario ID: AC-SAV-ASSERT
- **WHEN** o PUT de um ID válido traz `isCompleted` explícito junto de outros campos
- **THEN** se não for booleano ou divergir da comparação após aplicar o delta aos valores efetivos, retorna 400 `VALIDATION_ERROR` localizado e não persiste campo algum; se coincidir, os demais campos válidos são persistidos sem gravar a marca. Nome/descrição isolados não mudam a situação. `NOT_FOUND` continua 404 para ID ausente com corpo válido; entradas inválidas e vínculo inválido conservam a validação atual.

#### Scenario: Ordem real de edição e aporte
Scenario ID: AC-SAV-ORDER
- **WHEN** um aporte de R$ 1 para a meta em R$ 100/R$ 100 compete com edição para R$ 200
- **THEN** edição primeiro: aporte aceito, mesmo ID em R$ 101/R$ 200 e aberto. Guarda do aporte primeiro: 400 `GOAL_COMPLETED`, zero linhas alteradas, e edição aceita deixando R$ 100/R$ 200, aberto. No controle de R$ 80/R$ 100, aporte de R$ 10 e alvo R$ 200, ambos têm sucesso e o estado final é R$ 90/R$ 200 nas duas ordens.
- **AND** partindo de R$ 80/R$ 100, para `PUT {targetAmount: 90, isCompleted: false}` e aporte de R$ 15, se PUT for primeiro, ele aceita e o aporte conclui em R$ 95/R$ 90. Se aporte for primeiro, deixa R$ 95/R$ 100 ainda aberto, mas o PUT recebe 400 `VALIDATION_ERROR` e nada altera: aplicar seu delta ao saldo **vigente** resultaria em meta alcançada, ao contrário da asserção do cliente. Nem uma leitura antiga nem a interface substituem a decisão serializável da API.
