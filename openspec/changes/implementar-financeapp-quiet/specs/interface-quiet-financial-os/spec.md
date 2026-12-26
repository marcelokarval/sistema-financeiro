## ADDED Requirements

### Requirement: Compor superfícies Quiet com privacidade transversal
Rule: BR-QUIET
Decision: approved
Conforme o protótipo aprovado por Marcelo, a apresentação MUST compartilhar tokens, hierarquia, formatação BRL localizada, privacidade, filtros e estados acessíveis, preservando o controle pelo teclado e o foco nos dois temas.

#### Scenario: Valores ocultos
Scenario ID: AC-HIDE
- **WHEN** a pessoa oculta valores
- **THEN** não se expõem montantes por texto, aria, título, toast, gráfico, busca, aviso, assistente, portal ou prévia e uma ação que revela valores ou gera arquivo exige revelação explícita cancelável.

#### Scenario: Valores à vista
Scenario ID: AC-SHOW
- **WHEN** a pessoa revela valores e filtra uma coleção
- **THEN** exibe BRL no locale ativo, filtro/aba coerentes com chips removíveis, total válido, distinção entre vazio de base e de recorte, limpar e retorno de foco. Números e palavras permanecem legíveis a 320 px e a densidade compacta não reduz os alvos móveis.

#### Scenario: Dias acionáveis no calendário móvel
Scenario ID: AC-CALENDAR-TARGETS
- **WHEN** o calendário está aberto em 320, 360 ou 390 px, em ambos os temas
- **THEN** cada dia com atividade tem alvo real de pelo menos 44 × 44 CSS px, sem sobreposição, corte de conteúdo ou overflow da página. Preservar o alinhamento com o dia da semana, mudança de mês, teclado e visibilidade do foco.

#### Scenario: Gravação confirmada e leitura frustrada
Scenario ID: AC-READBACK
- **WHEN** o servidor confirmou a operação e falha a leitura subsequente
- **THEN** comunicar gravação e atualização pendente e oferecer somente nova leitura; não afirmar saldo relido nem repetir mutação.
- **AND** em Metas de orçamento, se a confirmação chegou com valores ocultos e o GET ao revelar falhou, mostrar leitura indisponível ou desatualizada sem contagens fictícias ou convite a cadastrar; só uma consulta válida vazia autoriza apresentar ausência de metas.
- **AND** uma leitura nova após navegar não deve reapresentar o sucesso de uma operação anterior como confirmação atual. Após criar uma meta com releitura frustrada, fechar o editor por Escape ou X deve focar a ação de recuperação visível e a tentativa seguinte deve apenas consultar a lista.
- **AND** se Atualizar lista e Recarregar se sobrepõem durante a recuperação de Metas de orçamento, a leitura vigente determina lista, aviso e disponibilidade das ações. Seu sucesso deve liberar as ações sem outra consulta manual, sua falha deve manter a recuperação e nenhuma resposta obsoleta pode substituir esses resultados ou reenviar a gravação.
- **AND** em Categorias, Compras, Cartões e Caixinhas, se Recarregar substituir a leitura após uma gravação confirmada, somente a consulta vigente deve decidir a lista, o aviso e a disponibilidade de ações, mesmo que uma resposta anterior chegue antes ou depois. O sucesso deve liberar as ações sem outra tentativa; uma falha real da consulta vigente deve manter a recuperação somente por leitura, sem repetir a gravação.
- **AND** em Cartões, Categorias, Compras, Caixinhas, Contas, Investimentos, Orçamento mensal, Parcelas e Consórcios, distinguir ausência de leitura válida de resposta vazia. Ao falhar uma consulta, conservar e identificar a última leitura válida do mesmo recorte, se existir. Não inventar saldo, contagem, ausência de registros ou leitura anterior. Erro de consulta posterior não convive com confirmação de atualização obsoleta. Se houver leituras concorrentes da mesma lista, apenas a vigente decide os dados, o aviso e a resolução da operação, sem aguardar uma resposta substituída. Uma falha vigente conserva a recuperação por GET sem repetir a escrita, e um sucesso vigente restabelece o uso sem clique extra. Respeitar pré-condições de criação, identidade, privacidade e conferência explícita de gravação incerta.
- **AND** após a primeira criação confirmada, enquanto o GET estiver pendente, não continuar apresentando a ausência e os zeros da coleção anteriormente vazia como atuais. Preservar o vazio verdadeiro antes da criação e a recuperação por leitura sem duplicidade.
- **AND** em Investimentos, ao fechar e reabrir o histórico, a resposta obsoleta não pode bloquear o sucesso atual, substituir uma falha vigente nem vazar a movimentação em outra posição.

