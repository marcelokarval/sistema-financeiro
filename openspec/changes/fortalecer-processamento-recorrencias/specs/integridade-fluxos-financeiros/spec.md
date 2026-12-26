## MODIFIED Requirements

### Requirement: Processamento idempotente de transações recorrentes devidas
Rule: BR-REC-COMMAND
Decision: approved
A confirmação manual MUST revalidar uma intenção imutável e processar no máximo a primeira vencida por programação em `db.$transaction`, com reivindicação por `id`, `isActive: true`, `nextDate` e versão esperadas. Lançamento, delta, avanço, ocorrência única por programação/dia civil e recibo MUST ser atômicos. Prévia e conferência MUST ser somente leitura; abertura, cadastro ou agendamento autônomo MUST NOT lançar.

#### Scenario: Execução concorrente ou falha parcial no processamento recorrente
Scenario ID: AC-REC-RACE
- **WHEN** duas conexões confirmam a mesma prévia, com chaves iguais ou distintas, e a série tem duas vencidas
- **THEN** somente a primeira pré-selecionada é registrada e debitada/creditada uma vez. Reenvio da chave vencedora devolve seu recibo. A confirmação concorrente com chave distinta não consome a segunda data; uma nova confirmação após prévia atual pode lançar a segunda e não repete a primeira. Uma falha de gravação reverte conforme AC-REC-ROLLBACK.

#### Scenario: Resposta perdida não muda a intenção processada
Scenario ID: AC-REC-REPLAY
- **WHEN** o commit ocorreu, o navegador perdeu a resposta e o próximo atraso já é elegível
- **THEN** GET pela chave ou retransmissão de mesma chave e seleção devolve os fatos originais (contagem de novos lançamentos, resultado por alvo e demais atrasos da seleção no momento do recibo), mesmo após mudança de dia, edição ou remoção posterior. Reutilização da chave com payload de intenção diferente é conflito. Ausência transitória de recibo não prova que a escrita falhou.

#### Scenario: Prévia não autoriza outra data ou outro conteúdo
Scenario ID: AC-REC-STALE
- **WHEN** um item de uma confirmação nova ficou obsoleto por edição, pausa, exclusão ou avanço concorrente, ou a data de corte já não é hoje em Bahia
- **THEN** item obsoleto não é substituído por outra ocorrência e não altera saldo; demais itens válidos podem seguir para corte vigente. Para corte vencido ou futuro, a primeira confirmação sem desfecho é rejeitada sem escrita. Corpo ausente, duplicação de série na seleção ou estrutura inválida é rejeitado sem efeito.

#### Scenario: Confirmação hoje não efetiva o primeiro dia futuro mesmo com revisão e cursor corretos
Scenario ID: AC-REC-COMMAND-FUTURE
- **WHEN** um POST tem corte Bahia de hoje e id, revisão, cursor persistido e `expectedDay` corretos para a primeira data de amanhã, sem tombstone nem desfecho prévio
- **THEN** sob a guarda, retorna `200` com `STALE/STALE_SELECTION`, `processed=0` e recibo estável, sem efeito econômico, ocorrência ou avanço. Amanhã, nova prévia e novo comando podem efetivar exatamente uma vez; reenvio do comando antigo só recupera o recibo original.

#### Scenario: Retentativa manual decide com a mesma intenção do pedido original
Scenario ID: AC-REC-RETRY
- **WHEN** após transporte inconclusivo a conferência ainda não vê desfecho e a pessoa reenvia explicitamente o mesmo UUID, corte e seleção
- **THEN** com corte vigente, pedido nunca recebido ou revertido pode efetivar a mesma intenção uma vez; original já comprometido ou que vença a corrida devolve seu recibo, inclusive após mudança de dia. Concorrência, resposta perdida e nova tentativa não duplicam efeito nem trocam a ocorrência. Outra intenção sob o mesmo UUID conflita.

