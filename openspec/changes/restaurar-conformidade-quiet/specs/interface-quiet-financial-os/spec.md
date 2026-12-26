## ADDED Requirements

### Requirement: Retorno ao acionador após confirmação em Contas e Parcelas
As visões MUST manter o foco previsível ao fechar o diálogo e durante a releitura, inclusive quando a gravação conclui antes do GET, sem liberar ação duplicada.
Rule: BR-RETURN
Decision: approved
Decisão delegada da Lead após `account/Excluir/late`, `primary-operations` e `installments-savings-dialogs`. A identidade do destino é obrigatória: um H1 visível e conectado não substitui o controle sobrevivente.

#### Scenario: Exclusão de conta na lista
Scenario ID: AC-ACCOUNT-RETURN
- **WHEN** a exclusão da conta é confirmada e a releitura imediata ou retida remove a origem
- **THEN** o foco retorna a Nova conta já no fechamento e permanece no controle sobrevivente após remover a linha, se a pessoa não escolheu outro destino. A trava impede nova ação durante a leitura, por teclado e ponteiro.

#### Scenario: Lançamento e transferência confirmados
Scenario ID: AC-ENTRY-RETURN
- **WHEN** a pessoa grava pelo acionador local em Contas, inclusive após corrigir uma recusa 422
- **THEN** a confirmação fecha o diálogo e devolve o foco ao mesmo controle sobrevivente de Nova transação ou Transferir desde o fechamento, com GET imediato ou retido; não reenviar, não substituir o controle pelo título. A recusa mantém os campos e o editor; resposta inconclusiva requer conferência.

#### Scenario: Novo plano confirmado
Scenario ID: AC-PLAN-RETURN
- **WHEN** o POST do novo plano é confirmado, o portal fecha e a lista é relida
- **THEN** Novo plano recebe o foco já no fechamento e o conserva ao aparecer a nova linha, inclusive com GET retido. Enquanto bloqueado, Enter, Espaço e clique não reabrem o formulário nem gravam. Cancelar antes de enviar devolve o foco sem escrever.

#### Scenario: Outra escolha durante a atualização
Scenario ID: AC-RETURN-SCOPE
- **WHEN** o foco mudou por escolha da pessoa ou outra origem, modal, painel ou visita assumiu a interação
- **THEN** uma confirmação, desmontagem ou resposta antiga não desloca o foco, não encerra a abertura atual e não libera envio por outra intenção. Em erro, preservar o caminho de recuperação por GET.

### Requirement: Rascunho cancelado de transferência confinado à visita
Contas MUST recuperar em memória somente o rascunho cancelado antes da escrita, sob o mesmo contexto válido, sem gravar nem reenviar automaticamente.
Rule: BR-DRAFT
Decision: approved
A Lead condicionou a restauração à regressão do controle de transferência em produto. A prova `5acb301c` confirmou em Chrome e Firefox perda das duas contas e do valor 50, sem escrita ao cancelar.

#### Scenario: Cancelar antes do envio e reabrir pela mesma origem
Scenario ID: AC-TRANSFER-DRAFT
- **WHEN** a pessoa escolhe as duas contas, preenche valor, data e descrição, cancela antes de enviar e reabre na mesma visita, origem, escopo e idioma, com as contas ainda válidas e valores revelados
- **THEN** o editor recompõe os campos e a prévia a partir das contas atuais; cancelar e reabrir não causam POST. O envio explícito confirmado limpa o rascunho e gera uma única transferência.

#### Scenario: Saída ou contexto inválido
Scenario ID: AC-DRAFT-CLEAR
- **WHEN** há sucesso, saída, troca de visita, origem, idioma ou escopo, ativação de privacidade, conta removida ou inelegível ou escrita com resultado incerto
- **THEN** não restaurar o rascunho cancelado como nova intenção, nem persistir valores em storage, histórico, URL ou banco. A recusa preserva o editor em uso; 503, timeout, transporte inconclusivo e 202 mantêm a conferência explícita sem reenvio.

### Requirement: Continuidade do foco sob trava e após exclusão nas ferramentas
Os diálogos MUST preservar o foco no anúncio interno durante a gravação pendente afetada. Ao confirmar exclusão de orçamento ou recorrência, o destino MUST ser o controle de criação sobrevivente da mesma visita, sem autorizar uma segunda ação.
Rule: BR-TOOL-FOCUS
Decision: approved
Decisão da Lead após confirmar a perda de foco por sobreposição e as duas exclusões. O anúncio durante a operação não substitui o destino interativo após o fechamento.