#### Scenario: Recuperação de Recorrências entre aberturas
Scenario ID: AC-RECURRING-RECOVERY
- **WHEN** uma nova consulta de Recorrências sucede uma gravação confirmada, inclusive ao fechar, navegar e reabrir
- **THEN** somente a leitura vigente decide dados, pendência, erro, aviso e ações. Não reapresentar confirmação terminal antiga. Uma leitura válida libera as ações sem consulta extra; falha vigente oferece recuperação por GET. Respostas obsoletas não interferem em nenhuma ordem. Proteger envio pendente e conferência explícita de resultado incerto.
- **AND** o vazio legítimo permite cadastrar; após confirmar a primeira criação, a atualização pendente ou frustrada não pode mostrar ausência, zeros nem convite ao recadastro. Ao recuperar, exibir o registro correto. Uma escrita por intenção, sem processar recorrências, debitar contas ou repetir a mutação ao consultar.

#### Scenario: Gravação pendente ou recusada
Scenario ID: AC-WRITE
- **WHEN** o envio está pendente, é recusado ou perde a confirmação
- **THEN** bloquear duplicidade, anunciar o estado, preservar rascunho na recusa e orientar conferência na incerteza; não deixar uma resposta tardia fechar outra abertura.
- **AND** ocultar e revelar valores durante a gravação de meta de orçamento conserva a trava e a recuperação por leitura, inclusive para ações da lista.
- **AND** sair do Resumo para Contas e voltar antes da resposta mantém o bloqueio de envio duplicado; a instância visível recebe a resolução ou a opção de conferência e volta a aceitar operações quando resolvida.
- **AND** quando a lista necessária falhar com o diálogo aberto, explicar o impedimento e oferecer nova consulta no próprio diálogo de transferência, edição de conta ou Caixinha, pagamento de Parcela ou Consórcio e exclusão de Consórcio. Conservar rascunho e identidade, impedir envio inválido e ação aparentemente disponível sem efeito. A recuperação não submete o formulário. Só uma intenção explícita pode gravar após validar novamente os dados e o registro original.

### Requirement: Separar posição, fluxo, compromissos e orçamento
Rule: BR-SUMMARY
Decision: approved
O Resumo MUST organizar Agora, No período, A pagar, atividade, orçamento e ferramentas conforme `home`, sem inventar dados e com atalhos focáveis antes dos detalhes.

#### Scenario: Recorte curto e excesso
Scenario ID: AC-OVER
- **WHEN** se consulta um único mês e uma categoria gastou 1299 com limite de 500
- **THEN** comparar entradas e saídas por barras rotuladas, explicar despesas incluindo compras, identificar contas ativas em Agora e mostrar 260% e 799 acima do limite, limitando só a barra.

#### Scenario: Período longo e folga
Scenario ID: AC-RANGE
- **WHEN** a seleção começa no meio do mês anterior e uma categoria está abaixo do limite
- **THEN** a série mensal com tabela informa início no primeiro dia, totais e atividade usam o intervalo; a folga do mês atual não é caixa. Agenda tem recorte próprio, atraso em destaque e acesso ao registro em até dois acionamentos.

#### Scenario: Indicadores concorrentes no Resumo rápido
Scenario ID: AC-QUICK-STATS
- **WHEN** uma nova leitura dos indicadores substitui a anterior por recarga, idioma ou nova tentativa
- **THEN** só a vigente pode publicar dados, falha ou fim do carregamento. Não substituir um erro atual por dados antigos nem dados válidos por erro antigo, independentemente da ordem ou de falha de transporte.

### Requirement: Explicar escopos das operações
Rule: BR-LEDGER
Decision: approved
Os destinos MUST reproduzir as superfícies de `collection`, `statement` e `show`, com ação principal, escopo de cada indicador, filtros, prévia e detalhe acessível.

