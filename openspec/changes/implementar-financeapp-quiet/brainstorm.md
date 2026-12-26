# FinanceApp Quiet — registro do desenho aprovado

Em 14/12/2026, a Lead transmitiu a decisão de Marcelo sobre o protótipo: “aprovado, pode executar”. O pedido preserva black/light com liberdade sobre tokens, variantes, primitivos, compounds e herança. O aceite é do desenho e da execução local no produto; não houve aprovação separada deste plano, migração de dados, publicação ou alteração de política contábil. Capacidade `superpowers:brainstorming` resolvida e invocada como `brainstorming` para recuperar o desenho já decidido.

## Approaches

O diagnóstico `.tmp/analise-ux-quiet-20261214.md` (SHA-256 `a00d47e3b516d759a6440397f280e38385f348700aa52964b5c59abdecdea27b`) comparou polimento, redesenho por tarefa e contabilidade integrada. Polir conserva ambiguidades; integração exigiria novos fatos, vínculos e decisões. O desenho aprovado concretiza o segundo caminho: posição, vencimento e efeito antes de confirmar. A referência é `download/financeapp-quiet.html` (`af7187873420b1631440a8f101ad0ad3bb0b9247e0c70e6030d32ad2068f9174`) com amostras em `download/qa-quiet-prototipo/r1/af71878734/{chrome,firefox}`. São entradas locais preexistentes, não provas da aplicação.

## Decisões e limites observáveis

Na base `938d867104413d1aec2dc677fafcc91ce7de1aae`, `src/app/page.tsx` seleciona a conta, mas perde a transação; a agenda não retorna o pai de cada parcela. A intenção de abrir um vencimento exige identidade de ambos. O contador sequencial da demonstração não substitui os filhos reais de Prisma: uma baixa muda apenas o filho confirmado conforme o endpoint existente. O ciclo de crédito indica data cadastrada e saldo informado; não existe baixa de fatura. O histórico de débito é de compras. Uma contribuição altera apenas a meta.

O PUT/DELETE de `src/app/api/transactions/route.ts` pode afetar uma ponta sem conciliar o par; o desenho protege transferências, sem inferir sentido ou inventar estorno. Categorias têm mais relações que as duas contadas hoje, inclusive `MonthlyBudget` em cascata. Expor vínculos e impedir troca destrutiva no fluxo protegido; manter contratos de criação e efeitos fora desse escopo. Despesas do período incluem compras, saídas de conta não. Uma barra cheia não limita o texto a 100%. Falha de releitura após escrita oferece consulta, não reenvio. Privacidade cobre também resultados, portais e saídas integrais. A experiência real usa APIs, pt/es/en e BRL; estados de estudo, reset e fixtures ficam fora do produto.
