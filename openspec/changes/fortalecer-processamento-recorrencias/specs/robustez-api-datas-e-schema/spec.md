## MODIFIED Requirements

### Requirement: Datas civis consistentes em dashboard, timeline, exportação e transações
Rule: BR-REC-DAY-LOCAL-EXCEPTION
Decision: approved
Dashboard, Timeline, Export e Transactions MUST manter dia civil local do servidor para linhas sem origem recorrente; N03 usa dia financeiro vigente para filtrar e agrupar linhas vinculadas. Manter erro 400 de data inválida, recusa integral D9 e `TRANSFER` fora das despesas da Timeline. Compras conservam sua convenção.

#### Scenario: Consulta no fuso America/Bahia no último dia do filtro
Scenario ID: AC-REC-LOCAL-LAST-DAY
- **WHEN** uma transação comum ocorre às `22:30` BRT (`01:30Z` do dia seguinte) em `2026-11-25` e `GET /api/dashboard?from=2026-11-01&to=2026-11-25` ou `GET /api/timeline?days=7` é consultado
- **THEN** o filtro inclui o dia `2026-11-25` completo e a Timeline agrupa a transação na chave civil `2026-11-25`.

#### Scenario: Filtro de data inválido em dashboard, export ou transactions
Scenario ID: AC-REC-LOCAL-INVALID-FILTER
- **WHEN** `from`/`to` ou `startDate`/`endDate` recebe string inválida como `2026-02-30` ou `abc`
- **THEN** a rota responde HTTP 400 com erro claro, mesmo se houver lançamento recorrente de origem registrada. A ordem de dois limites sintaticamente válidos é outro caso.

#### Scenario: Mesmo instante não torna igual o dia de dois lançamentos
Scenario ID: AC-REC-DAY-LOCAL-EXCEPTION
- **WHEN** em `America/Manaus` a transação recorrente registrada em dia financeiro `2026-02-04` e uma comum/legada têm `2026-02-04T03:00:00Z`
- **THEN** o recorte civil de 04 inclui a vinculada, mas não a comum; no recorte de 03 o resultado inverte. O agrupamento da Timeline e os rótulos do Extrato e CSV refletem esse contraste sem mudar a ordem técnica já contratada, e só a ligação viva válida habilita a exceção.

### Requirement: Normalização mensal de recorrências e janela fechada de 3 meses
Rule: BR-REC-FORECAST-INPUTS
Decision: approved
Forecast e Insights MUST normalizar programações ativas em equivalente mensal. Insights e Balance Projection MUST usar os três meses fechados anteriores por origem: Bahia para efetivados recorrentes registrados, calendário anterior para demais fontes. Fórmulas e critérios de denominador ficam; mudar entradas pode mudar resultados derivados.

#### Scenario: Recorrências semanais e anuais normalizadas para base mensal
Scenario ID: AC-REC-PROGRAM-NORMALIZATION
- **WHEN** existem programações ativas `WEEKLY` de `100` e `YEARLY` de `1200`
- **THEN** o equivalente é `100 * (52 / 12) + 1200 / 12` em Forecast e Insights, independentemente da contagem de atrasos e de lançamentos efetivados. As cinco frequências aceitas e seus fatores permanecem (`WEEKLY`, `BIWEEKLY`, `MONTHLY`, `QUARTERLY`, `YEARLY`).

#### Scenario: Janela fechada de 3 meses em insights e balance-projection
Scenario ID: AC-REC-CLOSED-THREE
- **WHEN** no meio de novembro há dados comuns nos três meses fechados anteriores e outros no mês corrente
- **THEN** a média comum continua usando só agosto, setembro e outubro e divide por 3; na virada entre fusos, um efetivado vinculado usa a sua janela em Bahia, não o instante do host nem o dia histórico da ocorrência.

