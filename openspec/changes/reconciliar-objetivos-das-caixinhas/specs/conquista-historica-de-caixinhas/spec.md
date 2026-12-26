## ADDED Requirements

### Requirement: Persistir o primeiro marco Meta Conquistada independentemente da situação atual
Rule: BR-SAV-MILESTONE
Decision: approved

“Meta Conquistada” MUST representar um desbloqueio único e permanente por base. Uma criação confirmada já alcançada ou uma edição econômica/aporte confirmado que muda de aberta para alcançada MUST registrar o primeiro marco na mesma transação, sem depender de GET e sem fabricar data. O endpoint e o widget MUST usar o registro mesmo depois de reabertura ou exclusão da última Caixinha alcançada. Não alterar os outros badges.

#### Scenario: Primeiro alcance persiste e conserva a data real
Scenario ID: AC-SAV-MILESTONE
- **WHEN** uma base nova recebe uma Caixinha aberta e um aporte atinge o objetivo no instante conhecido A, seguido de releitura posterior, aumento de objetivo, exclusão e novo alcance no instante B
- **THEN** o item `meta-conquistada` começa bloqueado (`0/1`, progresso 0 e data nula), passa a desbloqueado (`1/1`, progresso 100) e conserva a data A e uma única linha, inclusive após reconexão e mesmo com zero metas alcançadas. Se o primeiro alcance ocorrer pela criação já alcançada ou mudança econômica de aberta para alcançada, comprovar o mesmo efeito sem registrar aporte inexistente. Alterar só metadados ou repetir uma atualização sem transição não gera marco.
- **AND** em base limpa sem marco, `PUT {id, currentAmount: 100}` sobre `80/100`, **sem** `targetAmount`, mantém o mesmo ID e alvo, alcança `100/100` e registra o primeiro marco. O GET real de Conquistas e suas releituras devolvem o marco desbloqueado com a mesma primeira data, em uma única linha. A presença de `targetAmount` no payload não é pré-condição; uma edição só de saldo que fica abaixo do objetivo não concede o marco.

#### Scenario: Upgrade distingue reconhecimento anterior de simples valores coincidentes
Scenario ID: AC-SAV-LEGACY
- **WHEN** antes da ativação o SQLite legado tem `isCompleted: true` em pelo menos uma linha, ou tem apenas flags falsas, ainda que os valores de alguma linha já atinjam o alvo
- **THEN** o primeiro mantém o estado de desbloqueio que a aplicação anterior reconheceria, com `unlockedAt: null` e sem afirmar causa ou data; um alcance nativo posterior mantém a mesma linha única com data nula. O segundo continua sem marco até um fato nativo demonstrável. O provisionamento repetido não substitui um marco nem altera Caixinhas/contas/transações; uma execução abortada não deixa tabela nova ou linha parcial e o upgrade real pode ser reaplicado após resolver a causa.

#### Scenario: Operação sem commit não concede nem divide o marco
Scenario ID: AC-SAV-MILESTONE-ATOMIC
- **WHEN** a primeira mutação elegível não comita por falha na escrita do marco, ou duas Caixinhas distintas atingem seus objetivos com requisições concorrentes
- **THEN** na falha de INSERT do marco: POST elegível não deixa Caixinha criada; PUT econômico conserva a linha anterior integral; aporte conserva saldo, objetivo e demais campos. Cada falha não cria marco nem altera conta ou extrato; removida a falha, o controle correspondente volta a produzir o resultado normal e um único marco. Na concorrência com dois alcances efetivos, há um só marco ligado ao primeiro commit elegível, sem sobrescrever a data. Leituras em pt/es/en mantêm metadados e demais itens; badge legado sem data não exibe data inventada.
