# integridade-fluxos-financeiros Specification

## Purpose

Especificar as garantias de identidade, consistência transacional e preservação de data civil nos fluxos de Consórcios, Parcelas e Compras sem alterar fórmulas financeiras ou contratos de coleção existentes.

## Requirements

### Requirement: Identidade vigente em Consórcios
O detalhe e as ações sobre parcelas MUST permanecer vinculados ao consórcio selecionado e à parcela correspondente.

#### Scenario: Resposta tardia de outra seleção
- **WHEN** a pessoa troca de A para B e a resposta de A chega por último
- **THEN** nenhuma parcela de A é exibida ou fica acionável no detalhe de B

#### Scenario: Confirmação com seleção obsoleta
- **WHEN** a seleção muda ou fecha antes de confirmar o pagamento
- **THEN** nenhuma gravação da parcela anterior é emitida por aquela confirmação

### Requirement: Consulta de detalhe em Parcelas
O `GET /api/installments` com `id` MUST entregar o plano correspondente com suas parcelas em ordem numérica. Essa consulta de detalhe não substitui a consulta de coleção sem `id`.

#### Scenario: Plano existente ou ausente
- **WHEN** o detalhe é consultado com um ID que existe ou não existe
- **THEN** o GET retorna respectivamente o plano identificado ou 404; a interface não habilita ações a partir de dados ausentes ou divergentes

### Requirement: Consistência entre compra e itens
Edição e exclusão de compra com itens MUST ser atômicas e preservar os demais registros.

#### Scenario: Uma etapa da mutação falha
- **WHEN** o armazenamento não consegue concluir a alteração da compra ou de seus itens
- **THEN** a operação inteira falha e os registros envolvidos conservam o estado anterior

### Requirement: Data civil da compra
A data informada no campo de compra MUST aparecer como o mesmo dia no formulário e nas visualizações que consomem esse valor, independentemente do fuso usado pelo navegador.

#### Scenario: Data à meia-noite UTC
- **WHEN** a data civil 19/11/2026 é salva e consultada em UTC e America/Bahia
- **THEN** a interface apresenta 19/11/2026 em ambos, sem migrar os registros existentes

### Requirement: Atomicidade transacional e isolamento de transferências entre contas
O endpoint `POST /api/transfer` MUST executar a verificação de contas e saldo, o débito condicional da conta de origem, o crédito da conta de destino e a criação das duas transações dentro de uma única transação atômica `db.$transaction`, gravando ambas as transações com `type: "TRANSFER"`. Os agregadores de fluxo financeiro que distinguem receitas de despesas MUST excluir `TRANSFER` do cômputo de receitas e despesas.

#### Scenario: Transferência válida com saldo suficiente
- **WHEN** `POST /api/transfer` recebe contas distintas existentes e saldo suficiente na origem
- **THEN** debita a conta de origem, credita a conta de destino e grava as duas transações com `type: "TRANSFER"` atomicamente, retornando HTTP 201

#### Scenario: Transferência concorrente ou com saldo insuficiente (TOCTOU)
- **WHEN** o saldo na origem é insuficiente ou duas requisições concorrentes disputam o mesmo saldo disponível
- **THEN** no máximo uma transferência é efetivada e a requisição sem saldo retorna HTTP 400 sem alterar saldos nem criar transações parciais

#### Scenario: Agregadores não somam TRANSFER como despesa ou receita
- **WHEN** existem transações `type: "TRANSFER"` persistidas e são consultados `/api/financial-calendar`, `/api/timeline`, `/api/quick-stats`, `/api/networth` e `/api/advisor`
- **THEN** os totais de receitas e despesas ignoram `TRANSFER`
- **AND** o resumo de transações recentes no contexto gerado por `/api/advisor` identifica `TRANSFER` pelo rótulo de transferência localizado (`[Transferência]` em pt), sem rotular como despesa (`[Despesa]` em pt)

#### Scenario: Transferência na atividade recente do Resumo
- **WHEN** a atividade recente do Resumo exibe qualquer uma das duas pontas de uma transferência entre contas (`type: "TRANSFER"`)
- **THEN** cada ponta exibida usa `ArrowLeftRight` como na busca, rótulo visível no idioma ativo (`Transferência`, `Transferencia` ou `Transfer`), tom neutro nos temas claro e escuro e magnitude em BRL no formato local, sem sinal de receita ou despesa; preserva descrição, data, categoria quando houver e a regra de ocultação de valores
- **AND** receitas e despesas mantêm seus ícones, tons e sinais

### Requirement: Atomicidade e validação estrita na criação de transações
O endpoint `POST /api/transactions` MUST validar `type` (`INCOME`, `EXPENSE` ou `TRANSFER`), `amount` finito positivo, `description` não vazia e `date` válida, executando a criação da transação e a atualização do saldo da conta atomicamente dentro de `db.$transaction`.