#### Scenario: Extrato e transferência
Scenario ID: AC-STATEMENT
- **WHEN** há conta inativa, compra, despesa e transferência
- **THEN** distinguir todas e ativas, saídas mensais sem compras, extrato filtrável com recibo e CSV; transferência neutra sem edição unilateral, prévia de 500 sobre 4500 e 12500 indica 4000 e 13000 e relê ambos sem ação bancária. Falha mensal oferece retry, não zero.
- **AND** em TRANSFER o extrato, filtro, atividade, busca, recibo e os dois CSVs seguem o dia civil do servidor, mesmo em navegador com outro fuso. Preservar o instante histórico e a convenção de Compra.
- **AND** cada ID tem uma única descrição acionável e uma parada de Tab para expandir no DOM composto. Clique, Enter e Espaço alternam somente a linha escolhida, com valores à vista ou ocultos. Respeitar máscara, notas, demais ações, recibo e neutralidade de TRANSFER.
- **AND** ao sair para o Resumo e voltar pelo navegador, uma visita comum de Contas recupera o extrato escolhido manualmente, individual ou de todas as contas, com o mesmo filtro e os IDs do escopo correspondente. Aguardar a leitura vigente, ignorar respostas substituídas e preservar precedência de uma nova seleção. Conta ausente retorna à lista com aviso; preservar busca por ID e retorno de recibo. Não gravar ao navegar.

#### Scenario: Continuidade do foco ao alternar a máscara no extrato
Scenario ID: AC-MASK-FOCUS
- **WHEN** o botão de um lançamento comum ou TRANSFER tem foco e a pessoa usa V para ocultar ou revelar
- **THEN** manter o foco utilizável no mesmo ID, com um único acionador e expansão por Enter e Espaço; não reutilizar conteúdo privado nem expor montantes ou notas sob máscara.

#### Scenario: Crédito versus débito
Scenario ID: AC-CARD
- **WHEN** o débito tem saldo legado ou o formulário troca crédito por débito
- **THEN** ocultar e omitir os campos exclusivos de crédito sem validá-los; mostrar compras de débito e somar apenas crédito em saldo informado e disponível estimado. Copiar final aguarda clipboard; abrir compras aplica o cartão.

#### Scenario: Itens completos e incompletos
Scenario ID: AC-ITEMS
- **WHEN** uma compra contém três unidades a 40 ou uma linha sem nome com valor
- **THEN** prévia e envio usam uma linha, três unidades e 120 no primeiro caso; impedir o segundo com erro associado. Lista, ranking clicável, subtotal e CSV usam os mesmos filtros. Compras não alteram saldos.

#### Scenario: Compra existente sem itens
Scenario ID: AC-META
- **WHEN** a nota de uma compra legada sem itens é editada
- **THEN** omitir itens e preservar valor, vínculos e instante; não permitir novo cadastro sem itens.

#### Scenario: Vínculos em Categorias
Scenario ID: AC-USAGE
- **WHEN** a pessoa ordena por uso e abre vínculos
- **THEN** distinguir as bases das contagens, navegar a transações e compras filtradas, explicar impedimentos quando vinculada e identificar a categoria em confirmação livre.

### Requirement: Explicitar bases de patrimônio e baixas
Rule: BR-ASSETS
Decision: approved
Cada carteira MUST preservar os efeitos do servidor e apresentar distinções do desenho aprovado sem simular rentabilidade, débito bancário ou rendimento.

#### Scenario: Investimento com e sem base
Scenario ID: AC-POSITION
- **WHEN** há posição 98700 e investido 90000 ou base zero
- **THEN** exibir diferença simples de aproximadamente 9,7% ou ausência de base; dividendos e sua falha são independentes, filtros incluem ETF e Outros e movimentação informa efeito real.

#### Scenario: Aporte com ou sem conta
Scenario ID: AC-GOAL
- **WHEN** um aporte de 100 é registrado numa meta com ou sem vínculo
- **THEN** só a meta cresce 100, sem lançamento; exibir situação textual, prazo, prioridade, faltante, taxa informativa e conta de referência.

#### Scenario: Plano e consórcio
Scenario ID: AC-PAY
- **WHEN** se abre uma parcela específica por agenda
- **THEN** mostrar e confirmar apenas ela com vencimento, data, valor e efeito; distinguir principal 10000 de agenda 24 × 500 e separar 27000 sobre 150000 de 10/60 e soma paga 25000, sem confundir assembleia com vencimento.