#### Scenario: Seleção e subjanela de efetivados mudam resultados sem mudar a fórmula
Scenario ID: AC-REC-FORECAST-ISOLATION
- **WHEN** dados sintéticos isolam (a) só mudança de atraso de programação e (b) só um dia financeiro vigente que muda a seleção ou o bucket de um efetivado, e depois combinam ambos
- **THEN** (a) não muda normalização nem os efetivados do recorte; (b) muda apenas os insumos efetivados e os resultados derivados pertinentes, sem alterar fórmula, programação ou regra de denominador; o combinado preserva ambos os efeitos e as fontes sentinela, inclusive a partição de Insights na fronteira do dia do ponto médio.

## ADDED Requirements

### Requirement: Distribuir o dia efetivo de recorrências nas consultas de agenda
Rule: BR-REC-READERS
Decision: approved
Consultas MUST usar o dia civil recorrente para programação e projeções. Leituras financeiras MUST filtrar, agrupar e exibir pelo dia financeiro vigente com origem recorrente registrada. Calendário MUST NOT projetar ocorrência consumida. Vencimentos MUST mostrar só a próxima despesa ativa por série na janela aplicável. `forecast` e `insights` MUST preservar as normalizações de programações.

#### Scenario: Projeção e lançamento concordam no dia e não contam a mesma ocorrência duas vezes
Scenario ID: AC-REC-READERS
- **WHEN** 28/02/2026 vence uma mensal ancorada em 31, em uma janela que também contém uma receita ativa e uma fatura de cartão válida
- **THEN** Calendário projeta 28/02 e, após lançamento, a mesma data tem somente o lançamento; projeção seguinte volta a 31/03. Próximos Vencimentos preserva o cartão, a identidade da próxima despesa e o limite inclusivo de 30 dias sem incluir receita ou alterar calendário/normalização. Leituras e releituras não gravam nem movem saldo.

#### Scenario: Janela de agenda e vencimentos segue Bahia sem converter outras fontes
Scenario ID: AC-REC-READER-WINDOW
- **WHEN** o instante é `2026-01-31T01:00:00Z` e o host ou navegador já está no dia 31
- **THEN** a janela recorrente na agenda começa em 30/01 e inclui seu último dia civil; em Vencimentos 30/01 é hoje, +30 entra e +31 não entra. Grupos recorrentes de mês/semana usam esse corte, e rótulos retêm a chave civil em outro fuso. Compras, transações comuns, cartões, parcelas e consórcios preservam datas, seleção e totais da própria fonte.

#### Scenario: Data editada move o lançamento sem reabrir a ocorrência de origem
Scenario ID: AC-REC-EDITED-POSTING-DAY
- **WHEN** o Extrato muda somente a data de um lançamento da ocorrência de 04 para 06, e uma janela começa em 05 (ou, no contraste, inclui 04 e termina em 05)
- **THEN** a primeira janela mostra só o lançamento em 06; a inversa não exibe lançamento nem projeção de 04. Extrato, Calendário e CSV usam 06. PUT só de descrição omite data e conserva 06; data inválida não altera nada. O saldo não muda na edição; após exclusão, o estorno normal ocorre e 04 continua consumida, sem reprojeção ou alteração do recibo.

#### Scenario: Edição atômica separa dia vigente, instante e dia histórico
Scenario ID: AC-REC-EDITOR-FINANCIAL-DAY
- **WHEN** o PUT do Extrato move um lançamento vinculado de 04 para 06, seguido de edição que omite a data e tentativas com data inválida ou instante explícito
- **THEN** lançamento e vínculo vivo mantêm o mesmo ID, o dia vigente passa a 06 e o instante ao início válido daquele dia em Bahia no mesmo commit; histórico 04, recibo e saldo não mudam. Omitir ou recusar data preserva 06; o contrato de formato de uma linha comum não muda. Falhar entre as duas escritas reverte o par inteiro.

