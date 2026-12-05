# Verificação de fechamento documental — PR #15

## Candidate

4d9620cbb3f42b418f2469721580c554c7bbef3777a2949ceaf61c789bf88507

## Mandatory checks

- [x] structural
- [x] tests
- [x] review

## Overall Decision

- [x] PASS

## Escopo e provas

Fechamento documental local de 1.1–1.7, autorizado pelo mantenedor após a integração do PR #15. A marcação de testes se refere a evidência histórica reaproveitada por equivalência, não a nova execução. O veredito não autoriza commit, publicação ou deploy.

- Base ancestral do guard: 668a781e2ef4c928a2221e62cc7cba3125fe005f; HEAD local: 13e292ed4a6044dd9388df74118442991fd46f02; main remota: 357b1ec21f9c754965bb8f47bca4daa84edea61d. Árvore comum: 8decc542a1f40e0ea36e26c4e7623d1f5216c1a6. O digest acima identifica o registro histórico do guard na pasta ativa, não esta versão arquivada.
- OpenSpec 2.0.0 e schema superpowers-bridge v2 instalado no escopo do usuário. Schema válido, 11/11 specs e mudança ativa aprovadas em strict (quando aplicável); 8/8 artefatos do schema, 7/7 tarefas; preflight, candidate, git diff --check e confronto dos requisitos/cenários executados.
- O parecer independente do fechamento, sem autoria nem escrita, examinou o diff congelado SHA-256 c8486ba216724c68f8b9e43e316b89c67a8ed8902db6e1e70b2082bd8aeb363c. Confirmou 4 specs, 7 requisitos e 8 cenários dos deltas, além de um cenário de atraso civil sustentado pelo teste existente. Propósitos, transferências do #14, distinção coleção/detalhe e 404 preservados. Não restaram deltas a sincronizar. O parecer integral não foi consultado nesta etapa; o registro se limita às conclusões recebidas.
- A revisão confirmou bytes e modos dos 39 caminhos do manifesto, árvore de produto histórica 18bb5656fd396cc00c78a5585b302df48a9db011 e equivalência das 49 entradas do digest. A autoria reproduziu o digest histórico f8ad8867e0077b097e21f28479972d553f540308fbc60cfb625e952e18579daf e o integrado variando apenas HEAD. As quatro canônicas foram verificadas à parte pelo diff congelado.
- [CI pós-merge 47435675359](https://github.com/marcelokarval/sistema-financeiro/actions/runs/47435675359) verde para o SHA da main; não comprova este fechamento nem fala assistiva. RED/GREEN por ID em [evidence.json](evidence.json) mantém comandos, resultados e detalhes dos registros originais, marcados como históricos. Não houve nova execução de produto, SQLite ou navegador. Fala real de leitor de tela segue não verificada; não se amplia a cobertura histórica de Firefox para Chrome ou para todos os controles em DOM real.

## Originais preservados no Git

Os originais abaixo são recuperáveis byte a byte com `git show 13e292ed4a6044dd9388df74118442991fd46f02:<caminho>`. O [plano](plan.md), o [manifesto de produto](candidate-manifest.json) e os deltas mantêm os bytes originais.

| Caminho no commit | SHA-256 original |
| --- | --- |
| `openspec/changes/corrigir-valores-datas-e-controles/brainstorm.md` | `2c245af20a22c1dbced3dc87c55d8b1a0bde20a0065be0d33f5860d4d7621508` |
| `openspec/changes/corrigir-valores-datas-e-controles/verify.md` | `853d848d11298c44b6a6fa1d85a55b4ae41cf7d8c41e5f2cb30bdafdd473d798` |
| `openspec/changes/corrigir-valores-datas-e-controles/evidence.json` | `d400771528143564996c37fa398670aa03e21434a789e843866e74aab9bf8e59` |
| `openspec/changes/corrigir-valores-datas-e-controles/retrospective.md` | `de6e19bb5e1d013ac37a3e90be3855fa35437e345063d9e32c9a8c449bbea789` |
