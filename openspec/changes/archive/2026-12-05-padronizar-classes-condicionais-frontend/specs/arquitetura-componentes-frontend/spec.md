## MODIFIED Requirements

### Requirement: R06 Gate incremental com baseline

A verificação de arquitetura MUST isolar a dívida existente numa baseline reproduzível, impedir novas violações confirmadas e remover entradas sanadas. Após a remoção das seis exceções remanescentes, o baseline vigente de `raw-conditional-class-name` MUST permanecer vazio; classes condicionais nos componentes próprios MUST seguir o padrão `cn()`. Profundidade, número de elementos e tamanho de arquivo SHALL ser sinais de revisão, não proibições absolutas.

#### Scenario: Gate distingue dívida herdada de regressão
- **WHEN** o gate compara a árvore com o baseline e recebe amostras de JSX legítimo, violações conhecidas e uma nova ocorrência confirmada
- **THEN** aceita o legado declarado e as exceções justificadas, informa sinais heurísticos e reprova nova violação confirmada, entrada órfã ou ampliação não aprovada do baseline; incluir a ocorrência nova apenas no baseline candidato não a torna aceita sem comparação com a referência independente

#### Scenario: Árvore vigente sem exceções de composição condicional
- **WHEN** `bun --no-env-file run arch:check` avalia a árvore de produção após a padronização
- **THEN** encontra zero ocorrências de `raw-conditional-class-name`, zero entradas no baseline e zero erros; mantém os avisos não bloqueantes e a referência independente de calibração
