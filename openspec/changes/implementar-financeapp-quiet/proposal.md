## Why

Quem consulta uma obrigação precisa chegar ao registro certo, entender o recorte do número e prever o efeito de gravar. Hoje a navegação perde contexto e há totais com bases diferentes apresentados como equivalentes. O desenho aprovado organiza o produto por essas decisões.

## What Changes

- From: cabeçalhos repetidos, navegação parcial e privacidade do Resumo.
- To: uma hierarquia responsiva, busca ampliada, retorno contextual, privacidade transversal e ferramentas sob demanda.
- Reason: reduzir passos e exposição de valores.
- Impact: nove telas, portais e saídas de dados.

- From: vencimento sem pai, extrato sem recorte, operações sem prévia e edição unilateral de transferência.
- To: identificação explícita, filtros e métricas reconciliados, prévias com efeito real e proteção da ponta no PUT/DELETE genérico.
- Reason: não induzir uma baixa, alteração ou interpretação errada.
- Impact: projeções aditivas e recusa explícita da mutação insegura; sem alterar schema, associação histórica ou fórmulas financeiras.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `interface-quiet-financial-os`: apresentação e navegação por tarefa, busca e ações dos nove destinos.
- `integridade-fluxos-financeiros`: identificação da agenda, proteção de transferências e vínculos no fluxo de categorias.
- `acessibilidade-validacoes-e-fluxos`: alinhar a edição de notas à proteção da ponta de transferência no desenho aprovado.
- `estabilidade-privacidade-resumo-e-cartoes`: substituir a exigência de manter gráficos sensíveis montados sob a máscara pela remoção e restauração explícitas previstas no desenho, mantendo a proteção do conteúdo acessível.

## Impact

App Router, Zustand, primitivas e telas financeiras, rotas Prisma selecionadas, catálogos pt/es/en, testes e documentação visual. As regras de apresentação estão no delta de interface; as proteções de escrita e as projeções, no delta de integridade. Reaproveitar as dependências instaladas e o SQLite isolado para a prova.
