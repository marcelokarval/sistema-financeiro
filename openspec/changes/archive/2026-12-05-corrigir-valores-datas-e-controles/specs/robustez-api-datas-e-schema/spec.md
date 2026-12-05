## ADDED Requirements

### Requirement: Excluir receitas somente de próximos vencimentos
O GET de próximos vencimentos MUST incluir apenas despesas recorrentes ativas no seu recorte e MUST NOT alterar as consultas de previsão, processamento ou cadastro de recorrências.

#### Scenario: Excluir receitas somente de próximos vencimentos no caso representativo
- **WHEN** Salário 1500 e internet 100 no mesmo recorte
- **THEN** a lista e os totais relevantes retornam somente internet e 100

### Requirement: Consultar o mês civil completo em Contas
Contas MUST consultar a API inclusiva de transações usando o primeiro e o último dia civil local do mês corrente.

#### Scenario: Consultar o mês civil completo em Contas no caso representativo
- **WHEN** O mês consultado é fevereiro de 2024
- **THEN** a consulta inclui 01/02 a 29/02 inclusive, não inclui 01/03 e não converte datas para UTC antes de gerar as chaves