#### Scenario: Criação de transação com entrada inválida
- **WHEN** `POST /api/transactions` recebe `type` fora do enum permitido, `amount` menor ou igual a zero, `NaN`, `Infinity` ou `date` inválida
- **THEN** retorna HTTP 400 sem persistir transação nem alterar saldo de conta

#### Scenario: Falha parcial ao atualizar saldo na criação
- **WHEN** `POST /api/transactions` falha na atualização da conta vinculada
- **THEN** a transação inteira sofre rollback e nenhum registro de `Transaction` permanece órfão

### Requirement: Pagamento atômico de parcelas de consórcio e parcelamentos
Os endpoints `POST /api/consortiums/installments` e `POST /api/installments/pay` MUST executar leitura, guarda condicional `status: { not: "PAID" }` via `updateMany` e atualização dos contadores do plano/consórcio com `{ increment }` atômico dentro de `db.$transaction`.

#### Scenario: Pagamento concorrente da mesma parcela
- **WHEN** duas requisições simultâneas tentam pagar o mesmo `installmentId` em `/api/consortiums/installments` ou `/api/installments/pay`
- **THEN** exatamente uma marca a parcela como `PAID` e incrementa o contador em 1, enquanto a segunda retorna HTTP 400 sem duplicar incremento ou valor financiado

#### Scenario: Conclusão automática ao pagar a última parcela
- **WHEN** o pagamento atômico faz o total pago atingir `installmentCount`
- **THEN** o consórcio ou plano de parcelamento é atualizado para `status: "COMPLETED"` na mesma transação

### Requirement: Processamento idempotente de transações recorrentes devidas
O endpoint `POST /api/recurring/process` MUST processar as recorrências vencidas dentro de `db.$transaction` utilizando reivindicação condicional por `id`, `isActive: true` e `nextDate` esperada antes de criar a transação e atualizar o saldo da conta.

#### Scenario: Execução concorrente ou falha parcial no processamento recorrente
- **WHEN** duas chamadas simultâneas invocam `POST /api/recurring/process` para a mesma recorrência devida ou ocorre erro ao atualizar saldo
- **THEN** a recorrência é processada no máximo uma vez com avanço único de `nextDate`, ou sofre rollback completo em caso de erro

### Requirement: Validação estrita na criação de transações de investimento
O endpoint `POST /api/investments/transactions` MUST validar `amount` com `Number.isFinite(Number(amount))` maior que zero e `date` válida (alinhado ao `PUT`), aplicando os deltas numéricos atomicamente ao investimento.

#### Scenario: Rejeição de valor ou data inválidos no POST de investimento
- **WHEN** `POST /api/investments/transactions` recebe `amount` menor ou igual a zero, `NaN`, `Infinity` ou `date` inválida
- **THEN** retorna HTTP 400 sem alterar `currentBalance` ou `investedAmount` do investimento

### Requirement: Reconstrução retroativa de balanceSparkline em quick-stats
O endpoint `GET /api/quick-stats` MUST reconstruir `balanceSparkline` retroativamente a partir do `netWorth` atual para que o último ponto (`balanceSparkline[5]`) seja igual ao `netWorth` arredondado, excluindo `TRANSFER` de receitas e despesas.

#### Scenario: Reconstrução retroativa da série de patrimônio em quick-stats
- **WHEN** há receitas, despesas, compras e transferências nos últimos 6 meses em `GET /api/quick-stats`
- **THEN** `balanceSparkline[5]` equivale ao `netWorth` atual e cada ponto anterior reflete a subtração do saldo líquido mensal posterior, sem incluir `TRANSFER`

### Requirement: Apuração de dívidas e passivos históricos em networth
O endpoint `GET /api/networth` MUST incluir dívidas ativas de `Consortium`, somar parcelas `PENDING` e `OVERDUE` nos parcelamentos, filtrar `TRANSFER` dos fluxos mensais e preservar passivos históricos positivos com `assets - liabilities === netWorth` mesmo sob `netWorth` negativo.

#### Scenario: Apuração de dívidas e passivos históricos negativos em networth
- **WHEN** existem consórcios ativos, parcelas `PENDING`/`OVERDUE`, transações `TRANSFER` e meses históricos com `netWorth` negativo ou menor ou igual a `-currentLiabilities`
- **THEN** `GET /api/networth` inclui `consortiumDebt` e a soma real das parcelas em `liabilities`, ignora `TRANSFER` nos fluxos mensais e retorna `liabilities > 0` com `assets - liabilities === netWorth` sem zerar passivos históricos

