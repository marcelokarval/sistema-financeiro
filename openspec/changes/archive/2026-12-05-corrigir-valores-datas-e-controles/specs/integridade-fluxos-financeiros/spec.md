## ADDED Requirements

### Requirement: Apurar parcelas reais e atrasos civis
A carteira e o detalhe MUST somar valores das parcelas pagas e abertas separadamente, conservar o principal, e contar ou filtrar atrasos somente de parcelas abertas com vencimento antes do início do dia civil local. A coleção MUST NOT carregar todos os filhos.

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
