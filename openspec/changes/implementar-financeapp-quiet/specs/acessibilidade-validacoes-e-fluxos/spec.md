## MODIFIED Requirements

### Requirement: Exibição neutra de TRANSFER e edição de notes em Contas (#14)
`AccountsView` MUST mostrar a transferência em tom neutro, sem sinal de despesa, preservando leitura das notas conforme privacidade. Conforme a proteção de vínculos financeiros do delta de integridade, a edição genérica de uma ponta deixa de ser apresentada. `AccountTransactionFields` MUST preservar a edição de notas nas transações comuns.

#### Scenario: Listagem e edição de transação TRANSFER e notas em Contas
- **WHEN** uma conta possui transação `TRANSFER` e o usuário abre o extrato ou o detalhe
- **THEN** a linha exibe rótulo localizado neutro, sem editar ou excluir unilateralmente nem converter para despesa.

#### Scenario: Notas em transação comum
- **WHEN** o usuário cria ou edita uma receita ou despesa
- **THEN** o campo de notas está disponível e a releitura conserva a alteração.
