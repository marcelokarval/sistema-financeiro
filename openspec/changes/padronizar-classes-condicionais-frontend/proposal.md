## Why

Remover as seis exceções restantes ao padrão. [Issue #11](https://github.com/marcelokarval/sistema-financeiro/issues/11).

## What Changes

- Compor as seis variantes com `cn()`, mantendo classes renderizadas e semântica.
- Zerar o baseline vigente, sem mudar detector ou referência histórica.
- Reconciliar inventário e contratos vigentes.

## Capabilities

### Modified Capabilities

- `arquitetura-componentes-frontend`: gate vigente sem exceções de classe condicional.
- `internacionalizacao-frontend`: internacionalização preserva zero exceções, inclusive no cenário de percentuais localizados.
- `automacao-ci-e-governanca`: distinguir a contagem histórica de avisos da medição da issue, sem introduzir limite.

## Impact

Cinco componentes, um teste, baseline e documentação. Sem mudança de lógica ou dados financeiros.
