## ADDED Requirements

### Requirement: Apresentar contexto e anunciar o resultado ativo da busca
Na Busca Global, somente crédito MUST mostrar fatura, e setas no campo MUST anunciar nome e posição do resultado ativo antes de Enter sem interceptar Tab. Durante carga, inclusive reabertura, lista, contagem, anúncio e seleção MUST compartilhar a mesma disponibilidade; Enter não pode ativar resultado oculto. O X MUST usar um nome localizado específico para fechar a busca.

#### Scenario: Apresentar contexto e anunciar o resultado ativo da busca no caso representativo
- **WHEN** A busca apresenta vários resultados e há cartões de débito e crédito
- **THEN** o débito não anuncia fatura, crédito mantém; setas atualizam o anúncio com resultado e posição e Tab continua na ordem dos controles
