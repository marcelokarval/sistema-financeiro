## Context

[Decisão e entrada](brainstorm.md). Os relatórios de `.tmp/idiomas-r15-base/` identificam uma pré-condição de hash, um bundle inválido e treze falhas em browser. O resultado 503/503 das suítes focadas e o AST sem erros não cobrem essas pendências. O desenho foi aprovado pela Lead sob delegação de Marcelo.

## Goals / Non-Goals

**Goals:** reproduzir as comparações sem misturar versões, verificar os casos nas 18 células reais por runner e eliminar as três ultrapassagens de tamanho, mantendo os fluxos financeiros.

**Non-Goals:** mudar pagamentos, Insights, navegação, limites ou status de CI; dispensar requisitos, sincronizar specs principais ou modificar o histórico.

## Decisions

### F1 — controles e candidato

Usar um supervisor local com allowlist explícita e sem instalação. Controle histórico PT com os programas e fontes coerentes do commit de entrada, preservando os blobs e hashes fixados internamente. Candidato com os programas correntes, módulos reais, transporte sintético, catálogos, CSS e limites de origem. `quiet-journey` permanece separado sobre Next e SQLite. Nunca supor que um valor localizado seja válido como dado de entrada em todos os idiomas. A versão de referência não precisa conhecer a UI nova. Comparar invariantes de intenção, payload, efeitos, foco e identidade, mapeando diferenças aprovadas por caso. Asserções novas não substituem cenários históricos. Rejeitar execução parcial, duplicada, divergência aberta, erro de página, mensagem ausente e salto. Testar o verificador com resultados negativos e positivos.

Um sandbox novo por execução, `bwrap`, `--clearenv`, PID, rede e IPC privados, insumos somente leitura, tmpfs, `CI=1`, `QUIET_QA_SCRATCH`, sem Git, credenciais, DB ou HOME pessoal no sandbox. Uma sessão Playwright CLI nomeada, snapshot, readback e fechamento em finally; limite do supervisor maior que os limites internos. Build e stands reais em série sob responsabilidade da coordenação, em loopback, apenas SQLite sintético. Cada frente de QA usa só suas entradas congeladas e o suporte já aceito. Não escanear arquivos de outra frente em escrita nem como fontes Tailwind.

### F2 — limites por responsabilidade

Mover a consulta e validação das dez coleções para `global-search-sources.ts`, a composição de texto puro para `receipt-fields.ts` e o painel de apresentação para `recurring-panel.tsx`. Preservar exports existentes. Foco, operações assíncronas, máscara e efeitos continuam com os donos atuais. Conferir o conjunto pelo `scanFrontend` existente e impedir prova vazia ou transferência do excesso para arquivos novos. Não exigir persistência dos avisos de contas, investimentos e caixinhas.

### F3 — retorno de foco e controle do rascunho

A ampliação autorizada não muda `BR-SIZE` nem a prova de `BR-COVERAGE`. Em Contas e Parcelas, horários diferentes do POST/DELETE, do evento de desmontagem do portal e do GET expõem o intervalo em que o acionador natural ainda está bloqueado. O retorno deve focar o nó correto da mesma abertura já no fechamento, mesmo com GET pendente. No sucesso de exclusão que remove a origem, preferir Nova conta. Para criação de plano, Novo plano. Em lançamento e transferência, o próprio acionador se sobreviver. Preservar a recuperação em falha de consulta e os fluxos de lançamento global. Um botão temporariamente limitado precisa continuar impedindo qualquer ativação por teclado ou ponteiro. Nunca usar foco tardio incondicional após o GET.

O rascunho de transferência só pode ser recuperado em memória local efêmera, da mesma visita, escopo, origem e idioma válidos, com contas selecionadas ainda elegíveis e sem vazamento por máscara. Invalidar em saída, troca de contexto, proteção por privacidade ou sucesso. Cancelamento antes do envio é diferente de recusa ou de resultado inconclusivo: não reapresentar como novo um envio incerto. Preservar conferência, recuperação por GET e os efeitos da operação original. O ponto de prova é abrir, preencher, cancelar sem escrita, reabrir, confirmar e reabrir limpo. Nenhum preenchimento deve provocar envio.

### Decisão de cobertura por breakpoint

Na origem, o controle de dimensões aplicava o mesmo limiar a todas as larguras. A regra móvel 17 protege alvos mínimos de 44×44. O desktop Quiet aprovado tem token de 39 px de altura; não ajustar a aparência para atender ao teste da apresentação anterior. A Lead decidiu validar separadamente o token e os retângulos reais, com largura mínima de 44 em ambos os regimes. [Plano](plan.md) registra os contrastes e a divisão da cobertura. Preservar a comparação anterior como histórico e os requisitos mais estritos de outros controles.

### F4 — foco dentro e depois do diálogo