#### Scenario: Desfecho negativo para corte divergente não disputa com original tardio
Scenario ID: AC-REC-CLOSE-INTENT
- **WHEN** a tentativa explícita com intenção identificável chega com corte divergente e não há recibo correspondente na decisão protegida do SQLite
- **THEN** só registra encerramento durável, sem efeito financeiro, e o retorna após commit. Original ainda em voo que confirmou primeiro prevalece; se o encerramento vencer, o original tardio não lança, mesmo se o relógio retornar ao corte antigo. `404`, contenção ou estrutura inválida sem desfecho correspondente não provam encerramento.

#### Scenario: Original sem desfecho adquire a guarda somente depois da virada em Bahia
Scenario ID: AC-REC-ORIGINAL-CUTOFF
- **WHEN** um POST normal começa com corte vigente, espera antes da guarda, atravessa a meia-noite em Bahia e adquire a guarda sem outro desfecho comprometido
- **THEN** ler o relógio sob a guarda produz HTTP 409 `RECURRING_CUTOFF_MISMATCH`; GET pela chave retorna 404 e as tabelas, saldo e cursor não mudam. Só o reenvio explícito correspondente pode persistir o encerramento para esse corte divergente. Com liberação antes da virada, a mesma seleção válida efetiva normalmente.

#### Scenario: Exclusão de lançamento e reagendamento no mesmo dia
Scenario ID: AC-REC-TOMBSTONE
- **WHEN** um lançamento recorrente é excluído pelo extrato e tenta-se recolocar a mesma programação no dia já registrado
- **THEN** o extrato conserva seu estorno normal e a identidade consumida permanece; não há novo lançamento ou débito. Outra série de mesmo texto, valor e dia pode lançar legitimamente; excluir a programação não elimina o recibo nem altera o extrato.

#### Scenario: Edição e processamento tomam uma decisão sobre o mesmo estado protegido
Scenario ID: AC-REC-EDIT-RACE
- **WHEN** um PUT tenta reagendar para 04 enquanto um POST confirma a ocorrência de 04 e avançaria para 11
- **THEN** se o POST vencer, o PUT explícito recebe `409` e não repõe 04; edição só de descrição mantém 11. Se PUT material vencer, o POST antigo resulta `STALE` e não escreve aquela ocorrência. Pausa e retomada obedecem à mesma ordem. Ocorrência já registrada tem precedência `ALREADY_POSTED` mesmo após edição ou exclusão; nenhum caso substitui o alvo por outra data.

#### Scenario: Atraso restante não elimina o primeiro impedimento
Scenario ID: AC-REC-REMAINING
- **WHEN** 04 está financeiramente impedida, e 11 e 18 estão vencidas na mesma programação ativa
- **THEN** prévia e recibo indicam `remaining: true`; 04 é `BLOCKED`, fica na posição e não é substituída. Se somente 04 venceu, ambas indicam `false`, mas a pendência de 04 continua. Dias pausados ou consumidos não contam. Reconsultar ou repetir o comando preserva o resultado do recibo mesmo após mudança posterior do estado.

### Requirement: Reconstrução retroativa de balanceSparkline em quick-stats
Rule: BR-REC-QUICK-SERIES
Decision: approved
`GET /api/quick-stats` MUST reconstruir `balanceSparkline` do `netWorth` atual arredondado como último ponto, respeitar as janelas de origem e excluir `TRANSFER` dos fluxos. Cartão de referência em recorrência registrada não compõe a série própria da dívida do cartão.

#### Scenario: Reconstrução retroativa da série de patrimônio em quick-stats
Scenario ID: AC-REC-QUICK-SERIES
- **WHEN** há receitas, despesas, compras e transferências nos últimos 6 meses em `GET /api/quick-stats`, incluindo o caso de virada em que os dois recortes por origem divergem
- **THEN** o último ponto equivale ao `netWorth` atual e cada anterior reflete a subtração do saldo líquido mensal posterior, sem `TRANSFER`. No recorte de seis chaves, o ponto final continua no índice 5. Na união, as chaves exclusivas válidas entram uma vez e o ponto final conserva o mesmo invariante, sem mudar a definição da série de investimento ou dívida de cartão.

