## Context

Referências e autoridade: [registro](brainstorm.md). Na SPA o `refreshCounter` remonta telas, a máscara está no Resumo e a seleção do Zustand é parcial. As telas já têm formulários, travas e APIs reais. O contrato [Quiet](../../../docs/reference/design-system.contract.md) e as specs anteriores protegem idioma, foco, efeitos das operações, widgets, datas civis e consultas concorrentes. O desenho aprovado substitui a hierarquia e amplia o alcance de busca e privacidade; manter as salvaguardas.

## Goals / Non-Goals

**Goals:** reproduzir o produto em React, com um H1, áreas de decisão e tabelas que viram blocos. Manter os fluxos e tornar explícitos os efeitos financeiros e a ausência deles. Verificar a integração com releitura.

**Non-Goals:** novo tema independente, importar fixtures ou scripts do HTML, novos serviços, migrações, novo cálculo de juros, ordem de baixa, integração bancária, edição ou pareamento automático de transferências.

## Decisions

### Apresentação e estado

Aplicar o desenho de `shell`, `home`, `collection`, `show`, `toolbar`, `editForm` e `commit` do HTML nos componentes existentes. Tokens na folha canônica, aliases no CSS global; compor primitivos financeiros sobre Radix/shadcn. Usar Geist, Mono tabular, superfície grafite/claro, ciano de ação, cor semântica acompanhada de texto. Referências desktop: lateral 226/74 px, topo 68 px, painéis arredondados com divisores, H1 até 32 px, grade 1,5:1. No móvel: barra de cinco entradas, Mais, alvos operacionais de 44 px, tabela com rótulos por célula e valores inteiros. Rodapé do diálogo fora do corpo rolável, foco visível com teclado e safe area. Densidade compacta só no desktop. Aplicar tema e densidade na raiz, inclusive portais; redução de movimento sem depender de animação para foco.

Zustand mantém intenção tipada (destino, registro, filho, filtros, ferramenta) e preferências. Histórico do navegador para destinos e retorno; sem valores monetários, texto de busca ou dados privados no endereço. Consumir o alvo apenas após leitura correspondente, não substituir ID ausente pela primeira linha. Foco e filtros voltam à origem quando possível. Recarregar por recurso, sem desmontar editores. Preferir estado junto da operação e trava por identidade a um bloqueio global. Privacidade por renderização: remover conteúdo sensível, inclusive gráficos e textos alternativos, proteger formulários e arquivos por revelação explícita. Não basta aplicar blur.

### Matriz de cobertura prevista — protótipo → produto

| Referência | Destino real | Adaptação e prova exigida |
| --- | --- | --- |
| shell, more, settings, search | page, Sidebar, AppHeader, MobileNav, GlobalSearch | manter idioma e conexão reais; nove destinos, transações, recorrências, foco, voltar e fontes indisponíveis |
| home, chart, openAgenda | DashboardView, MonthlyBudgetTracker, UpcomingBills | contas ativas, intervalo e agenda independentes; série mensal do contrato, atividade inteira com origem, limite excedido sem truncar texto |
| statement, transfer | AccountsView | prévia das duas contas e releitura; sem sentido inferido de TRANSFER, recibo e CSV com escopo |
| credit, buyRows | CardsView | crédito separado, histórico real; débito omite campos de crédito, até na validação |
| purchaseItems, filtered, rank | PurchasesView | ranking e CSV no recorte, linhas versus unidades, omissão de itens em metadados legados |
| usage, dependency | CategoriesView | todos os vínculos Prisma, inclusive metas de orçamento; navegar a transações/compras filtradas |
| formula, movement | InvestmentsView | tipos reais, diferença simples, dividendos separados, prévia por tipo conforme API |
| paymentLine, pay | InstallmentsView | filhos reais, agenda distinta do principal, primeira/última data civil, sem regra sequencial artificial |
| paymentLine, assembly | ConsortiumsView | acumulado versus soma dos filhos, assembleia separada, mesmo filho confirmado |
| contribute | SavingsView | aporte aumenta só a meta, conta de referência, taxa informativa |
| toolButtons, activity, receipt | atalhos e widgets, avisos, calendário, relatórios, projeções, recorrências, recibos, assistente | preservar funcionalidades reais, recibo pelo ID e privacidade; sem simulação, guia ou reset |

### Fronteiras de domínio

Precisão de Parcelas (R13): na sugestão automática e no POST sem mensalidade, a divisão em centavos mantém o teto só quando existe resto real. Não aproximar para baixo um principal subcentavo já aceito, alterar a mensalidade explícita, recalcular planos existentes ou introduzir juros. O dia acionável do calendário continua com alvo de pelo menos 44 × 44 px; em largura restrita, adaptar a composição dentro da superfície, mantendo alinhamento de dias, navegação e foco acessíveis. O Resumo rápido publica apenas a leitura vigente, inclusive durante mudanças de idioma e nova tentativa. O botão público da linha do extrato mantém foco na troca da máscara sem reutilizar estado privado.

`integridade-fluxos-financeiros` define proteção e identidade; `interface-quiet-financial-os` define apresentação. Ampliar GETs sem renomear os campos existentes. O POST genérico de transação tem contrato próprio: preservar; a UI de transferência usa apenas `/api/transfer`. Uma transação de outro tipo não pode virar uma ponta via PUT. Categorias com vínculos: proteger exclusão/troca, manter edição de nome. Nas demais exclusões explicar o efeito verificável; restrições da massa em memória não redefinem permissões do servidor. Agenda usa dia civil, parcela aberta real e pai identificável, crédito ativo com saldo informado e recorrência de despesa ativa. Não deduzir elegibilidade de pagamento pela mera presença na agenda; mostrar estado do pai e preservar restrições existentes. Privacidade não é autenticação.

## Risks / Trade-offs

Operação confirmada seguida de GET frustrado exige estado persistente de leitura pendente; rede incerta exige conferência, nunca reenvio automático. Consulta tardia não pode mudar abertura posterior. Consultas e exportação precisam cobrir o mesmo recorte, inclusive sem categoria. Estado de formulário não pode ser perdido com evento de realtime. Dados sintéticos e comparações visuais do produto são provas distintas de verificações unitárias.

## Migration Plan

Contratos compartilhados e projeções antes das telas. Substituir cada superfície no próprio consumidor e validar efeitos, foco e tradução. Conferir dependências, trilha de testes e revisão por entrega, depois prova integrada em SQLite isolado, documentação de uso, matriz de evidências e revisão do candidato completo. Reversão local por delta dos arquivos da mudança, sem transformação de dados. Não publicar nem sincronizar specs principais neste mandato.

## Open Questions

Nenhuma nova regra econômica necessária para esta implementação. Marcelo, via Lead, resolve mudança futura de elegibilidade, reversão, vínculo ou contabilidade se faltar contrato; interromper só o consumidor afetado. A coordenação registra evidência real no fechamento, distinguindo testes, browser e limitações, inclusive teclado físico versus virtual e disponibilidade do sidecar.