### Requirement: Opção explícita de desseleção nos selects opcionais de investimentos e parcelas
Os seletores opcionais de `InvestmentEditor` (`accountId`, `categoryId`) e `InstallmentPlanEditor` (`cardId`, `categoryId`) MUST oferecer item `"Nenhum(a)"` traduzido que limpa o campo e persiste `null` ao remover um vínculo existente.

#### Scenario: Usuário limpa vínculo opcional selecionado anteriormente
- **WHEN** o usuário abre `InvestmentEditor` ou `InstallmentPlanEditor` e seleciona `"Nenhum(a)"` (`none`) em conta, cartão ou categoria
- **THEN** o estado do formulário volta a vazio (`''`), novos registros são enviados sem vínculo (`null`/`undefined`) e edição de investimento com vínculo prévio envia `null` para limpar a relação no banco

### Requirement: Reconexão WebSocket finita com backoff exponencial e fallback silencioso
O hook `useRealtime` em `src/hooks/use-realtime.ts` MUST limitar reconexões automáticas a número finito de tentativas com backoff exponencial e tratar `connect_error` e `reconnect_failed` silenciosamente preservando `reconnect()` manual e `SERVER_SNAPSHOT`.

#### Scenario: Serviço WebSocket indisponível em execução standalone
- **WHEN** `useRealtime` tenta conectar com o serviço `:3004` indisponível
- **THEN** o socket realiza no máximo `3` tentativas com atraso exponencial (`2000ms` a `30000ms`), desconecta ao atingir `reconnect_failed` sem lançar erros ou spam no console, e permite nova tentativa via `reconnect()`

### Requirement: Apurar parcelas reais e atrasos civis
Carteira e detalhe MUST somar parcelas pagas e abertas separadamente, sem alterar o principal. Só parcelas abertas com vencimento anterior ao dia civil local de hoje contam como atraso no filtro e na contagem. A coleção MUST manter a ordem e retornar as métricas por plano sem carregar todos os filhos. O detalhe MUST devolver as mesmas métricas e sinalizar o atraso por parcela.

#### Scenario: Vencimento civil de hoje armazenado à meia-noite UTC
- **WHEN** a data civil do vencimento de uma parcela aberta é hoje, mesmo que a meia-noite UTC anteceda o início local do dia
- **THEN** nem a coleção nem o detalhe contam a parcela como atrasada

#### Scenario: Apurar parcelas reais e atrasos civis no caso representativo
- **WHEN** Um plano tem principal 1000 e nove parcelas de 120 pagas, outra de 120 aberta
- **THEN** o pago é 1080 e o aberto é 120; após a décima baixa o aberto é zero. Parcela paga, de hoje ou futura não conta como atraso mesmo com estado histórico divergente. Na carteira e no detalhe, o rótulo de atraso de planos ativos ou historicamente atrasados MUST coincidir com a existência de parcelas atrasadas; os outros estados continuam preservados.

### Requirement: Limitar o vencimento mensal sem perder o dia-base
Ao gerar novas parcelas, o sistema MUST limitar o dia de vencimento ao último do mês-alvo a partir do dia-base original, sem editar parcelas históricas. A entrada MUST ser aparada; data civil e ISO à meia-noite UTC usam calendário UTC, como na apresentação. Outros instantes usam o calendário/horário local na geração.

#### Scenario: Limitar o vencimento mensal sem perder o dia-base no caso representativo
- **WHEN** Um plano de três parcelas começa em 31/01/2026
- **THEN** a agenda é 31/01, 28/02 e 31/03

### Requirement: Validar tipo efetivo da categoria no extrato
O extrato MUST limpar a categoria incompatível ao alterar o tipo. POST e PUT de transações MUST validar nova associação ou mudança de tipo dentro da transação antes de alterar saldos; omissão em edição sem mudança de tipo preserva a associação, inclusive legada incompatível; a interface MUST omitir a categoria quando não for editada, sem exibir a incompatível como opção válida. Limpar explicitamente com `null` ou escolher categoria compatível é válido.

#### Scenario: Validar tipo efetivo da categoria no extrato no caso representativo
- **WHEN** Uma despesa categorizada muda para receita
- **THEN** a seleção incompatível some no formulário e a API rejeita associação incompatível, incluindo categoria herdada quando o tipo muda no PUT, sem alterar registro ou saldo

#### Scenario: Atualizar lançamento sem devolver saldo intermediário
- **WHEN** o PUT altera somente notas ou categoria, ou repete tipo, conta e valor efetivos
- **THEN** preserva o saldo sem atualização na conta. Quando tipo, conta ou valor muda, a reconciliação MUST ocorrer na mesma transação que atualiza o lançamento; a conta incluída na resposta MUST refletir o saldo final. Se a gravação falhar, nenhuma conta ou lançamento é alterado.