#### Scenario: Duplo clique após recusa em Consórcios
Scenario ID: AC-SAVE-OVERLAY
- **WHEN** após 422 ao editar Consórcio, o primeiro clique de um duplo clique real em Salvar inicia um novo envio e o segundo atinge a sobreposição pela mudança de altura
- **THEN** o diálogo permanece aberto, o anúncio de envio conserva o foco inclusive após Escape, há somente uma tentativa adicional e nenhuma ativação do rodapé inerte; uma nova recusa anuncia o erro e mantém o rascunho.

#### Scenario: Interações fora da pendência
Scenario ID: AC-NORMAL-DISMISS
- **WHEN** não há envio em curso e a pessoa cancela, usa Escape, interage fora ou navega por teclado
- **THEN** preservar em cada consumidor o comportamento normal do respectivo tipo de diálogo, a devolução de foco e a ausência de escrita involuntária. Não capturar foco de outro portal ou visita.

#### Scenario: Excluir orçamento mensal
Scenario ID: AC-BUDGET-RETURN
- **WHEN** a pessoa confirma a exclusão de um limite e a resposta de DELETE é retida antes da confirmação
- **THEN** o anúncio interno possui foco durante a espera. Após confirmação, Novo limite recebe foco no fechamento e o conserva após GET imediato ou tardio, salvo escolha posterior da pessoa. Há uma exclusão, sem criação concorrente. Erro de leitura requer recuperação por GET, sem sugerir recadastro.

#### Scenario: Selecionar no cadastro um mês e ano com exclusão inconclusiva
Scenario ID: AC-BUDGET-DESTINATION
- **WHEN** após a virada de janeiro para fevereiro a pessoa mantém fevereiro como mês civil, abre Novo limite e escolhe o janeiro e ano da exclusão anterior ainda impedida
- **THEN** o editor MUST identificar a exclusão anterior e o mês e ano de destino no idioma ativo, desabilitar Criar e impedir a submissão real. Oferecer Conferir registro para incerteza ou Atualizar lista para confirmação com releitura frustrada. Somente a escolha explícita consulta a origem por GET, sem nova mutação. Falha mantém a recuperação e sucesso não grava automaticamente. Preservar rascunho, privacidade, foco e leitura de fevereiro.

#### Scenario: Trocar o destino durante a leitura de recuperação
Scenario ID: AC-BUDGET-DESTINATION-SCOPE
- **WHEN** a pessoa troca mês ou ano, inclusive para janeiro de outro ano, cancela ou abre outro cadastro enquanto a recuperação anterior está em curso
- **THEN** a trava do destino anterior não impede escolher outro período ou cancelar. A resposta tardia não altera outra intenção, não libera outro destino impedido, não move foco e não repete escrita. Um envio do próprio formulário conserva as travas normais. Selecionar ou cancelar não inicia recuperação.

#### Scenario: Excluir recorrência
Scenario ID: AC-RECURRING-RETURN
- **WHEN** o DELETE confirmado fecha a confirmação e a lista atualiza antes ou depois do fechamento
- **THEN** Nova transação recorrente está conectada e focada no fechamento e após o GET, sem substituir o destino por um contêiner. A espera bloqueia clique, Enter e Espaço. Preservar a escolha posterior da pessoa, visita, privacidade e recuperação em erro, sem duplicar envios.

### Requirement: Isolamento de operações de recorrências
Recorrências MUST manter a exclusão mútua durante a escrita e impedir que a resposta antiga substitua outra abertura, inclusive seu rascunho e foco.
Rule: BR-RECURRING-ORDER
Decision: approved
A Lead autorizou distinguir escrita e leitura obsoletas, sem enfraquecer a trava para simular a corrida de HEAD.

#### Scenario: Abertura protegida durante PUT
Scenario ID: AC-PUT-GUARD
- **WHEN** o navegador mantém o PUT de A pendente
- **THEN** Escape não encerra o envio, B não pode ser aberta e a tentativa não se repete. Não forçar cliques ou atalhos privados.

#### Scenario: GET obsoleto com B aberta
Scenario ID: AC-GET-STALE
- **WHEN** após a escrita de A uma leitura vigente substitui a antiga, B é aberta legitimamente e o GET antigo resolve
- **THEN** no navegador B continua aberta com o mesmo registro, valores e foco. A resposta antiga não substitui a lista atual.

#### Scenario: PUT tardio entre registros distintos
Scenario ID: AC-PUT-STALE
- **WHEN** no teste complementar dos callbacks reais de edição a resposta de PUT de A chega diante de outra abertura para B de ID distinto
- **THEN** A é a única escrita, B permanece aberta com sua identidade e rascunho antes e depois da releitura e a resposta não redireciona o foco. Esse teste não demonstra abertura concorrente por interação no navegador.

#### Scenario: Cancelamento direto de resultado inconclusivo
Scenario ID: AC-UNCERTAIN-CANCEL
- **WHEN** a pessoa cancela diretamente após 503 ou falha de transporte em criação, edição ou exclusão de recorrência, antes de escolher conferir
- **THEN** o foco retorna a destino utilizável da abertura, não há consulta implícita nem novo envio e a recuperação continua disponível por conferência explícita. Preservar também o caminho que confere antes de cancelar.