O primeiro clique após 422 em Consórcios troca o alerta pelo anúncio de gravação. O diálogo encolhe e o segundo pressionamento pode atingir a sobreposição. A trava de fechamento já existe, mas não impede perda de foco pelo ponteiro. O editor delega pendência e conteúdo modal a `FinanceFormDialogShell`; o controle do evento externo e o anúncio pertencem à casca. Restringir qualquer intervenção comum ao intervalo pendente, sem manipular foco globalmente, mudar layout ou impedir fechamento normal. Um único autor de casca e regressão de todos os consumidores, inclusive clique externo, Escape, teclado e cancelamento. No orçamento, a confirmação própria precisa manter foco interno quando seus botões ficam desabilitados.

Nas exclusões confirmadas, Novo limite e Nova transação recorrente devem existir e receber foco no fechamento, mesmo com a lista em atualização. Distinguir capacidade de receber foco da permissão de ativar a ação. Não criar nova oportunidade de cadastro em recuperação, exibir linhas ou dados indevidos nem transferir a intenção para outra abertura. Falha do GET preserva somente recuperação por leitura. As correções de recorrências sucedem a extração aceita em 1.2; provar de novo tamanho e comportamento, sem atribuir a falha à extração ou estender o parecer antigo.

### F4 — fronteira da prova de concorrência

No navegador, o PUT de A bloqueia Escape e abertura de B. Provar também um GET obsoleto resolvido com B legitimamente aberta, preservando sua identidade, campos e foco. No teste complementar, usar callbacks reais e registros distintos para entregar a confirmação tardia do PUT de A diante de B. São três resultados independentes, sem alegar reprodução literal no browser da corrida antes permitida. Cancelar diretamente após 503/transporte conserva a exigência de conferência, sem GET implícito ou repetição da operação. Manter também a rota que confere antes de cancelar.

### F5 — acionador da operação e fim da recuperação

Criação de investimento, edição pela carteira ou detalhe e edição de consórcio pela lista ou detalhe conservam a identidade do acionador da abertura. Não substituir o Editar da linha pelo botão global, pelo primeiro registro nem por um título. Enquanto o acionador está bloqueado, distinguir navegação e foco de permissão de ativação. Evitar uma abertura mesmo com teclado, ponteiro ou callback antigo. Conservar o 422 corrigível e o Cancelar normal; na incerteza ou confirmação seguida de erro, a continuação é somente por leitura explícita. Em Consórcios respeitar a trava por pai, sem alterar pagamentos.

No fim da recuperação, observar qual controle tinha foco ao ser removido, a conclusão das leituras da coleção e do detalhe, o estado final da interface e a estabilidade da origem. Somente diante de perda persistente comprovada, restaurar o acionador da mesma operação se ainda válido. É proibido fazer isso em resposta a todo GET, roubar foco após escolha manual ou cruzar painel, registro, visita ou proteção de privacidade. Não confundir a abertura concorrente de outro registro com uma nova tentativa da mesma escrita. O revisor precisa de controles de sucesso, recusa, incerteza, falha de leitura e troca de contexto nos dois motores.

### 1.9 — identidade da edição de consórcio

A sonda restrita à visão aumentou o tamanho de 496 para 554 linhas AST. Para conter o escopo e preservar o teto, a Lead autorizou um hook em `consortium-editor.tsx`, invocado pela visão em todas as renderizações. Sua responsabilidade se limita à identidade, guarda e foco da edição e da recuperação. O portal pode desmontar sem perder a origem; a visão continua dona das ações por pai e das leituras e gravações. A mesma cota e o mesmo status não tornam duas operações intercambiáveis. Uma nova visita ou abertura invalida callbacks anteriores, inclusive após a retirada do botão de conferência. Não mover exclusões ou pagamentos para o hook.

### 1.6 r2/5 — recuperar uma exclusão pelo período de destino

O período civil determina a lista mensal. Na criação, a chave de destino é o par ano e mês escolhido no editor. Consultar ali a ação da exclusão anterior desse período sem atribuir seu estado ao novo cadastro. Reutilizar a distinção já existente entre resultado inconclusivo e falha de leitura após confirmação. A ação de recuperação é uma escolha explícita, sem GET na seleção ou no cancelamento. Exibir a razão e o período no idioma ativo, sem expor dados sob máscara. O bloqueio de destino impede Criar e a submissão efetiva, mas não deve ser confundido com uma gravação do próprio formulário que exige a trava completa.

Enquanto a consulta anterior está pendente, permitir mudar o destino e cancelar. Ao concluir, atualizar somente a ação da origem: não dominar outra abertura, alterar o rascunho ou a lista do mês civil, roubar foco nem liberar outro período. Dar tratamento distinto ao mesmo mês de outro ano. Manter o fluxo de edição, cálculos e payloads; não acrescentar guarda por categoria ou histórico navegável. Preservar r1 e trabalhar apenas nos arquivos reservados sob 1.6 após encerramento da escrita de Investimentos.

### F6 — alvos curtos e recuperação contextual

