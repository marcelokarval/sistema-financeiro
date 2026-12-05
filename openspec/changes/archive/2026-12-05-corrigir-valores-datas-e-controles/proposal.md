# Proposal

## Why

As revisões localizaram valores e estados enganosos no Resumo, Contas e Parcelas, além de controles pouco claros na busca e no shell. A correção é delimitada ao escopo aprovado pelo mantenedor.

## What Changes

- F1: próximos vencimentos
- F2/F4: valores e atraso de Parcelas
- F3: mês de Contas
- F5: agenda das parcelas
- F6: categorias de transação
- F7/I1: resultados da busca
- I2/I3/I4/I5/I6: controles localizados

## Capabilities

### Modified Capabilities

- `robustez-api-datas-e-schema`
- `integridade-fluxos-financeiros`
- `interface-quiet-financial-os`
- `internacionalizacao-frontend`

## Impact

Rotas existentes, módulos da interface financeira e os respectivos testes e catálogos. Sem migração, dependências, publicação ou alterações de identidade visual.
