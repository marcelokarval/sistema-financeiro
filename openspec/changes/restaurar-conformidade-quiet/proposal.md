## Why

A implementação Quiet passou pela jornada de produto, mas as verificações históricas de idioma ficaram incompatíveis com ela. Além disso, três componentes antes dentro do limite cruzaram 500 linhas. A equipe precisa de uma prova reproduzível dos dois requisitos vigentes.

## What Changes

- From: 15 interrupções, referências misturadas com o candidato e cobertura multilíngue parcial.
- To: execução manual isolada, controles históricos e cenários atuais separados, rastreabilidade por célula, falha explícita para ausência de prova ou divergência.
- Reason: o número de processos concluídos não prova cobertura do contrato.
- Impact: QA e manutenção dos quinze programas e da documentação de execução.

- From: 559, 503 e 571 linhas AST em busca, recibos e recorrências.
- To: extrair responsabilidades mantendo comportamento e provar ausência de arquivos novos acima do limite.
- Reason: avisos não impedem o sucesso do comando atual.
- Impact: composição interna e testes; sem alteração de regra econômica.

- From: em Contas e Parcelas a releitura da gravação pode substituir o foco de retorno pelo título da tela. A fixture de transferência perde o rascunho ao cancelar.
- To: retornar ao controle sobrevivente ainda com a ação bloqueada quando a releitura o exigir. Recuperar a transferência cancelada apenas na mesma visita e origem válida, condicionada à prova em produto.
- Reason: restaurar a continuidade de teclado e preservar a intenção da pessoa, sem repetir uma gravação.
- Impact: controle local de estado e foco nas duas visões, provas de sucesso, incerteza e privacidade.

- From: após recusa em Consórcios o segundo clique atinge a sobreposição e perde o foco; ao excluir orçamento ou recorrência, o foco termina em contêineres sem ação.
- To: proteger o foco do anúncio durante o envio e devolver o foco a Novo limite ou Nova transação recorrente após exclusão. Distinguir trava de escrita, resposta de leitura obsoleta e confirmação tardia entre aberturas.
- Reason: manter continuidade de teclado e identidade sem liberar reenvio.
- Impact: alterações delimitadas em diálogos pendentes, orçamento mensal e recorrências; revalidar consumidores e extrações afetadas.

- From: a trava da origem pode desviar o foco após fechar o editor de ativo ou de consórcio e durante a recuperação.
- To: preservar a origem exata, bloqueada para ativação, e recuperar seu foco quando a perda persistente ao remover uma ação de conferência focada for comprovada.
- Reason: preservar a identidade da operação sem abrir uma nova intenção nem sobrescrever a escolha de foco da pessoa.
- Impact: duas visões e seus testes; contagens separadas de escrita, leitura da coleção e consultas do detalhe.

- From: a recuperação da exclusão do mês anterior só é apresentada quando a data civil volta a esse período. Selecioná-lo no cadastro deixa Criar aparentemente disponível, mas sem efeito.
- To: identificar o impedimento do destino por mês e ano, proteger Criar e o envio real e oferecer a leitura pertinente sem impedir troca de período ou cancelamento.
- Reason: permitir que a pessoa resolva a pendência sem alterar o relógio nem lançar um novo limite por engano.
- Impact: 1.6 r2/5, editor mensal, tracker, testes e mensagens estritamente pertinentes em pt/es/en, com prova adicional por 2.7 e 3.1.

- From: o recibo do extrato e as abas curtas podem ter menos de 44 px de largura no desktop. Após excluir uma transação ou editar um cartão, o foco pode ficar no título ou no documento. A recuperação da criação de plano pode retirar o botão focado.
- To: garantir largura local, focar o controle sobrevivente da operação ainda sob trava e preservar a continuidade após escolha explícita de recuperação. Em cadastro e edição de conta, aplicar a decisão por método conforme o contraste nativo de F6.
- Reason: o token de altura não garante largura, e o retorno antes da consulta não prova foco após a retirada da ação.
- Impact: Contas, Cartões, filtros compartilhados, recuperação da criação em Parcelas, regressões e cobertura documentada. Não mudar tema ou comportamento econômico.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `internacionalizacao-frontend`: explicitar a prova dos dois requisitos existentes nos cenários de aceitação, mantendo o texto normativo e as exigências anteriores.
- `interface-quiet-financial-os`: detalhar retorno de foco e isolamento do rascunho para Conta, lançamento, transferência e criação de plano; proteger pendência em Consórcios e orçamento, retorno após excluir orçamento ou recorrência, concorrência e recuperação de recorrências e origem de criação/edição de Investimentos e edição de Consórcios. F6 inclui largura de recibo e abas, retorno no extrato e em Cartões, decisão por método em Contas e recuperação explícita de Novo plano.

## Impact

Harnesses manuais do frontend, componentes financeiros, testes de regressão, README, contrato visual e referência de cobertura. Sem mudança de APIs, banco, gates, dependências ou CI.
