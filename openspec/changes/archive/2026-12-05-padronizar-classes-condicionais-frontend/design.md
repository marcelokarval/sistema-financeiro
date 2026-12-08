## Context

Base Git `80023625dbb065b1e5f7413b28eacf9ccd50c451`; referência independente do gate `25b44535c5068b99044afa03f7ecf318e7a9726f`, preservada. Bundle do usuário `superpowers-bridge` v2, resolvido em `/home/marcelo-karval/.local/share/openspec/schemas/superpowers-bridge`: preflight/candidate/verify; não oferece planning.

## Decisions

Usar `cn(base, condição ? classeA : classeB)`, separando `moneyClass` no Resumo. Estados: seleção da projeção e do período patrimonial (pressionado e não pressionado, mesmo foco e rótulos); métrica dominante/comum no Resumo; primeira/demais em Parcelas e Investimentos; variação patrimonial negativa/não negativa, incluindo zero. Preservar tokens fixos, responsivos e semânticos, estrutura, handlers, máscara, formatadores e dados.

## Validation

O scanner real reprova a base antes do código; os testes de classes renderizadas com dados sintéticos servem de controle de paridade. Em seguida repetir os testes, rodar o gate com baseline vazio e a suíte completa. Sincronizar as três specs no mesmo candidato; preservar calibrações, localização e evidências históricas. Contagens de avisos são medições, não limites. O PR congela a implementação para revisão de Atlas, sem merge e sem PASS do bridge antes de revisão independente.