## ADDED Requirements

### Requirement: Determinar ocorrência recorrente por calendário civil e dia-base
Rule: BR-REC-CIVIL
Decision: approved
O cálculo recorrente MUST usar dias civis de America/Bahia e lançar no dia programado. Mensal, trimestral e anual MUST limitar ao último dia do mês-alvo mantendo a âncora; semanal e quinzenal avançam 7/14 dias. Mudança explícita válida de calendário redefine âncora prospectiva; omissão preserva âncora e cursor. Entrada inválida MUST NOT lançar.

#### Scenario: Mensal e trimestral preservam o dia-base
Scenario ID: AC-REC-MONTH
- **WHEN** uma mensal começa em 31/01/2026 e uma trimestral começa em 30/11/2025
- **THEN** as sequências contêm 31/01, 28/02, 31/03 e 30/11, 28/02, 30/05, respectivamente. Mensal dia 28 retorna dia 28, não assume fim de mês.

#### Scenario: Regra anual e avanços em dias civis
Scenario ID: AC-REC-LEAP
- **WHEN** uma anual está ancorada em 29/02/2024 e duas séries iniciam em 28/12/2026 como semanal e quinzenal
- **THEN** a anual cai em 28/02/2025 e volta a 29/02/2028; semanal e quinzenal vencem 04/01/2027 e 11/01/2027. Data impossível e frequência desconhecida não avançam nem lançam.

#### Scenario: Dia da ocorrência não antecipa em UTC
Scenario ID: AC-REC-TODAY
- **WHEN** são 22h de 30/01 em Bahia (já 31/01 em UTC), e as séries vencem no dia 30 e no 31
- **THEN** 30 vence e 31 ainda não, inclusive quando a data legada de 31 foi codificada como meia-noite UTC. Ao virar o dia em Bahia, 31 fica elegível e o lançamento corresponde ao dia 31.

#### Scenario: Efetivação grava o dia financeiro no mesmo commit da ocorrência
Scenario ID: AC-REC-POSTING-DAY
- **WHEN** o motor efetiva em SQLite a ocorrência Bahia de 04/02/2026 em host `America/Manaus`
- **THEN** dia histórico e dia financeiro vigente são `2026-02-04`, associados ao lançamento gerado; o instante `2026-02-04T03:00:00Z` não muda esses dias. Rollback não deixa vínculo, data financeira, histórico, recibo ou delta; replay não recalcula a data nem altera dado já editado.

#### Scenario: Representação civil e primeiro instante válido em Bahia
Scenario ID: AC-REC-CIVIL-REPRESENTATION
- **WHEN** o CRUD recebe `2026-01-31`, ISO sem offset `2026-01-31T01:00:00`, ou o instante `2026-01-31T01:00:00Z`, e uma série histórica cai em `2011-10-16`
- **THEN** os dois rótulos representam 31, o instante representa 30 e a forma legada `2026-01-31T00:00:00Z` continua representando 31, também na grafia equivalente `2026-01-30T21:00:00-03:00`, independentemente do host. A ocorrência de 16/10 usa o primeiro instante válido `03:00Z`, com identidade `2011-10-16`; o ms anterior é do dia 15. Entrada civil impossível é rejeitada sem normalizar para outro dia.

#### Scenario: Primitivos civis independem do fuso do processo
Scenario ID: AC-REC-CIVIL-PRIMITIVES
- **WHEN** os mesmos vetores de rótulo civil, instante explícito, meia-noite UTC legada e primeiro instante de `2011-10-16` são avaliados em UTC, Bahia e Tóquio
- **THEN** os primitivos produzem as mesmas chaves e o mesmo round-trip em cada host; cursor já canônico não usa a heurística legada. Nenhum calendário impossível vira data válida por normalização. Esta prova pura não declara sucesso do CRUD ou do processamento.

