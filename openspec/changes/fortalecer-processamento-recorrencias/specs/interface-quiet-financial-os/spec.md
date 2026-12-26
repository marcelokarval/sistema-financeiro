## ADDED Requirements

### Requirement: Confirmar o processamento manual e conferir seu recibo sem repetir escrita
Rule: BR-REC-UX
Decision: approved
A ferramenta Recorrências MUST pedir confirmação após prévia somente leitura, distinguir lançamento, impedimento e atraso, e separar conferência GET de reenvio explícito da mesma intenção. Preservar BRL, pt/es/en, privacidade, foco, exclusão mútua e recuperação por GET da coleção no cadastro.

#### Scenario: Prévia, confirmação e nova intenção são ações diferentes
Scenario ID: AC-REC-UX-PREVIEW
- **WHEN** a pessoa abre o diálogo ou cancela a prévia de duas vencidas de uma série e depois abre e confirma deliberadamente
- **THEN** abertura/cancelamento só leem, ativação repetida emite um único POST, mostra a contagem e sinaliza que ainda há atraso; nova confirmação só pode usar nova prévia. Zero lançamentos não significa necessariamente zero pendências. Em máscara não expor valores, descrições ou resultado de outra abertura; manter foco utilizável em sucesso, vazio e recuperação.

#### Scenario: Resultado incerto e leitura da lista frustrada
Scenario ID: AC-REC-UX-RECOVER
- **WHEN** a resposta de uma confirmação se perde e, após conferir por chave, a leitura de lista falha ou há resposta antiga em voo
- **THEN** “Conferir processamento” usa apenas GET pela chave e distingue `404` de sucesso observado. Havendo recibo, falha de lista só oferece GET de atualização, não reenvio. Resposta obsoleta não publica sucesso nem desloca o foco de outra abertura. Após resposta certa, superfícies afetadas relêem sem perder filtros/seleção.

#### Scenario: Ausência de desfecho permite apenas retentativa deliberada da mesma intenção
Scenario ID: AC-REC-UX-RETRY
- **WHEN** a confirmação fica incerta, a pessoa fecha/reabre a ferramenta na sessão e a conferência ainda retorna `404`
- **THEN** só “Tentar novamente” envia o corpo originalmente confirmado; cliques concorrentes não emitem dois reenvios. Conferir, fechar, reabrir ou atualizar não dispara POST. Desfecho correspondente de processamento ou encerramento permite nova prévia por ação separada; `404`, erro ambíguo ou conflito não liberam novo UUID nem sinalizam sucesso. Rótulos, estados e foco permanecem distinguíveis em pt/es/en.

#### Scenario: Editar o cursor e limpar perda de vínculo sem lançar
Scenario ID: AC-REC-UX-EDIT
- **WHEN** 04 foi registrada, o cursor 11 está em pausa `[11,25)` já encerrada, e há perda de vínculo indicada com select vazio
- **THEN** lista, busca e resumo do editor exibem 25 sem variar com o fuso do navegador; o campo de edição de calendário representa 11. Salvar só descrição omite a data e o vínculo. A ação acessível de limpar envia `null` explícito, elimina o indicador após releitura e não lança; cancelar não limpa.

#### Scenario: Somente pausa legada pede data explícita para retomar
Scenario ID: AC-REC-UX-RESUME
- **WHEN** duas pausadas mostram o mesmo cursor e nenhuma próxima ocorrência, mas só a legada retorna `requiresResumeDate=true`
- **THEN** só para ela a ação de retomar pede data sem pré-preencher o cursor; sem data/cancelar não envia PUT, recusa preserva o diálogo e a série. Com sucesso, relê a coleção e não processa. A pausa conhecida envia a ativação deliberada sem `nextDate`; salvar apenas descrição não ativa nenhuma das duas.

#### Scenario: Processamento e CRUD têm exclusão mútua e recuperações distintas na sessão
Scenario ID: AC-REC-UX-MUTUAL-EXCLUSION
- **WHEN** duas ações da mesma SPA tentam iniciar confirmação e mutação CRUD em ambas as ordens, inclusive após fechar e remontar a ferramenta
- **THEN** a primeira ação reserva a sessão antes do envio e a outra não envia; resposta inconclusiva conserva exclusão até reconciliação da operação correspondente. Processamento confere pelo UUID e só sua recuperação explícita pode reenviar; CRUD confere registro pela coleção, sem repetir mutação automaticamente. Readback falho ou resposta obsoleta não libera a outra classe nem desloca foco. Resultado conclusivo permite nova ação deliberada; não executa ação enfileirada.

### Requirement: Período visual com meses distintos por origem
Rule: BR-REC-MIXED-VISUAL
Decision: approved
A apresentação que combina janelas de Bahia e da origem local MUST preservar os recortes das fontes e apresentar sua união sem omitir nem repetir chaves/eventos; o rótulo MUST refletir o intervalo efetivo. A grade conserva navegação por mês e a seleção deliberada. A apresentação não redefine elegibilidade nem a convenção dos dados comuns.

#### Scenario: Bahia ainda está em janeiro e o host ou navegador já está em fevereiro
Scenario ID: AC-REC-MIXED-VISUAL
- **WHEN** a primeira abertura, a ação Hoje ou uma escolha manual de outro mês encontra a última ocorrência de janeiro em Bahia e linhas de controle da janela local de fevereiro
- **THEN** o agregado e a agenda incluem uma vez cada evento elegível de janeiro e fevereiro; seus rótulos mostram o intervalo efetivo, e o título da grade identifica só o mês mostrado. Abertura/Hoje alcançam a primeira referência da união; a outra ponta continua acessível pela navegação. Trocar o mês explicitamente e reler não perde a seleção; uma consulta tardia não reposiciona a grade. Sem divergência de mês o comportamento Quiet permanece. Nenhuma consulta lança.

#### Scenario: Próximo pagamento, grupos e totais usam o recorte da origem
Scenario ID: AC-REC-AGENDA-SUMMARIES
- **WHEN** o snapshot tem domingo 31/01 em Bahia e segunda 01/02 no relógio local, com despesas das duas origens em ambas as bordas
- **THEN** Calendário aponta a menor chave civil elegível com despesa, contando cada evento e montante uma vez; Vencimentos usa a semana e mês da origem, inclui atrasos nos agregados existentes e exclui atrasos do grupo visual do mês. Datas, intervalos e nomes acessíveis em PT/ES/EN não variam só por trocar o fuso do navegador. Controle de referências iguais conserva totais e rótulo simples.

No contraste do grupo “Este mês”, os quatro itens somam 155 e o nome acessível identifica janeiro/Bahia e fevereiro/local em PT/ES/EN, não apenas “Este mês”.