#### Scenario: Projeção continua no mesmo dia após efetivação em outro fuso
Scenario ID: AC-REC-MANAUS-CONTINUITY
- **WHEN** a janela começa em 04/02/2026, a ocorrência de 04 é efetivada sem edição em servidor `America/Manaus`, e a tela está em outro fuso
- **THEN** o Calendário troca a projeção em 04 por um único lançamento em 04. Extrato, Busca, atividade, CSV e recibo de lançamento mostram 04. A data do instante no host (03) não filtra nem desloca a linha recorrente. Um lançamento comum ou legado com o mesmo instante mantém sua convenção anterior, sem nova origem inferida.

#### Scenario: Dia financeiro participa do recorte antes dos limites e totais
Scenario ID: AC-REC-FINANCIAL-RANGE
- **WHEN** uma consulta com limite de linhas ou agregado cruza meia-noite ou mês, com lançamentos recorrentes registrados e transações comuns/legadas nas duas bordas
- **THEN** o vínculo usa o dia financeiro vigente no filtro do banco antes do limite ou soma e nos agrupamentos posteriores. A linha não desaparece nem ocupa vaga fora da janela; os totais e rótulos concordam com o Extrato/CSV para transações no mesmo recorte. Compras, transferências e linhas sem vínculo preservam seus filtros, ordens e fórmulas vigentes.

#### Scenario: Chave financeira inválida impede resposta parcial no escopo afetado
Scenario ID: AC-REC-FINANCIAL-DAY-CORRUPT
- **WHEN** uma consulta válida considera despesa vinculada de 20 com dia financeiro inválido e despesa comum de 10, e o vínculo pertence ao escopo de filtros independentes do dia
- **THEN** antes de filtro temporal, limite ou total, falha inteira com `500 INTERNAL_ERROR` localizado, sem linhas, total parcial, CSV ou fallback, mesmo com `date` técnico fora da faixa. Uma consulta cujo escopo exclui o vínculo devolve os 10; substituí-lo por vínculo válido na faixa devolve 30, e vínculo válido fora da faixa não entra. Intervalo D9 inválido continua `400` antes de consultar.

Se outra conexão tenta invalidar a chave de 20 **depois** de a leitura constatar que ela é válida e **antes** do recorte, o leitor com esse snapshot ainda devolve as duas linhas (30), quer o commit concorrente seja permitido nessa janela, quer fique impedido até a liberação. Consulta em snapshot iniciado com a corrupção já efetiva falha integralmente com o mesmo 500; a corrida não autoriza sucesso parcial de 10.

#### Scenario: Calendário não responde agenda parcial com efetivado de dia financeiro inválido
Scenario ID: AC-REC-CALENDAR-DAY-CORRUPT
- **WHEN** uma consulta ao Calendário combina projeções elegíveis e um efetivado com vínculo vivo mas dia financeiro inválido no escopo de receitas/despesas
- **THEN** no mesmo snapshot falha inteira com `500 INTERNAL_ERROR` localizado, sem agenda ou totais parciais. Controle com chave válida produz agenda sem duplicação; linha que não pertence ao tipo consultado não muda a resposta.

#### Scenario: Despesa recorrente referenciada a cartão não reconstrói dívida do cartão
Scenario ID: AC-REC-CARD-HISTORY
- **WHEN** Quick Stats reconstrói o passado de um cartão de crédito com fatura informada de 90 e despesa recorrente de 20 com origem registrada que só referencia esse cartão
- **THEN** 20 ainda compõe o fluxo de despesas pertinente, mas não é subtraído para reconstruir dívida histórica do cartão; fatura informada fica 90. Uma despesa comum de mesmo instante/valor/cartão e uma compra de controle preservam sua contribuição histórica anterior.

