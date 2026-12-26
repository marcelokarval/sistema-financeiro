## ADDED Requirements

### Requirement: Proteger vínculos financeiros antes de alterar
Rule: BR-LINKS
Decision: approved
Conforme o desenho aprovado por Marcelo (`dependency`, `show`, `remove`), a API MUST proteger pontas de transferência e manter o significado das categorias vinculadas, com erros localizados sem escrita parcial.

#### Scenario: Ponta de transferência
Scenario ID: AC-TRANSFER
- **WHEN** uma operação genérica tenta editar/excluir TRANSFER ou converter outro tipo em TRANSFER por PUT
- **THEN** recusa antes de alterar lançamento ou saldo; a transferência entre duas contas continua atômica pela rota própria.

#### Scenario: Transação simples
Scenario ID: AC-ORDINARY
- **WHEN** a edição/exclusão válida é de receita ou despesa comum
- **THEN** mantém validação da categoria e conciliação atuais sem bloquear o fluxo regular.

#### Scenario: Categoria com limite ou outro vínculo
Scenario ID: AC-LINKED
- **WHEN** a categoria tem qualquer relação inclusive limite mensal, ainda que sem compra ou transação
- **THEN** o GET informa contagens completas, a troca efetiva de tipo e exclusão são recusadas sem cascata e mudar apenas o nome continua possível.

#### Scenario: Categoria livre
Scenario ID: AC-FREE
- **WHEN** nenhum vínculo existe
- **THEN** mudança válida de tipo ou exclusão continua disponível.

### Requirement: Identificar cada vencimento e próxima parcela real
Rule: BR-DUE
Decision: approved
O feed e as carteiras MUST permitir a abertura exata prevista por `origin` no desenho aprovado, usando os filhos reais e o calendário civil do produto.

#### Scenario: Parcela pendente
Scenario ID: AC-DUE
- **WHEN** há parcela aberta de plano ou consórcio ativo vencida ontem, hoje ou nos próximos trinta dias
- **THEN** o feed fornece IDs do pai e filho, número, vencimento e valor; apenas ontem está em atraso. A carteira fornece a primeira aberta por data sem trazer toda a agenda. Cartão de crédito ativo com saldo positivo e despesa recorrente ativa preservam identidade direta e escopo próprio.

#### Scenario: Sem obrigação demonstrada
Scenario ID: AC-NODUE
- **WHEN** a parcela foi paga, o pai está cancelado/concluído ou o cartão é de débito
- **THEN** não classificar como cobrança a pagar; não reescrever registros nem inferir atraso de crédito. Consultar o estado cadastrado quando o contrato não autorizar deduzir elegibilidade.
