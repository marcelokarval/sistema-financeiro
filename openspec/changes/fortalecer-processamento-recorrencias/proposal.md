## Why

O fluxo pessoal de Recorrências tem proteção transacional para o cursor atual, mas não identifica duravelmente o que foi lançado. Uma edição ou resposta perdida pode confundir uma nova intenção com uma tentativa anterior. O avanço em fim de mês também diverge da agenda. A mudança torna explícito o que vence, o que foi gravado e o efeito no saldo, sem alterar dados históricos por inferência.

## What Changes

- **Processar manualmente:** prévia e conferência são somente leitura. Em resultado incerto, só a ação explícita de tentar novamente reenvia o mesmo comando. Uma confirmação posterior e distinta exige resolução da anterior e nova prévia; pode registrar o próximo atraso distinto. Não há execução em segundo plano.
- **Calendário e pausa:** a agenda usa dia civil de Bahia, âncora e intervalo de pausa. Somente pausa legada sem início exige data explícita na retomada. Trocar frequência conserva pendências e ancora a nova agenda no primeiro vencimento elegível da grade anterior em ou após o corte; reagendar o dia é ação distinta. O lançamento guarda dia financeiro sem alterar a identidade histórica. A união preserva recortes de origem; intervalo HTTP invertido em qualquer interpretação aplicável é recusado por inteiro. Em [D10/D11](design.md#d10d11-relatórios-e-desafio-de-economia), Reports separa médias quando as referências divergem e o Desafio de Economia mantém uma meta ativa pelo calendário local do servidor. Consultas não escrevem; a normalização de programações continua independente.
- **Liquidação e diagnóstico:** uma ocorrência produz um lançamento e, se vinculada a conta ativa, um único delta. Cartão é referência: não muda fatura nem a reconstrução de dívida do cartão, sem retirar a despesa dos fluxos financeiros que a incluem. Impedimentos de negócio são informados por ocorrência; falha técnica reverte o lote inteiro.
- **Compatibilidade explícita:** POST sem intenção identificável deixa de processar; substituir o único consumidor de produção encontrado (o diálogo) no mesmo candidato de ativação. Preservar PT/ES/EN, BRL, privacidade e foco; a recuperação da lista e do CRUD continua sem reenvio. A migração aditiva não deduz histórico nem toca base real neste planejamento.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `integridade-fluxos-financeiros`: identidade da ocorrência e do comando, efeitos no saldo, calendário, pausa e preservação do legado.
- `robustez-api-datas-e-schema`: dia civil de recorrências nos consumidores de leitura e upgrade aditivo verificável do SQLite.
- `interface-quiet-financial-os`: prévia/confirmar, recibo e recuperação de processamento manual, sem substituir as regras vigentes de CRUD e foco.

## Impact

Prisma/SQLite, CRUD e processamento de recorrências, Calendário, Próximos Vencimentos, Busca Global, ferramenta Recorrências, Extrato, CSV, Recibo de lançamento e indicadores que leem períodos de transações efetivadas. Resumo e Conta mantêm recarga, formatos e demais regras. Em `forecast`/`insights`, o recorte e o agrupamento de efetivados com origem registrada podem gerar resultados derivados distintos; a normalização de programações e as fórmulas ficam intactas. Compras, transferências, lançamentos comuns e legado sem origem registrada preservam os contratos atuais. Leitores financeiros têm saída e prova próprias, mas são ativados junto com armazenamento, motor e jornada. Sem instalação, agendador, mudança de acesso, backfill histórico ou release. [Aceites vigentes](brainstorm.md), incluindo [D7–D9](design.md#d7d9-decisões-confirmadas-na-retomada).