#### Scenario: Séries de períodos com origens diferentes unem chaves sem repetir contribuições
Scenario ID: AC-REC-MIXED-SERIES
- **WHEN** uma janela gerada em Bahia e a janela local correspondente têm meses diferentes, com uma contribuição exclusiva de cada borda e duas origens em uma chave comum
- **THEN** o eixo apresenta cada chave aplicável uma vez, em ordem, mantém ambas as bordas e soma apenas as contribuições elegíveis de cada origem; a chave comum não duplica dados. O rótulo representa o período efetivo; uma faixa explícita coerente conserva seus limites. O número de chaves reunidas não muda sozinho o denominador, posição atual ou métricas técnicas.

### Requirement: Validar ordem mista dos limites HTTP por origem
Rule: BR-REC-MIXED-HTTP
Decision: approved
Quando qualquer interpretação aplicável dos limites inverte o intervalo, Dashboard, Transactions e Export de transações MUST rejeitar a consulta inteira com HTTP 400 localizado, mesmo sem linhas de uma ou ambas as origens. Não produzir JSON/CSV parcial, consultar antes de validar ou alterar o contrato das outras origens de Export.

#### Scenario: Intervalos mistos que invertem somente um dos braços
Scenario ID: AC-REC-MIXED-HTTP
- **WHEN** em Manaus se consultam `from=2026-02-04&to=2026-02-04T03:00:00Z` e `from=2026-02-04T03:00:00Z&to=2026-02-03`; no Export usar `type=transactions&format=csv` e nomes `startDate/endDate` para atingir a validação de data
- **THEN** os casos isolam, respectivamente, inversão só no legado e só em Bahia; ambos retornam HTTP 400, código de faixa vigente da rota, localização e nenhum resultado parcial, tanto com base vazia quanto com linhas das duas origens. Par misto ordenado nos dois braços e limite único válidos seguem as regras aplicáveis; sintaxe inválida usa erro de formato. Nenhum caso escreve.

#### Scenario: Limite explícito no Dashboard também é validado contra a borda implícita
Scenario ID: AC-REC-MIXED-HTTP-DEFAULT
- **WHEN** às `2026-02-01T03:30:00Z` em Manaus se pede Dashboard com `from=2026-02-01` sem `to`, de modo que o mês local ainda termina em janeiro e o mês em Bahia já termina em fevereiro
- **THEN** o Dashboard retorna HTTP 400 localizado por inversão local. `from=2026-01-31` segue aceito; Transactions e Export não inventam uma borda quando só um limite é informado.

### Requirement: Comparar gasto ao orçamento do mesmo mês escolhido
Rule: BR-REC-BUDGET-PERIOD
Decision: approved
Monthly Budgets MUST usar a chave mês/ano do orçamento selecionado para todas as origens de gasto. Preservar o default local existente para campos omitidos, usando dia financeiro só para selecionar a recorrência registrada dentro da mesma chave.

#### Scenario: Orçamento explícito e default não misturam meses
Scenario ID: AC-REC-BUDGET-PERIOD
- **WHEN** UTC já está em fevereiro e Bahia ainda em janeiro, e a categoria tem orçamentos de 100 em janeiro e 200 em fevereiro, com despesa elegível de 50 em janeiro e 30 em fevereiro
- **THEN** `month=1&year=2027` entrega 50 gastos, 50 restantes e 50%; `month=2&year=2027` e default local de fevereiro entregam 30 gastos, 170 restantes e 15%. Fevereiro não recebe gasto de janeiro. Quando ambos os relógios já estão em fevereiro o default coincide com a consulta explícita; a UI continua rotulando a chave do par que consultou.

### Requirement: Identificar o período da média diária em Reports
Rule: BR-REC-REPORT-AVERAGE
Decision: approved
Reports MUST preservar a união D8 dos totais. Quando mês ou dia das referências diverge, MUST separar a média diária por período e origem, com divisor e rótulo próprios; quando coincidem, MUST manter média consolidada pela mesma fórmula.

