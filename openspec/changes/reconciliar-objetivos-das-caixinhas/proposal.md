## Why

Uma Caixinha que atingiu R$ 100 continua marcada como alcançada após a pessoa elevar o objetivo para R$ 200. Caixinhas e Resumo mostram o faltante, mas a marca anterior bloqueia o aporte. A pessoa precisa continuar poupando no mesmo registro sem perder saldo nem o reconhecimento de um objetivo já alcançado.

## What Changes

- Caixinhas e Central de Metas passam a exibir a situação do objetivo vigente. A API usa a mesma regra para aceitar ou recusar um aporte, inclusive com dados antigos divergentes. A edição do objetivo preserva saldo e identidade. Campos e rotas se mantêm; PUT explícito contraditório deixa de ser aceito.
- Uma Caixinha ainda aberta não mostra 100% nem faltante zero por arredondamento. A apresentação não muda quantias persistidas, e os agregados de outras famílias continuam usando as bases atuais.
- “Meta Conquistada” passa a representar um único marco durável da base, separado da situação atual. O upgrade preserva o que a aplicação anterior reconhecia quando demonstrável, sem criar data inexistente. A data de um marco novo é registrada na transação que o gerou, não calculada a cada leitura.

## Capabilities

### New Capabilities

- `conquista-historica-de-caixinhas`: marcador persistente, compatibilidade legada e consumo pela conquista no Resumo.

### Modified Capabilities

- `robustez-api-datas-e-schema`: estado vigente em leitura/escrita de Caixinhas e contrato de aporte atômico preservado.
- `acessibilidade-validacoes-e-fluxos`: substitui o critério antigo do requisito #15, preservando a ocultação para uma meta realmente alcançada.
- `interface-quiet-financial-os`: situação, precisão e releitura da mesma Caixinha em sua carteira e na Central de Metas, sem alterar orçamentos, investimentos ou a composição do Resumo.

## Impact

`/api/savings`, `/api/savings/deposit`, `/api/goals-dashboard`, item `meta-conquistada` de `/api/achievements`, lista/detalhe de Caixinhas e Central de Metas. Reutiliza o SQLite/Prisma existentes; o marco requer provisionamento aditivo, não um servidor novo. Sem débitos, lançamentos, conversão cambial, mudança em patrimônio por mera edição, nova rota, restyling, histórico de versões de objetivos ou sincronização das specs principais nesta etapa. Detalhes e alvos de documentação futura em [design.md](design.md).