### Requirement: Preservar pendências anteriores e ignorar os dias pausados
Rule: BR-REC-PAUSE
Decision: approved
Pausar e reativar sem alteração de calendário MUST preservar pendências anteriores, ignorar ocorrências no intervalo civil da pausa (início inclusivo, reativação exclusiva), preservar a série e não alterar lançamentos/saldos. Inativa não é elegível. Pausa legada sem início conhecido MUST exigir data explícita de retomada. A composição de retomada conhecida e mudança de frequência com atraso está em D7.

#### Scenario: Atraso anterior sobrevive à pausa mas dias pausados não
Scenario ID: AC-REC-PAUSE
- **WHEN** a série semanal tem vencimentos em 04, 11, 18 e 25/01/2027, é pausada no dia 11 e reativada em 25
- **THEN** nada é registrado na pausa ou na reativação; a primeira confirmação elegível lança dia 04, a próxima pode lançar 25, e dias 11 e 18 nunca são lançados. Pausar e reativar no mesmo dia não cria um dia excluído. Uma segunda pausa não apaga a primeira antes de resolver as pendências anteriores.

#### Scenario: Pausa histórica não observável no upgrade
Scenario ID: AC-REC-PAUSE-LEGACY
- **WHEN** duas pausadas têm `cursorDay=11` e `nextDay=null`, uma legada sem início conhecido e outra com intervalo conhecido
- **THEN** só a legada retorna `requiresResumeDate=true` e recusa ativação sem data, data inválida, anterior ao corte conhecido ou consumida. Data explícita válida retoma e passa a `false`; pausa conhecida retorna `false` e retoma sem data, fechando o intervalo. Ativas retornam `false`. Editar apenas a descrição não altera estado/requisito de retomada. Nenhum caso movimenta saldo ou lança.

#### Scenario: Segunda pausa aberta é rejeitada pelo armazenamento após reabertura
Scenario ID: AC-REC-SINGLE-OPEN-PAUSE
- **WHEN** após semear duas pausas fechadas e uma aberta da mesma série e reabrir a base, uma inserção direta tenta criar outra aberta com início distinto, tanto em schema limpo quanto em base migrada
- **THEN** ambos recusam pela mesma restrição de série, mantêm a aberta original e as duas fechadas, e permitem uma aberta de outra série. Após retomar, fecha-se o intervalo original e uma nova pausa da primeira série é permitida, sem apagar fechadas.

### Requirement: Reagendamento explícito não libera dia consumido
Rule: BR-REC-CRUD-SCHEDULE
Decision: approved
O CRUD MUST usar o estado protegido da programação para rejeitar reagendamento para dia consumido ou anterior ao piso legado. Uma edição sem mudança de calendário MUST conservar cursor e âncora; reescrever estes dados não é efeito de gravar texto. O piso legado vem do cursor conhecido no upgrade e não passa a ser o cursor corrente depois de avanço.

#### Scenario: PUT diante de ocorrência já persistida
Scenario ID: AC-REC-CRUD-CONSUMED
- **WHEN** a base já contém a ocorrência da série em 04 e o cursor 11, e o PUT propõe a data 04 ou edita apenas a descrição
- **THEN** a data 04 recebe 409 e não muda programação nem saldo; a descrição é aceita e conserva 11, a âncora e a ocorrência. Um dia explicitamente novo, admissível e não consumido é distinto. Este cenário é serial; a disputa real está em AC-REC-EDIT-RACE.

### Requirement: Retomada conhecida combinada com alteração de frequência
Rule: BR-REC-PAUSE-FREQUENCY
Decision: approved
A troca de frequência MUST preservar pendências anteriores ao corte, sem reintroduzir dias pausados. A nova frequência MUST ancorar no primeiro vencimento elegível da grade anterior em ou após o corte Bahia da retomada ou da troca posterior. Substituir a agenda exige reagendamento explícito distinto. N01 permanece vigente.

