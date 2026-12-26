## MODIFIED Requirements

### Requirement: Propagação integral de Ocultar valores nos sub-widgets do Resumo
Rule: BR-PRIVACY
Decision: approved
O estado `showValues` SHALL ser compartilhado via `useAppStore` entre `DashboardView` e `DashboardWithWidgets`. Ao ocultar, remover da árvore renderizada os gráficos sensíveis e o conteúdo privado dos widgets de Mais detalhes financeiros, inclusive texto alternativo e portais, conforme o desenho Quiet. Manter posição, navegação e controles não sensíveis utilizáveis, sem expor valores nem criar rolagem horizontal da página. A revelação explícita restaura os gráficos e as leituras válidas.

#### Scenario: Ativação de Ocultar valores com Mais detalhes financeiros expandido
Scenario ID: AC-HIDE-CHARTS
- **WHEN** o usuário oculta valores com os detalhes expandidos ou expande Mais detalhes financeiros já sob máscara
- **THEN** não há gráfico sensível montado, inclusive `.recharts-wrapper` dos gráficos protegidos, nem montantes, percentuais ou dígitos sensíveis no texto, nome acessível, `aria-label`, `aria-valuetext`, `title`, eixos ou tooltips. Os controles de revelação continuam disponíveis.
- **AND** ao revelar, os gráficos voltam com dados válidos e conteúdo acessível. Preservar a estabilidade do layout e os controles de Cartões.
