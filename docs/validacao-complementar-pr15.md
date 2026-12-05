# Verificação complementar do PR #15

Este registro complementa a [verificação arquivada](../openspec/changes/archive/2026-12-05-corrigir-valores-datas-e-controles/verify.md) e as [pendências da retrospectiva](../openspec/changes/archive/2026-12-05-corrigir-valores-datas-e-controles/retrospective.md#pendências-do-pedido-mais-amplo). A [spec da interface](../openspec/specs/interface-quiet-financial-os/spec.md) define o anúncio de nome e posição do resultado ativo da Busca Global.

## Anúncios por leitor de tela (F2)

**PT, ES e EN: não verificados.** O ambiente do pré-teste não dispunha de Orca ou de outro leitor de tela utilizável. A aplicação não foi exercitada e nenhum anúncio foi coletado. A conclusão se limita à disponibilidade do ambiente; não foi demonstrada uma falha do produto.

### Evidência do pré-teste

- Data/hora: `2026-12-05T01:31:44Z`. Checkout `docs/fechamento-openspec-pr15`, HEAD `f2a2b373965bd54be2aa27efc31dc3603778d74f`, base `357b1ec21f9c754965bb8f47bca4daa84edea61d`. Esses SHAs identificam a árvore inspecionada no pré-teste.
- Ambiente: Ubuntu 24.04.5 LTS, Google Chrome 158.0.8127.36, Xvfb `2:21.1.12-1ubuntu1.9` e AT-SPI (`at-spi2-core` `2.52.0-1build1`), com sessão privada Xvfb e D-Bus.
- O inventário não encontrou Orca (`orca` / `gnome-orca`), Speech Dispatcher (`speech-dispatcher` / `speech-dispatcher-espeak-ng`), `espeak-ng` ou outro leitor disponível. O AT-SPI respondeu à consulta ao barramento.
- SHA-256 do registro bruto conferido: `d28858fdcb0b3ca9d6f49e6be06011769d66db1b6bc4ec563d2a107559092d22`. As consultas de versão do Orca e do `spd-say` saíram com código 127 (comandos indisponíveis); a consulta de endereço ao barramento AT-SPI saiu com código 0. A resposta do barramento não comprova fala.

### Roteiro para retomar a verificação

1. Em base sintética, crie as categorias `F2 Beta` e depois `F2 Alfa`. Com o leitor de tela ativo e no idioma a verificar, abra a Busca Global com `Ctrl+K`, digite `F2` e confirme dois resultados e foco no campo de busca.
2. Pressione `↓` e transcreva o anúncio do leitor. Esperado em PT e ES: “Resultado 2 de 2: F2 Beta”; em EN: “Result 2 of 2: F2 Beta”.
3. Pressione `↑` e transcreva o anúncio do leitor. Esperado em PT e ES: “Resultado 1 de 2: F2 Alfa”; em EN: “Result 1 of 2: F2 Alfa”.
4. Repita para PT, ES e EN. Registre o SHA exercitado, as versões do sistema, navegador e leitor (incluindo sintetizador, se pertinente), o idioma da interface e do leitor e a saída observada por tecla. DOM, árvore de acessibilidade e eventos do AT-SPI podem explicar o comportamento, mas não comprovam a fala. Só marque o idioma como verificado com o anúncio efetivamente observado no leitor.

## Matriz de navegador da Busca Global (F3)

### Candidato e cobertura

Os dois resultados históricos se referem ao candidato OpenSpec `ba80194a2b09499dc4af0b15228ae56c4756fab5b89ac21646a3eda6812bb7b0`, com base e HEAD de preparação `668a781e2ef4c928a2221e62cc7cba3125fe005f`. A referência de paridade é `55fa76d78c14c4410e515e27569b14c07e52eed2`. Cada matriz completa cobre **17 cenários pareados × 3 larguras (360, 390 e 1440 px) × 2 temas (claro e escuro) = 102 cenários em PT**, com respostas sintéticas interceptadas, sem servidor ou banco real. Os fluxos focados de idioma são adicionais.

O [runner versionado](../src/components/finance/quiet-search-parity.qa.mjs) seleciona Chrome (`--browser=chrome`). O SHA-256 `2bc9c7451d121c1d3b6fb9ad2995d252445e36945234f559ff2cb9d49450ae3f` identifica o arquivo no merge do PR #15. A entrada temporária do job Firefox foi conferida no registro da execução, sem SHA-256 comprovado para essa adaptação.

Os blobs e modos dos **39/39 caminhos** do [manifesto histórico](../openspec/changes/archive/2026-12-05-corrigir-valores-datas-e-controles/candidate-manifest.json) coincidem entre o head do PR (`13e292ed4a6044dd9388df74118442991fd46f02`), o merge (`357b1ec21f9c754965bb8f47bca4daa84edea61d`) e o fechamento OpenSpec anterior a este complemento (`f2a2b373965bd54be2aa27efc31dc3603778d74f`). O head do PR e o merge têm a mesma árvore Git (`8decc542a1f40e0ea36e26c4e7623d1f5216c1a6`). Neste complemento, entre os 39 caminhos do manifesto, muda apenas o contrato visual para apontar a este relatório; os demais 38 mantêm seus blobs e modos.

### Resultados históricos de 3 de dezembro de 2026

- **Firefox Playwright r1553, 01:07:12–01:12:24 UTC.** O job executou uma adaptação temporária que selecionava Firefox (`--browser=firefox`), preservava os 17 cenários pareados da matriz em cada célula e acrescentava quatro fluxos focados: candidato em PT, ES e EN, e referência de paridade em PT. A saída do job registrou 102/102 em PT, as seis células com `cellParity: true`, sem cenários pulados e código de saída 0. No candidato, o DOM recebeu o texto localizado de nome e posição do resultado ativo; teclado e retorno de foco foram conferidos nesses fluxos.
- **Chrome 158.0.8127.36, 20:19:21–20:23:26 UTC.** O recibo do mantenedor, resumido também na [descrição do PR #15](https://github.com/marcelokarval/sistema-financeiro/pull/15), registra 102/102 em PT, zero divergências de paridade, zero cenários pulados e código de saída 0. O journal corrobora o início e o encerramento bem-sucedido da unidade, sem confirmar os totais; a saída original por célula não está disponível. O `0/102` da retrospectiva arquivada se refere ao estado pré-execução.

### Tentativa de 5 de dezembro de 2026

Entre 01:33:07 e 01:33:12 UTC, o Chrome 158.0.8127.36 abortou ao abrir no snapshot do merge `357b1ec`, no helper SUID dentro de `bwrap`, antes do primeiro cenário. O runner saiu com código 1. A tentativa documenta um bloqueio do ambiente de execução, sem demonstrar regressão de produto nem produzir um novo resultado aprovado. A evidência histórica permanece limitada à matriz completa em PT e aos fluxos focados registrados; não há matriz completa em ES/EN nem prova de fala real.

SHA-256 das fontes F3 conferidas: `ec0ab28c275d0ac084b721e03a7559c59cb9ba44a25d4b8d2ef93380d38d35ee` (consolidação histórica) e `f17bd92ba082130ae750c6028c6edb741027a8b80add2d2a71b3d9fa7a852ad1` (log da tentativa de 5 de dezembro).