#### Scenario: Frequência alterada na retomada de uma série que ainda deve um dia anterior
Scenario ID: AC-REC-PAUSE-FREQUENCY
- **WHEN** a série semanal de segundas ainda deve 04/01/2027, pausou em 11 e retoma quarta 27/01 com troca para quinzenal, no mesmo PUT ou em ações separadas nas duas ordens
- **THEN** as três ordens no mesmo corte sem processamento intermediário mantêm 04/01, excluem 11/18/25 e ancoram a nova cadência em 01/02, seguida de 15/02 e 01/03, sem lançar nem mover saldo no CRUD. Reabrir preserva o resultado. Se 28/12 também estiver pendente, manter ambas as datas em ordem. Se retomar em 27 e só trocar em 03/02, preservar também 01/02 pendente e ancorar em 08/02; se retomar e trocar na segunda 25/01, 25 continua elegível como âncora. Recusar combinação com data explícita na retomada conhecida; reagendamento separado é guardado, e N01 continua exigindo data explícita no PUT de retomada legada.

#### Scenario: Saída de programação conserva piso e segmentos quando aplicada em sequência
Scenario ID: AC-REC-SCHEDULE-ADVANCE
- **WHEN** o armazenamento recebe, um por vez, os primeiros dias elegíveis 28/12 e 04/01 da série D7, simula o consumo com sua saída persistível e reabre a base após cada avanço
- **THEN** só o dia entregue é consumido por passo e a primeira nova data fica em 01/02, com a âncora prospectiva intacta. Conservar o piso original de upgrade em 28/12, não mudá-lo a cada cursor. Um segundo segmento retido continua enumerável; dia consumido, dia fora da ordem ou avanço obsoleto não grava. A prova de commit real com o motor é separada.

#### Scenario: Avanço obsoleto ou sem sucessor não altera o cursor obrigatório
Scenario ID: AC-REC-ADVANCE-GUARD
- **WHEN** tenta-se aplicar um avanço materializado para outro id, revisão ou cursor com `expected` fresco, ou quando token e `expected` concordam na mesma versão antiga mas a série persistida ainda ativa mudou só o cursor ou só a revisão; ou a primeira elegível não tem sucessor persistível
- **THEN** o store compara também com a linha persistida na escrita guardada e devolve `false` para avanço obsoleto, sem alterar essa linha, piso, segmentos ou finanças. Par fresco da mesma linha ativa aceita o avanço válido. Ausência de sucessor não é avanço para `null`.

#### Scenario: Motor mantém recibo sem efetivar calendário sem avanço seguro
Scenario ID: AC-REC-ADVANCE-RECEIPT
- **WHEN** a primeira elegível da intenção vigente tem data interpretável mas não tem sucessor persistível, enquanto outro item válido pode avançar
- **THEN** o alvo é `BLOCKED/INVALID_SCHEDULE`, sem lançamento, ocorrência, saldo ou avanço, e o item válido pode confirmar normalmente. O recibo registra os mesmos fatos em replay. Falha técnica da escrita após planejar o avanço continua revertendo o lote, não vira resultado de domínio.

#### Scenario: Consumir atraso pré-pausa não consome nem retroage a agenda nova
Scenario ID: AC-REC-PAUSE-FREQUENCY-MOTOR
- **WHEN** o motor recebe a programação da retomada em 27/01, ainda com 04/01 pendente, e novas confirmações alcançam fevereiro
- **THEN** a primeira confirmação efetiva só 04/01; as seguintes, com novas prévias e cortes elegíveis, 01/02 e 15/02, deixando próxima 01/03, sem recriar 11/18/25 ou reiniciar o piso. Replay não avança; uma falha antes do recibo reverte também o avanço de segmento. No controle de retomada em 25/01, 25 é nova âncora e a data seguinte é 08/02.