### Requirement: Identidade do acionador em Investimentos e Consórcios
Ao criar ou editar um investimento e ao editar um consórcio, o fechamento MUST devolver foco ao acionador sobrevivente da mesma operação e registro, sem reativar uma ação bloqueada.
Rule: BR-PORTFOLIO-ORIGIN
Decision: approved
Decisão delegada da Lead após o contraste de 11 casos por motor. Foco e permissão de ativar são independentes. A perda de foco ao final da recuperação só admite reparo após estabilização demonstrada.

#### Scenario: Criar ou editar investimento e fechar
Scenario ID: AC-ASSET-ORIGIN
- **WHEN** a pessoa cria um ativo ou edita o ativo pela carteira ou detalhe e cancela após recusa ou incerteza, ou confirma com GET imediato, retido ou 503
- **THEN** o exato acionador conectado recebe foco no fechamento e o mantém na releitura salvo outra escolha. Cancelar não consulta nem escreve, 422 permite correção, resultados incertos exigem conferência e a trava impede reabertura por clique, Enter e Espaço. Conferir e atualizar apenas por GET, preservando a identidade do histórico.

#### Scenario: Editar consórcio e fechar
Scenario ID: AC-CONSORTIUM-ORIGIN
- **WHEN** a edição é aberta por uma linha ou pelo detalhe e a pessoa cancela após recusa ou incerteza, ou confirma com GET imediato, retido ou 503
- **THEN** o botão Editar da abertura e do registro permanece conectado e focado desde o fechamento, respeitando escolha posterior. Cancelar não dispara consulta nem escrita e os estados bloqueados impedem reabrir por teclado ou ponteiro. Preservar o caminho de correção de 422, as travas por registro e a recuperação somente por GET.
- **AND** callbacks de uma abertura antiga da mesma cota, de outra cota ou de visita anterior não podem trocar o editor ou consumir a nova intenção.

#### Scenario: Recuperação explícita do ativo
Scenario ID: AC-ASSET-RECOVERY
- **WHEN** a ação de recuperação de Investimentos tinha foco, desaparece e a coleção e o histórico pertinente estabilizam
- **THEN** se a perda persistente foi demonstrada, devolver foco à origem válida da mesma intenção. Não transferir foco se mudou a escolha, origem, registro, painel, privacidade, modal ou visita. Uma leitura não repete a gravação.

#### Scenario: Recuperação explícita da cota
Scenario ID: AC-CONSORTIUM-RECOVERY
- **WHEN** a ação focada de conferir ou atualizar Consórcios desaparece e as leituras pertinentes estabilizam
- **THEN** se a perda persistente foi demonstrada, restaurar o controle da mesma cota apenas com identidade e contexto ainda válidos. Não roubar foco nem atravessar outra visita, seleção, painel, máscara ou modal. Não repetir escrita nem iniciar baixa.
- **AND** nos contrastes A→A, A→B e troca de visita, uma recuperação obsoleta não dispara GET, não consome a leitura atual e não captura o foco. A escolha vigente continua consultando apenas as fontes pertinentes.

### Requirement: Largura efetiva dos recibos e das abas de filtro
O recibo do extrato e os botões das abas de filtro MUST ter largura de pelo menos 44 CSS px nos dois regimes, sem depender do comprimento da tradução.
Rule: BR-LOCAL-TARGETS
Decision: approved
Decisão da Lead após a prova com a fonte do produto. O token define a altura mínima; ler o token não demonstra que a caixa atende ao mínimo de largura.

#### Scenario: Recibo da transação no extrato
Scenario ID: AC-RECEIPT-WIDTH
- **WHEN** a pessoa acessa uma transação no extrato em pt, es ou en, no claro ou escuro
- **THEN** Ver recibo pertence à transação correta, mede ao menos 44×39 em 1440 e 44×44 em 360 e 390×844, continua acionável e não introduz rolagem horizontal a 320. Conferir Editar e Excluir como controles.

#### Scenario: Filtros curtos em uso
Scenario ID: AC-FILTER-WIDTH
- **WHEN** uma lista ou detalhe renderiza abas de filtro, incluindo All de Parcelas em inglês com Geist
- **THEN** cada botão das abas tem pelo menos 44×39 em 1440 e 44×44 em 360 e 390×844, em ambos os temas e três idiomas. Preservar seleção, interação, agrupamento e reflow a 320. A garantia não modifica outros botões, campos ou chips.

