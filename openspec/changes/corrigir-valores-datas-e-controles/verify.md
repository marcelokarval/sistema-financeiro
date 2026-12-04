# Relatório de verificação — provas do autor e revisão independente

## Candidate

f8ad8867e0077b097e21f28479972d553f540308fbc60cfb625e952e18579daf

## Mandatory checks

- [x] structural
- [x] tests
- [x] review

## Overall Decision

- [x] PASS

## Evidence and outstanding gaps

**Escopo do veredito:** todos os critérios escritos 1.1–1.7 desta mudança, confrontados com as quatro specs, o plano e as provas do candidato original `ba80194a2b09499dc4af0b15228ae56c4756fab5b89ac21646a3eda6812bb7b0`. O parecer final da revisão independente foi encaminhado pela coordenação, que aceitou o parecer somente no escopo desta mudança. A autoria registrou a decisão, sem autorrevisão ou aceite do pedido mais amplo.

- Base e HEAD `668a781e2ef4c928a2221e62cc7cba3125fe005f`, branch `fix/resumo-transferencias`. Bundle efetivo de usuário, OpenSpec e bridge 2.0.0. O manifesto permaneceu idêntico em escopo: 37 arquivos rastreados alterados e 2 novos de implementação/testes, além dos artefatos da mudança. Os 60 untracked pré-existentes foram preservados.
- Bun 1.4.2: `typecheck --incremental false` (sem cache fora do sandbox), lint 0 erros / 18 avisos, gate AST, testes 698 passaram e 41 opt-in foram pulados, testes de scripts 72 passaram. `git diff --check` e `node --check` nos runners alterados passaram.
- Provas RED/GREEN por ID no plano e no JSON. Fixtures descartáveis da suíte normal foram executadas em UTC, America/Bahia e Pacific/Kiritimati (129/129 em cada fuso na rodada final), incluindo rotas POST/GET, renderização de datas com o formatador de produção, payload/PUT, carteira/detalhe e busca com reabertura controlada. Testes de componente e mensagens em PT/ES/EN não comprovam foco real nem leitura em voz.
- Histórico do executor autor: `test:sqlite` parou na configuração de loopback do bwrap; o autor não iniciou navegador, não desativou o isolamento e não usou base real. As provas posteriores de outro executor são registradas abaixo.
- Atualizado o contrato Quiet para busca, Parcelas, Mais, avisos, idiomas, Compras e notificações. Deltas validados; sincronização com specs principais e archive dependem de autorização futura.
- Na segunda rodada, o candidato `354df1e7…` foi recusado. A revisão em fonte incluiu os nomes do baseline fixo; o autor não executou a paridade no navegador nessa rodada. I6: tradução aceita; notificações futuras podem continuar não lidas por comparação com o timestamp atual, comportamento preexistente fora do escopo.

### Terceira rodada — 1.5/F6 e relógio de 1.1/F1

- `5d270af0f709125ac3ba30fbf6e1b8fb0a7edf0310f3917625e0f6f00589f1f2` foi recusado em F6. RED confirmado no PUT de notas: 0,30 na resposta versus 0,10 na conta. Mais quatro regressões falharam antes da correção (null com campos financeiros iguais, valor, tipo e conta).
- GREEN: PUT/GET iguais; nenhuma escrita na conta em edição não financeira, inclusive na presença de categoria legada. Alterações financeiras conciliam os dois lados no mesmo commit e retornam o saldo final. SQLite sintético comprova rollback nas duas contas e no lançamento após falha de escrita, além da rejeição por categoria.
- O teste dominical passa ao usar meio-dia civil no fuso do teste; nenhuma regra de produção ou asserção foi alterada nesta rodada.
- No encerramento da autoria, a tentativa local de `test:sqlite` ainda parava no bwrap (exit 1). A matriz local não substitui esse passo obrigatório do CI. O autor congelou o candidato e o encaminhou à revisão sem contornar o isolamento.


## Evidências posteriores encaminhadas pela coordenação

Os registros abaixo referem-se ao candidato original. A autoria incorporou ao registro canônico os resultados relatados pela coordenação, sem acesso direto aos registros de execução e sem reexecutá-los. O digest da seção Candidate foi recalculado após a higienização documental do pacote público; a árvore dos 39 caminhos de produto continua `18bb5656fd396cc00c78a5585b302df48a9db011`. A equivalência vincula as provas históricas aos mesmos bytes e modos de produto e não substitui a revisão independente do delta documental.

| Fonte | Escopo e resultado reportado |
| --- | --- |
| Revisão técnica independente — parecer da terceira rodada | Aceitou F6/1.5 e F1/1.1 no candidato congelado; revalidou os demais itens dentro do escopo do parecer. |
| Execução independente da suíte SQLite | Comando oficial `bun --no-env-file run test:sqlite`: 6/6 execuções, 60/60 testes, 438 expectativas, exit 0. É evidência da execução oficial isolada, não de uma execução do workflow GitHub Actions neste checkout. O passo obrigatório do CI permanece inalterado. |
| Revisão técnica independente — execução no Firefox | Firefox r1553: 17 cenários pareados × 3 larguras × 2 temas, 102/102, sem casos pulados, matriz PT. Mais quatro fluxos focados: candidato PT/ES/EN e baseline PT. O campo não seleciona resultado antigo na recarga; após a resposta, Enter abre Conta Reserva e o foco volta ao acionador. Aceite do DOM, teclado e foco para 1.6 e parte de 1.7, sem alegação de fala ou de matriz completa em ES/EN. |

### Cobertura e limites

- O plano de 1.6 pede prova localizada em PT/ES/EN e teclado/foco em navegador **quando disponível**. O de 1.7 pede contratos de render/harness nos três idiomas, incluindo nome, único X e navegação sem criação. O mandato também condiciona a prova em navegador à disponibilidade e pede que seus limites sejam discriminados. Eles não exigem expressamente uma matriz completa Chrome/PT-ES-EN nem teste de leitura em voz. O runner original e a folha histórica têm procedimento próprio em Chrome: a prova Firefox não comprova sua execução literal nem substitui eventual exigência de Chrome.
- **Pendências do pedido mais amplo, não requisitos mandatórios deste veredito:** Chrome 0/102 (matriz não executada) e fala real de leitor de tela não executada. O DOM verificou conteúdo/estado acessível, teclado e foco apenas nos recortes reportados. O requisito funcional de anunciar nome e posição permanece; não se declara que tecnologia assistiva o pronunciou. Não se amplia o aceite parcial de 1.7 para todos os controles em DOM real.

## Checkpoint de continuidade

- Escopo aprovado pelo mantenedor; checkout original `fix/resumo-transferencias`, base `668a781`, bundle efetivo de usuário `superpowers-bridge` 2.0.0. Tarefas 1.1–1.7 executadas pelo autor; aceite independente limitado aos pareceres citados. Candidato congelado; este checkpoint fica fora do fingerprint para não alterar os bytes revisados.
- A coordenação aceitou o parecer final da revisão independente para 1.1–1.7 no digest original, sem ampliar o escopo. Sequência de fechamento: executar `bridge_guard.py verify`, registrar a retrospectiva somente se esse check retornar sucesso, repetir `verify` e reler o estado da mudança. Sincronização, archive, commit, publicação e deploy não integram esta etapa.

