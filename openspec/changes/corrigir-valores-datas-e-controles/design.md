# Design

## Context

Checkout `668a781` e regras vigentes; decisões e limites em [brainstorm.md](brainstorm.md).

## Goals / Non-Goals

Corrigir F1–F7/I1–I6 (incluindo Fechar busca). Preservar dados históricos, widgets de previsão, principal, identidade visual, filtros não afetados, contrato inclusivo e operações atuais.

## Decisions

- Restringir o tipo na consulta de vencimentos; não filtrar cadastro nem projeções.
- Parcelas: agrupar por plano/status no banco para saldo; contar atrasos com estado aberto e limite civil exclusivo. Detalhe entrega filhos ordenados, resumo e marcador de atraso independente do estado persistido. O rótulo de atraso para planos em aberto aplica a mesma métrica na carteira e no detalhe. Conservar ordem, relações e contrato 404.
- Contas: formatar primeiro e último dias usando campos locais; parcelas novas: deslocar do dia-base e limitar ao tamanho do mês-alvo. A entrada aparada em data pura ou meia-noite UTC segue o calendário UTC na geração e na exibição; os demais instantes seguem operações locais.
- Categorias: alteração de tipo limpa seleção incompatível; API valida o tipo efetivo na mesma transação e antes de alterar saldos. O editor omite categoria não editada; vínculo legado não aparece como opção válida e não é revalidado num PUT sem alteração de tipo/categoria. Limpeza explícita e reassociação continuam disponíveis. O PUT só concilia saldos quando os valores efetivos de tipo, conta ou valor mudam; quando concilia, as duas pontas são atualizadas antes de carregar a relação da conta na resposta, na mesma transação.
- Acessibilidade: resultados permanecem botões na ordem Tab; anúncio de estado vive no diálogo e espelha a seleção do teclado. Lista, contagem e seleção leem a mesma coleção disponível; carga da abertura invalida resultados antigos. Rótulos vêm dos catálogos.

## Risks / Trade-offs

Somas por estado evitam estimativas; nenhum filho da coleção. Datas de hoje não são atraso. Sem leitura de banco real ou regressão com ambiente vivo. QA de navegador e SQLite opt-in dependem de isolamento realmente disponível. A coordenação encaminha a revisão independente.
