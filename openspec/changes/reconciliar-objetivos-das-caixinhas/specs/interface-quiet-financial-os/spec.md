## ADDED Requirements

### Requirement: Mostrar situação coerente de Caixinhas e Central de Metas
Rule: BR-SAV-SURFACE
Decision: approved

Caixinhas e Central de Metas MUST concordar com a [situação da API](../robustez-api-datas-e-schema/spec.md#requirement-determinar-a-situação-de-caixinha-pelo-objetivo-vigente) em status, contagens e filtros aplicáveis. A projeção só inclui Caixinhas abertas com contribuição positiva. As fórmulas, a privacidade e a identidade Quiet permanecem.

#### Scenario: A mesma Caixinha reaberta nas duas superfícies
Scenario ID: AC-SAV-SUMMARY
- **WHEN** a única meta da fixture passa de 100/100 a 100/200 mantendo contribuição R$ 25/mês, e as duas superfícies recebem leituras vigentes
- **THEN** Caixinhas exibe a meta ativa, 0/1 alcançadas, os mesmos R$ 100 guardados e R$ 100 faltando; a Central mostra o mesmo ID e status, 0 concluídas/1 em andamento, total da meta R$ 200, saldo R$ 100, 50% e previsão quatro meses à frente. Sem contribuição positiva, não há previsão se não houver outras metas elegíveis; se voltar a 100/100, a meta sai dessa população. Orçamento e investimento sentinelas mantêm estado e suas contribuições aos agregados.

#### Scenario: Precisão apresentada não decide a conclusão
Scenario ID: AC-SAV-PRECISION
- **WHEN** valores efetivos `99.999/100`, `99.99/100` e `100/100` são consultados nas duas superfícies
- **THEN** os dois primeiros ficam abertos e não mostram nem anunciam 100% na lista ou detalhe de Caixinhas, nem na linha, detalhe expandido ou Metas recentes da Central. Conferir texto, preenchimento e valor acessível onde existirem. Onde houver faltante, o primeiro apresenta em formato local valor positivo menor que R$ 0,01, e o segundo exibe R$ 0,01. O último fica alcançado, 100%, restante zero. O par `0.28/0.29` também mostra R$ 0,01, sem transformar ruído binário em fração de centavo visível. Não arredondar o saldo persistido nem decidir estado pelo texto.
- **AND** sob máscara, montantes e percentuais não aparecem em texto, atributos acessíveis nem preenchimento visual; Metas recentes continua sem barra própria. A correção de apresentação não muda a fórmula agregada mista, a ordenação/seleção de itens nem os valores de orçamento e investimento sentinelas.

#### Scenario: Somente a consulta vigente confirma o novo estado
Scenario ID: AC-SAV-READBACK
- **WHEN** a gravação foi confirmada e o GET vigente demora, falha ou substitui outro GET, inclusive ao navegar ou recarregar a Central
- **THEN** a apresentação distingue atualização pendente, recusa e última leitura desatualizada; não age sobre lista obsoleta nem repete a mutação automaticamente ou ao usar a recuperação. Na mesma visita à Central, se um GET vigente falhar com uma Caixinha expandida, manter aba, detalhe da mesma origem/ID e dados da última leitura válida, sinalizados como desatualizados, com recuperação só por GET. Resposta substituída, ainda que chegue depois, não apaga o erro nem sobrescreve a leitura vigente; GET válido atualiza a mesma Caixinha sem clique extra e limpa o aviso, sem expandir vizinho se ela saiu. Erro na primeira leitura não apresenta valores zero, lista vazia fictícia nem detalhe anterior; oferece recuperação por GET.