#### Scenario: Mensalidade automática precisa
Scenario ID: AC-INSTALLMENT-CENTS
- **WHEN** a interface sugere a mensalidade ou o POST de plano não informa mensalidade (ausente ou nula)
- **THEN** aplicar o teto em centavos apenas ao resto real. Para 100,56/12, 100,20/60 e 100,14/3 obter respectivamente 8,38, 1,67 e 33,38, com os mesmos valores na prévia, gravação e parcelas relidas. Manter 100/3 em 33,34 e respeitar 9,47 informado manualmente. Preservar validações, entradas aceitas e planos já gravados.

#### Scenario: Diferença monetária no detalhe do plano
Scenario ID: AC-SCHEDULE-DIFFERENCE
- **WHEN** o detalhe de Parcelas compara a soma da agenda com o principal
- **THEN** mostrar zero sem sinal negativo se os dois forem iguais em centavos, inclusive para 12 × 8,38 e 100,56. Preservar diferenças negativas e positivas de um centavo, resto, mensalidade manual e formatação BRL em pt/es/en, sem alterar registros ou cálculo de gravação.
- **AND** a diferença é o total da agenda exibido menos o principal exibido, comparados em centavos com o arredondamento decimal BRL de cada indicador, inclusive nos empates. Principal 10,075 e total 10,065 resultam em −0,01; a inversão resulta em 0,01. Para principal 10,075, os totais 10,085 e 10,076 resultam em 0,01 e zero, respectivamente. Usar o agregado que alimenta a métrica, sem arredondar os filhos individualmente (2 × 5,035 contra 10,07 dá zero). Não alterar os indicadores para ajustar o resultado.

#### Scenario: Abertura obsoleta
Scenario ID: AC-STALE
- **WHEN** pai, abertura ou ID do filho mudou antes de confirmar
- **THEN** invalidar ação sem baixar outra parcela ou impor sequência inexistente; no sucesso reler lista e somente o mesmo detalhe.
- **AND** após baixa confirmada em Parcelas ou Consórcios, reabrir o mesmo detalhe substitui a consulta anterior. A leitura vigente que confirma o pagamento do filho exato e a carteira válida liberam as ações cabíveis sem clique extra. Uma falha vigente conserva aviso e recuperação por leitura. Uma resposta anterior ou cancelada não pode resolver, bloquear ou desfazer o resultado atual, qualquer que seja a ordem. Não repetir a baixa, agir sobre outro filho nem movimentar saldos de conta.

## MODIFIED Requirements

### Requirement: Paridade de navegação e ações
O redesign MUST preservar nove destinos, widgets e efeitos econômicos, com projeções e proteções definidas no delta de integridade. O shell tem lateral recolhível, Mais, um H1 por tela, histórico de retorno, tema, idioma, privacidade, densidade desktop, atividade recente e ferramentas efetivas. A atualização por recurso preserva contexto, sem confundir socket e HTTP.

#### Scenario: Ação de lançamento
- **WHEN** se aciona Nova transação
- **THEN** escolher a conta explicitamente, orientar cadastro se vazia, sem escrita na abertura.
- **AND** um erro de leitura do extrato não pode fazer Registrar ignorar uma nova transação válida sem aviso. Se faltar pré-condição real, explicar e oferecer recuperação sem perder o rascunho. Respeitar os vínculos e impedir reenvio após confirmação.
- **AND** pelo cabeçalho e pela tecla N, um vazio confirmado permite abrir o cadastro da primeira conta. Depois de gravá-la, o seletor comunica a atualização em curso sem convidar a recadastrar. Se a leitura falhar, Tentar novamente deve recuperar a operação por consulta e habilitar a seleção da conta ativa relida. A escolha abre o editor de lançamento na conta correta; respostas obsoletas não desfazem a recuperação. Preservar foco, cancelamento e navegação sem escrita automática.

#### Scenario: Assistente sob demanda
- **WHEN** a aplicação abre
- **THEN** assistente acessível por ação nomeada sem consulta automática, junto aos atalhos de calendário, recorrências, relatórios, recibos, projeções e CSV de transações. Recibo por registro preserva total em prévia, cópia e TXT.

#### Scenario: Uso por teclado
- **WHEN** se navega por teclado
- **THEN** foco visível acima da barra móvel, fechamento localizado único, rodapé de compra alcançável com corpo rolável e retorno à origem.
- **AND** em Transferir e Editar conta, após falha persistente da consulta da lista, Escape e Cancelar devolvem o foco ao disparador se utilizável; caso contrário, a um destino contextual visível e utilizável, sem deixá-lo no corpo da página.