### Requirement: Aplicar o efeito financeiro de cada ocorrência e isolar impedimentos de domínio
Rule: BR-REC-EFFECT
Decision: approved
Processar MUST revalidar domínio e vínculos e aplicar exatamente um delta finito se houver conta ativa vinculada. Sem conta não altera saldo; cartão não cria compra nem altera fatura. Impedimento de domínio MUST isolar o alvo, informar motivo e preservar seu cursor. Falha técnica MUST reverter o lote inteiro.

#### Scenario: Efeitos independentes em conta e cartão
Scenario ID: AC-REC-BALANCE
- **WHEN** uma conta ativa com 1000 recebe receita recorrente de 230 e outra conta com 500 recebe despesa recorrente de 80 com cartão ativo de fatura 90, e uma terceira despesa de 20 tem só cartão
- **THEN** há três lançamentos distintos nos dias previstos, saldos 1230 e 420, fatura 90, nenhuma compra e nenhum outro saldo alterado. Valor menor que saldo não é uma pré-condição de despesa; preservar valores em BRL e a operação ordinária do extrato.

#### Scenario: Vínculo ou dado incompatível não bloqueia as demais válidas
Scenario ID: AC-REC-BLOCKED
- **WHEN** uma série mantém conta antes vinculada mas agora removida/inativa, categoria incompatível ou inativa, cartão inválido/inativo, valor/tipo/frequência legados inválidos ou delta que faria o saldo não finito, e outra está válida
- **THEN** a primeira é informada com motivo, sem lançamento, saldo ou avanço, e a segunda tem seu efeito normal. Destino opcional intencionalmente ausente continua válido e não altera saldo; remover a conta vinculada não equivale a limpá-la explicitamente. Editar vínculo ou tipo incompatível no CRUD é recusado sem escrita parcial.

#### Scenario: Perda do vínculo e edição têm resultados diferentes
Scenario ID: AC-REC-LINK-STATE
- **WHEN** uma FK esperada desaparece entre prévia e confirmação sem mudar revisão/dia, ou um PUT material muda a revisão antes da confirmação
- **THEN** no primeiro caso o resultado é `BLOCKED` pelo vínculo; no segundo, `STALE` (exceto alvo já registrado, que é `ALREADY_POSTED`). Editar só a descrição não resolve a perda. Enviar `null` explicitamente limpa a expectativa mesmo com FK já nula, não lança e permite avaliar a ocorrência em nova prévia.

#### Scenario: CRUD distingue apagar vínculo de omiti-lo
Scenario ID: AC-REC-CRUD-LINK
- **WHEN** uma FK é anulada pela remoção de entidade referenciada antes da edição
- **THEN** o GET indica `missingLinks`, editá-la só em descrição conserva a expectativa, e `{campoId:null}` explícito limpa o impedimento para nova avaliação. A limpeza não confirma processamento, não altera saldo nem escreve lançamento.

#### Scenario: Dois deltas no mesmo saldo são validados na ordem real do lote
Scenario ID: AC-REC-SHARED-BALANCE
- **WHEN** duas receitas de `6e307` atingem uma conta com `1e308` no mesmo lote, mesmo dia, com a ordem do payload inversa à ordem dos IDs
- **THEN** a primeira por ID registra uma vez e o saldo fica finito (`1.6e308`); a segunda é `BLOCKED/INVALID_ACCOUNT`, sem avanço ou efeito. A ordem do payload não muda o resultado.

#### Scenario: Falha técnica depois de uma primeira gravação válida
Scenario ID: AC-REC-ROLLBACK
- **WHEN** uma falha técnica de armazenamento ocorre em um lote com duas escritas elegíveis, inclusive na segunda conta ou na persistência do recibo
- **THEN** não permanecem lançamento, ajuste de conta, avanço, ocorrência ou recibo novo de nenhum item. Remover a falha permite que a mesma intenção seja processada uma vez; uma recusa de negócio não dispara esse rollback global.