#### Scenario: Frações e token de altura
Scenario ID: AC-TARGET-BOUNDARY
- **WHEN** a raiz padrão é 16 px e o token é 2.4375rem no desktop ou max(44px, 2.75rem) até 900 px
- **THEN** aceitar a fronteira exata e somente espaços irrelevantes de minificação. Rejeitar fração abaixo do mínimo em qualquer eixo, token trocado mesmo com caixa suficiente e raiz divergente. Preservar exigências locais mais fortes.

### Requirement: Controle local no extrato, cadastro e edição de conta e edição de cartão
Na mesma visita, o fechamento MUST devolver foco ao controle visível da operação e preservar a trava contra ativação duplicada sem capturar uma intenção posterior.
Rule: BR-LOCAL-ORIGIN
Decision: approved
A prova 1d8455f0 demonstrou foco persistente no título do extrato ou no documento após remoção do portal e releitura bem-sucedida. Em Contas, 5420fe8f e 30ffb115 satisfizeram separadamente as condições de POST e PUT da decisão delegada da Lead.

#### Scenario: Excluir transação do extrato de uma conta ativa
Scenario ID: AC-STATEMENT-DELETE
- **WHEN** o DELETE da transação é confirmado e o detalhe da mesma conta continua aberto
- **THEN** Nova transação local recebe foco já no fechamento e permanece visível e focada após o GET natural ou retido, ainda que a linha antiga exista durante a espera. Cancelar sem envio retorna a Excluir da própria transação, sem consulta ou escrita.

#### Scenario: Confirmar criação local de conta
Scenario ID: AC-ACCOUNT-CREATE
- **WHEN** o POST de conta pelo botão local Nova conta é confirmado, inclusive após corrigir um 422
- **THEN** Nova conta permanece conectada, visível e focada no fechamento e após GET natural ou retido. Não abrir nova criação sob trava. Cancelar antes do envio devolve foco sem gravar. Preservar a primeira conta e o lançamento global.

#### Scenario: Confirmar edição da conta
Scenario ID: AC-ACCOUNT-EDIT
- **WHEN** o PUT da conta selecionada é confirmado, inclusive após corrigir um 422 e mudar seu nome
- **THEN** Editar da mesma conta e abertura recebe foco já no fechamento e permanece visível sem rolagem manual, inclusive após GET natural ou retido. Cancelar preserva a origem sem escrita. Não alterar o saldo por editar somente o nome nem focar outra conta se a origem faltar.

#### Scenario: Confirmar a edição do cartão
Scenario ID: AC-CARD-EDIT
- **WHEN** a pessoa edita um cartão e confirma, inclusive após corrigir uma recusa 422
- **THEN** o mesmo botão Editar do cartão exato permanece conectado, visível e focado desde o fechamento até a estabilização da consulta natural ou retida, inclusive ao mudar o nome. A recusa preserva o rascunho e Cancelar devolve a origem sem escrita.

#### Scenario: Trava, foco escolhido e origem inválida
Scenario ID: AC-LOCAL-INTENT
- **WHEN** a origem está travada para nova ação ou chega uma conclusão de abertura anterior
- **THEN** Enter, Espaço e ponteiro não reabrem nem gravam sob trava. Não atravessar registro, visita, abertura, painel, máscara ou modal, nem sobrescrever escolha posterior. Preservar recuperação por leitura e Tentar novamente quando aplicável, sem focar outra linha ou expor o rascunho. Não mudar primeira conta, navegação nem lançamento global pelo atalho N.

### Requirement: Retorno após atualizar a lista de planos criados
A recuperação de uma criação confirmada MUST conservar um destino de teclado da mesma operação sem ativar outra criação ou repetir a gravação.
Rule: BR-PLAN-READBACK
Decision: approved
A prova de 1.4 cobre o retorno ao fechar o formulário. A escolha posterior de Atualizar lista retira outro botão focado e exige guarda própria.

#### Scenario: Recuperação focada por teclado ou ponteiro
Scenario ID: AC-PLAN-RETRY
- **WHEN** após POST confirmado e GET 503, a pessoa aciona Atualizar lista por teclado ou ponteiro e a ação focada é retirada
- **THEN** Novo plano recebe foco já na espera pelo GET explícito sob trava funcional e o conserva após sucesso. Nova falha devolve o foco à recuperação disponível da mesma operação. Cada tentativa consulta apenas por GET. Com total de 600 em duas parcelas, verificar um único POST, duas parcelas pendentes de 300 e saldos preservados.

#### Scenario: Recuperação sem intenção vigente
Scenario ID: AC-PLAN-RETRY-SCOPE
- **WHEN** a recuperação não tinha foco ou a pessoa escolheu outro destino, mudou de visita, abertura, seleção, painel ou privacidade
- **THEN** nenhuma leitura ou ação antiga desloca o foco, atravessa o modal, reabre o formulário ou libera outra tentativa de gravação. Preservar o comportamento de pagamentos, exclusão, edição e Consórcios.