#### Scenario: Retorno à última seleção da visita
- **WHEN** uma busca abre A, a pessoa volta à lista, fecha o detalhe ou escolhe B, sai pelo menu e usa Voltar no navegador
- **THEN** Parcelas, Consórcios e Investimentos restauram a última lista ou seleção da entrada, mesmo se o GET demorar. Se B não existir, manter a carteira sem selecionar A ou outro registro. Compras, Categorias e Caixinhas respeitam o fechamento do detalhe ou dos vínculos. Conservar os retornos de Cartões, o recorte, a identidade do filho quando aplicável e o foco, inclusive no celular. Nenhum percurso grava automaticamente ou expõe dados financeiros na URL.

#### Scenario: Atualização da Central de Metas
- **WHEN** a pessoa escolheu uma aba e expandiu um detalhe na Central de Metas antes de Recarregar ou de um evento de atualização
- **THEN** preservar a aba, a expansão da seção e o detalhe enquanto o registro correspondente existir.

#### Scenario: Seleção de resultado na busca global
- **WHEN** se escolhe por Enter ou clique um destino ou registro de uma das oito coleções anteriores, Caixinhas ou Recorrências
- **THEN** abrir a origem focando o registro, inclusive categoria e transação na conta; ID ausente não abre outro. Escape devolve foco à origem conectada distinta do body ou ao botão da busca. Manter cancelamento, anúncio da posição, neutralidade de transferência e indicar fontes indisponíveis.

#### Scenario: Editar Caixinha com opcionais vazios
- **WHEN** a edição envia descrição, contribuição ou rendimento explicitamente vazios
- **THEN** aplicar padrões do cadastro, preservar omissões, saldo e vínculo não alterados.

#### Scenario: Gravar dados da assembleia
- **WHEN** cadastro informa data ou edição informa contagem
- **THEN** confirmar por releitura, com dia civil e sem mudar parcelas ou pagamentos por esses campos.

#### Scenario: Retenção de editor e rascunho em erro HTTP do orçamento mensal
- **WHEN** POST ou PUT falha inclusive com erro não JSON ou de transporte
- **THEN** manter editor e campos, anunciar erro por toast.error sem GET prematuro.

#### Scenario: Foco sobrevivente após exclusão com releitura tardia em Contas, Cartões, Consórcios e Caixinhas
- **WHEN** a releitura remove o registro após fechar a confirmação
- **THEN** o foco permanece em controle conectado distinto do body sem exceção de divergência preexistente.

### Requirement: Apresentar contexto e anunciar o resultado ativo da busca
A busca MUST mostrar saldo informado apenas para crédito e visível apenas fora da máscara. O X é localizado para fechar busca. Setas anunciam nome e posição antes de Enter sem interceptar Tab. Durante carga ou reabertura ocultar lista, contagem e anúncio anteriores e impedir seleção invisível.

#### Scenario: Apresentar contexto e anunciar o resultado ativo da busca no caso representativo
- **WHEN** há cartões de débito e crédito nos resultados
- **THEN** o débito omite saldo informado, crédito não promete fatura, setas atualizam o anúncio e Tab continua na ordem dos controles.

### Requirement: Resiliência HTTP em exclusão de orçamento, transferência entre contas e falha de dividendos
Os fluxos de exclusão em `MonthlyBudgetTracker`, transferência em `AccountsView` e consulta de dividendos em `InvestmentsView` MUST distinguir erro de leitura, recusa comprovada e resposta inconclusiva conforme o contrato de gravação desta mudança. Um erro de leitura não equivale a zero.

#### Scenario: Resposta não-JSON em handleDelete de orçamento mensal e saveTransfer de contas
- **WHEN** a mutação recebe HTTP não OK sem JSON válido ou perde a resposta
- **THEN** o parse usa fallback localizado sem exceção de sintaxe, preservando diálogo e rascunho sem releitura prematura. Recusa comprovada comunica a falha da ação; 503, timeout ou confirmação perdida comunicam incerteza e exigem conferência por leitura sem sugerir nova gravação. A indicação de incerteza pode ser apresentada no diálogo em vez de `toast.error`.

#### Scenario: Falha na consulta de dividendos em Investimentos
- **WHEN** a lista de investimentos carrega e a consulta de dividendos rejeita ou responde com HTTP não OK
- **THEN** mostrar erro explícito em alerta com nova tentativa, não apresentar zero fictício e preservar a posição carregada.