No extrato de conta ativa, após excluir uma transação, a linha que desaparece não é uma origem válida. Usar Nova transação, distinguindo a exclusão da própria conta, que retorna a Nova conta. O acionador Editar do cartão pertence à abertura e ao registro, inclusive quando o nome muda. Não buscar por rótulo antigo ou pela posição. Manter o nó focável sob trava sem permitir reativação por evento ou callback. Preservar o caminho Tentar novamente se a origem estiver indisponível. Tratar separadamente os resultados de POST e PUT de conta, com Cancelar como controle, rejeição 422 seguida de correção e GET natural e retido. Comparar foco ao fechar, antes da liberação e após estabilização; exigir origem conectada, visível e válida na mesma visita, sem assumir identidade pelo texto.

Nas abas de `QuietFilters` e no botão de recibo da linha, a largura precisa de garantia própria. A regra nova não é a altura histórica de 44 no desktop. A largura de All mudou de 43,5 na fixture para aproximadamente 40,95 no build com Geist. Medir em ambos. Na comparação do token, ignorar somente espaços irrelevantes da minificação; validar a raiz e as caixas separadamente. Verificar reflow a 320 e as telas consumidoras. Deixar intactos seletores globais, tema, controles fora desse conjunto e os mínimos mais fortes do calendário.

Quando a recuperação focada da criação de plano sai do DOM, transferir o foco para Novo plano ainda bloqueado. Se a consulta falhar outra vez, devolver à recuperação correspondente só se a intenção ainda estiver vigente e não houve escolha posterior. Um hook no editor do plano, chamado pela visão, pode acompanhar esse ciclo além da desmontagem. Apenas se indispensável, permitir ao produtor de feedback de obrigações passar uma referência ou callback opcional para essa criação. Não mover o estado de gravação, consultas, pagamentos ou exclusões nem mudar o feedback global. Provar com teclado e ponteiro, não repetir POST e conferir as parcelas e saldos.

Condição de Contas satisfeita em ambos os motores, por método. POST de conta 422→201 e PUT de conta 422→200 deixaram foco no título após GET 200 natural e retido, inclusive após duas estabilizações (`tx-origin/evidence-account.sha256`, 5420fe8f). Nova conta local seguia visível. Editar da mesma conta continuava utilizável, confirmado por rolagem voluntária posterior à falha, reabertura com o nome atualizado e saldo 4500 e Cancelar sem chamadas adicionais (30ffb115). Portanto os dois métodos requerem retorno automático desde o fechamento; a rolagem manual é diagnóstico, não parte do aceite.

## Risks / Trade-offs

O uso de oráculos próprios por idioma evita que uma regressão de tradução passe por ler o mesmo texto que a UI. Custa mais que trocar strings. Uma resposta 422 que recusa a escrita difere de 503, 202 ou transporte inconclusivo: testar a trava e a conferência, sem reenviar. A comparação de gráficos aguarda montagem completa e verifica identidades e conteúdo acessível antes, sob máscara e após restauração. Um elemento fora do viewport exige comparar o clique real com a fixture, sem `force`.

## Migration Plan

Conferir a entrada e o comportamento de Cancelar no produto. Preparar validação e extrações em reservas disjuntas, aprovar as duas, congelar produto e suporte. Preservar as evidências dos 358 insumos iniciais e aguardar a liberação dos consumidores antes da escrita de produto, independentemente da aprovação dos testes bloqueados. Corrigir 1.3/1.4 e obter pareceres novos antes de congelar os insumos sucessores e retomar os autores afetados. Revisar cada frente e repetir os 15 programas e a jornada integrada no conjunto completo. Registrar diff sobre R15 e índices do novo candidato incluindo arquivos não rastreados. Não há migração de dados.

Os reparos 1.3 a 1.9 usam sucessivamente `product-inputs`, com uma liberação por autor. A ordem preferida é Contas, Parcelas, casca, orçamento, recorrências, Investimentos e Consórcios. As duas últimas visões consomem o comportamento de diálogo congelado após 1.5; testar a casca de forma autônoma antes das correções de retorno nos consumidores. Não exigir aprovação dos programas consumidores para corrigir as causas. Após fechar escritas, usar build sintético único com leituras segregadas por motor e caso para provas dos reparos; não consumir um candidato ainda em edição. Revalidar os consumidores da casca e os caminhos de 1.2 modificados antes de aceitar os novos bytes.

F6 começa após liberação dos consumidores do índice 110e34f9. Todas as escritas de produto usam `product-inputs` em série. O teste de Contas e Cartões passa de um autor ao outro com hash explícito e sem leitores concorrentes desse teste. Congelar o conjunto de produto antes do reaceite em Chrome e Firefox e recongelar os insumos das matrizes; a evidência parcial não cobre o candidato novo. Regressões dos consumidores de filtros e de obrigações integram 3.1 mesmo nos domínios já aceitos.

## Open Questions

Não há escolha de negócio em aberto. A prova da regressão em lançamento e transferência é pré-condição de 1.3 nesses fluxos. Coordenação confere as evidências e reproduz pontualmente os achados, sem substituir os autores. Se o erro for do produto fora da ampliação autorizada, preservar prova, cenário e controle, interromper os consumidores e devolver à Lead para decisão. O histórico de R15 só qualifica a entrada.
