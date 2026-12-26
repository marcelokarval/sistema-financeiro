## MODIFIED Requirements

### Requirement: Ocultação de depósito no menu de caixinha concluída (#15)
Rule: BR-SAV-ACTION
Decision: approved

Caixinhas MUST ocultar o aporte da meta alcançada na linha, em Mais ações e no detalhe; abaixo do objetivo, MUST oferecer essas ações sobre leitura válida. A [API](../robustez-api-datas-e-schema/spec.md#requirement-determinar-a-situação-de-caixinha-pelo-objetivo-vigente) decide o estado; privacidade e identidade continuam protegidas.

#### Scenario: Menu Mais ações de meta concluída sem opção Depositar
Scenario ID: AC-SAV-ACTION-CLOSED
- **WHEN** a Caixinha está no objetivo ou acima, inclusive se a marca legada era falsa
- **THEN** manter Editar e Excluir no menu, sem aporte em botão, menu ou detalhe; nem um callback antigo de aporte dispara POST quando a leitura atual já mostra alcançada. Cancelamento não grava.

#### Scenario: Aporte volta após edição e releitura vigentes
Scenario ID: AC-SAV-ACTION-OPEN
- **WHEN** a pessoa confirmou o objetivo R$ 200 para a única Caixinha alcançada com R$ 100 e a releitura vigente encontra o mesmo ID agora aberto
- **THEN** mostrar a ação nos três pontos de entrada pertinentes, permitir um único POST explícito e não trocar a seleção para outro registro. Se o filtro Alcançadas remover a linha, manter o filtro, anunciar o resultado e devolver foco visível a controle sobrevivente se a origem sumir, sem roubar o foco já movido. Sob máscara não revelar valores nem permitir escrita sem revelação explícita.
