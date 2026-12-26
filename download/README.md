# Arquivos gerados

## FinanceApp Quiet — produto Next.js, 14/12/2026

Estas capturas são da aplicação local com a massa sintética de [`prisma/seed.ts`](../prisma/seed.ts) em SQLite isolado. O [desenho e sua matriz](../openspec/changes/implementar-financeapp-quiet/design.md) descrevem as diferenças para o HTML. O [procedimento de jornada](../docs/reference/frontend-componentization-coverage.md#verificação-manual-com-playwright-cli) cobre busca, Voltar, agenda e privacidade. A indicação de tempo real indisponível é esperada no ensaio sem o serviço auxiliar.

### Nove destinos — Chrome, 1440 × 900, escuro

[Resumo](qa-quiet-prod/chrome-pt-dark-1440-dashboard.png) · [Contas](qa-quiet-prod/chrome-pt-dark-1440-accounts.png) · [Cartões](qa-quiet-prod/chrome-pt-dark-1440-cards.png) · [Compras](qa-quiet-prod/chrome-pt-dark-1440-purchases.png) · [Categorias](qa-quiet-prod/chrome-pt-dark-1440-categories.png) · [Investimentos](qa-quiet-prod/chrome-pt-dark-1440-investments.png) · [Parcelas](qa-quiet-prod/chrome-pt-dark-1440-installments.png) · [Consórcios](qa-quiet-prod/chrome-pt-dark-1440-consortiums.png) · [Caixinhas](qa-quiet-prod/chrome-pt-dark-1440-savings.png)

### Composição e ações

- Claro: [Resumo](qa-quiet-prod/chrome-pt-light-1440-dashboard.png) e [Compras](qa-quiet-prod/chrome-pt-light-1440-purchases.png) em desktop; [Resumo no Firefox, 390 px](qa-quiet-prod/firefox-pt-light-390-dashboard.png).
- 320 px: [Compras](qa-quiet-prod/chrome-pt-dark-320-purchases.png), [Nova compra](qa-quiet-prod/chrome-new-320.png), [Mais](qa-quiet-prod/chrome-more.png) e [Consórcios no Firefox](qa-quiet-prod/firefox-pt-dark-320-consortiums.png).
- Prévia de [transferência](qa-quiet-prod/chrome-transfer.png), [aporte na meta](qa-quiet-prod/chrome-goal-390.png) e baixas de [plano](qa-quiet-prod/chrome-parcelas-confirm.png) e [consórcio](qa-quiet-prod/chrome-consorcios-confirm.png).
- [Gravação confirmada e atualização pendente](qa-quiet-prod/chrome-readback.png): o navegador simulou a falha de leitura após cadastro real na base de teste. Atualizar a lista apenas consulta os registros.

O conjunto de 21 imagens é uma amostra em português. A matriz automatizada percorreu 9 destinos × 4 larguras (320, 360, 390 e 1440) × 2 temas × 3 idiomas × 2 navegadores, verificando título único, ações no viewport e ausência de rolagem horizontal da página. Capturas não substituem as verificações de interação e persistência.

## Quiet Financial OS — matriz histórica de QA visual

Capturas geradas com dados sintéticos em base SQLite temporária isolada (`/tmp/quiet-visual-qa.db`, removida após o ensaio), sem uso da base local de desenvolvimento (`db/custom.db`). Cobrem todos os **9 destinos** após as entregas finais de Wave 1 (`#34` e `#36`), validados também em `1440×900` (dark/light), `390×844` (dark/light) e `360×800` (dark/light) com `0` overflow horizontal, `0` erros de console, `0` page errors e `0` respostas HTTP 5xx.

| Destino | Viewport | Tema | Captura |
| --- | --- | --- | --- |
| `dashboard` (Resumo) | `1440×900` | `dark` | [Resumo, desktop escuro](<qa-quiet-resumo-1440-dark.png>) |
| `dashboard` (Resumo) | `1440×900` | `light` | [Resumo, desktop claro](<qa-quiet-resumo-1440-light.png>) |
| `accounts` (Contas) | `1440×900` | `dark` | [Contas, desktop escuro](<qa-quiet-contas-1440-dark.png>) |
| `cards` (Cartões) | `1440×900` | `light` | [Cartões, desktop claro](<qa-quiet-cartoes-1440-light.png>) |
| `purchases` (Compras) | `390×844` | `dark` | [Compras, celular escuro](<qa-quiet-compras-390-dark.png>) |
| `categories` (Categorias) | `1440×900` | `dark` | [Categorias, desktop escuro](<qa-quiet-categorias-1440-dark.png>) |
| `investments` (Investimentos) | `1440×900` | `light` | [Investimentos, desktop claro](<qa-quiet-investimentos-1440-light.png>) |
| `installments` (Parcelas) | `390×844` | `light` | [Parcelas, celular claro](<qa-quiet-parcelas-390-light.png>) |
| `consortiums` (Consórcios) | `390×844` | `light` | [Consórcios, celular claro](<qa-quiet-consorcios-390-light.png>) |
| `savings` (Caixinhas) | `390×844` | `dark` | [Caixinhas, celular escuro](<qa-quiet-caixinhas-390-dark.png>) |

A cobertura e os limites do ensaio estão no [plano da mudança](<../openspec/changes/archive/2026-11-23-recriar-interface-quiet-financial-os/plan.md>). Os PNGs não integram o manifesto nem o digest do candidato de empacotamento final.