#### Scenario: Janeiro e fevereiro produzem médias diárias próprias
Scenario ID: AC-REC-REPORT-AVERAGE
- **WHEN** Bahia ainda está em janeiro com despesa 310 em 31 dias e local já está em fevereiro com despesa 20 em um dia, ou quando é o mesmo mês com dias 10 e 11 distintos
- **THEN** destacar 10 em janeiro/Bahia e 20 em fevereiro/local, sem somar ou apagar um braço. Mesmo mês, dias 10/11 e despesas 100/110: o total no bucket é 210 e as médias de origem são 10 e 10, não 210/11. Mesma data civil no dia 10: consolidar 210/10 em 21. Dias fechados usam extensão do mês. Na entrada Reports pelo Quiet, sob máscara oferecer só a ação de privacidade localizada, sem montar o relatório ou gráficos, buscar seus dados ou expor médias/rótulos de origem e período no DOM ou na árvore acessível. Cancelar mantém a proteção; após confirmar “Mostrar valores”, apresentar origem, período e médias pertinentes, com o controle coincidente consolidado.

### Requirement: Identificar período e progresso no Desafio de Economia
Rule: BR-REC-SAVINGS-PERIOD
Decision: approved
O Desafio de Economia MUST usar mês local do servidor para a única meta ativa, e mostrar outro mês em resumo separado. No mesmo mês, MUST consolidar com divisor local, preservando recortes por origem, fórmulas, arredondamento, limites e estado de participação.

#### Scenario: Meses e dias diferentes não viram um progresso único enganoso
Scenario ID: AC-REC-SAVINGS-PERIOD
- **WHEN** Bahia está em 31/01 e local em 01/02, ou ambos no mesmo mês em dias distintos
- **THEN** com 180 de economia em fevereiro local e 290 em janeiro Bahia, a meta ativa de 500 indica 36% em fevereiro; janeiro continua visível sem progresso de meta próprio ou incorporado. No mesmo mês com dias 10/11 e despesas 100/110, consolidar 210/11 usando o dia local, meta diária 15,27 e hoje 4+6 pelos dois dias de origem explicitados. Com relógios coincidentes, preservar as métricas, fórmulas e alvos atuais.

### Requirement: Atualizar o SQLite aditivamente sem atribuir histórico de recorrências
Rule: BR-REC-UPGRADE
Decision: approved
O armazenamento MUST instalar identidades duráveis e metadados sem escrever em lançamentos, valores ou saldos históricos nem deduzir vínculos ausentes. A programação existente começa do cursor conhecido no upgrade; não recria o que antecede esse limite por busca de texto/valor ou reprocessamento implícito. O schema MUST aceitar instalação vazia e atualização da versão anterior em isolamento. O launcher de release não aplica upgrade automaticamente.

#### Scenario: Upgrade de banco sintético com dados legados indistinguíveis por texto
Scenario ID: AC-REC-UPGRADE
- **WHEN** o schema anterior contém recorrências com FKs atuais, `null` e pausa sem início conhecido, além de lançamentos manuais e recorrentes de descrições e valores iguais
- **THEN** atualizar e reabrir preserva valores, registros, saldos e FKs atuais; nenhuma identidade de ocorrência ou recibo é inventada para lançamentos antigos. Dia anterior ao cursor conhecido não se torna elegível por reagendamento. A instalação vazia aceita novas séries e prova o índice composto e a unicidade de comando; o upgrade não ocorre no launcher.

#### Scenario: Vínculo vivo é único sem reclassificar lançamento legado
Scenario ID: AC-REC-DAY-STORAGE
- **WHEN** o schema é instalado ou atualizado, e o lançamento vivo de uma ocorrência nova é depois removido
- **THEN** o dia financeiro explícito é armazenável e consultável pelo vínculo único; a exclusão deixa a ocorrência histórica, o dia registrado e o recibo, removendo só a ligação viva. Transações anteriores não ganham vínculo ou data financeira inferidos, mesmo se texto e instante coincidirem.
