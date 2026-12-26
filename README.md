# FinanceApp — Sistema Financeiro Pessoal

Aplicação web (SPA) multilíngue em **Português (`pt`, padrão), Espanhol (`es`) e Inglês (`en`)** com moeda contábil fixa em **BRL** (sem conversão cambial fictícia) para gestão financeira doméstica, construída com **Next.js 16**, **TypeScript**, **Prisma (SQLite)** e o sistema visual **Quiet Financial OS** (temas escuro e claro).

Repositório: [`marcelokarval/sistema-financeiro`](https://github.com/marcelokarval/sistema-financeiro)

---

## Visão Geral e Destinos da SPA

O FinanceApp centraliza controle de fluxo de caixa, cartões, compras detalhadas por itens, planejamento e patrimônio em **9 visões principais** (alternáveis pela barra lateral, navegação móvel ou busca global `Ctrl/⌘ K`):

1. **Resumo** (`dashboard`) — **Agora** mostra o saldo das contas ativas; **No período** inclui compras nas despesas; **A pagar** abre a agenda de vencimentos. O orçamento mensal mostra também o excesso acima de 100%.
2. **Contas** (`accounts`) — Extrato filtrável, recibos e transferências com prévia dos dois saldos. Não há edição ou exclusão isolada de uma ponta da transferência.
3. **Cartões** (`cards`) — Limite, saldo informado e disponível estimado para crédito; histórico de compras para crédito e débito. O saldo informado não é uma fatura bancária fechada.
4. **Compras** (`purchases`) — Novas compras exigem itens; uma compra antiga sem itens admite edição de metadados. Totais, ranking e CSV acompanham os filtros. A compra não altera saldos de conta ou cartão.
5. **Categorias** (`categories`) — Consulta dos vínculos e acesso às transações e compras da categoria. Com vínculos, é possível renomear, mas não excluir ou trocar o tipo.
6. **Investimentos** (`investments`) — Posição, diferença simples em relação ao investido, movimentos e dividendos separados.
7. **Parcelas** (`installments`) — A sugestão divide o principal em centavos. R$ 100,56 em 12 parcelas dá R$ 8,38 por mês. No detalhe, a diferença é o total da agenda exibido menos o principal exibido. O sistema soma as parcelas antes de arredondar o total. Se os indicadores mostram o mesmo valor, a diferença é R$ 0,00, sem sinal negativo. Para uma agenda de R$ 10,07 e principal de R$ 10,08, aparece −R$ 0,01; com os valores invertidos, R$ 0,01. Se houver resto na divisão, a mensalidade sobe até o próximo centavo: R$ 100,00 em 3 parcelas dá 3 × R$ 33,34. Você pode informar outro valor e conferir o total da agenda antes de gravar. A agenda abre o plano e a parcela escolhida.
8. **Consórcios** (`consortiums`) — Acumulado registrado, soma das parcelas pagas, contagem e assembleia. A baixa, aqui e em Parcelas, registra um pagamento já feito, sem débito bancário.
9. **Caixinhas** (`savings`) — Alterar o objetivo mantém a mesma Caixinha e o valor já guardado. Se o novo objetivo passar do acumulado, a Caixinha volta a **Em andamento** e aceita aportes após a lista confirmar a mudança. A Central de Metas no Resumo acompanha o mesmo objetivo. Um faltante positivo abaixo de um centavo aparece como **Menos de R$ 0,01**. O aporte aumenta apenas a meta; a conta é referência, a taxa é informativa e a prioridade vale para a visita atual. Veja [situação, recuperação e foco no contrato Quiet](docs/reference/design-system.contract.md#telas-de-negócio-e-widgets).

Recursos transversais disponíveis no cabeçalho e sob demanda:
- **Seletor de idiomas (`pt`, `es`, `en`)** com bandeiras SVG ([`public/locale-flags/`](public/locale-flags/)) no cabeçalho e na navegação móvel, persistindo a preferência no cookie `NEXT_LOCALE` (com fallback por `Accept-Language`, padrão `pt`).
- **Busca global (`Ctrl/⌘ K`)** tolerante a acentos. Use setas e Enter para abrir um destino ou registro; Escape retorna à origem. A busca inclui Caixinhas e Recorrências.
- **Voltar e Avançar** recuperam o contexto de cada visita enquanto a SPA está aberta. Em Parcelas, Consórcios e Investimentos, vale a última escolha: se você abriu um registro pela busca e depois escolheu outro, o navegador volta ao segundo. Se ele não estiver mais disponível, a lista aparece com um aviso. Se você voltou à lista ou fechou os detalhes de uma compra, categoria ou caixinha, eles permanecem fechados. Ao seguir o vínculo de uma compra para Cartões e voltar, o recorte reaparece e o foco retorna à mesma compra se ela continuar disponível.
- **Extrato de Contas:** clique na descrição ou use Tab e depois Enter ou Espaço para expandir um lançamento. Pressionar `V` mantém o foco na mesma descrição, inclusive nas transferências. Com os valores ocultos, as notas continuam privadas. Se você sair para o Resumo ou abrir um recibo, **Voltar** recupera os filtros e o extrato da conta escolhida ou de todas as contas. Se a conta não estiver mais disponível, você verá a lista com um aviso.
- **Cancelar em Contas:** se a lista falhar durante uma transferência ou edição de conta, Escape e **Cancelar** devolvem o foco ao botão de origem quando disponível ou a **Tentar novamente** na tela. Essa ação consulta a lista sem enviar o formulário.
- **Atividade recente**, tema **Escuro / Claro**, densidade compacta no desktop e **Ocultar valores** (`V` fora de campos de edição). A máscara abrange também busca e diálogos. No Resumo, retira os gráficos sensíveis mesmo com **Mais detalhes financeiros** aberto. **Mostrar valores** restaura os gráficos com os dados disponíveis. Ações que exigem valores integrais pedem revelação.
- **Ferramentas** (`?`) reúne calendário, recorrências, relatórios, recibos e projeções. **Nova transação** (`N`) começa pela escolha da conta. No celular, **Mais** dá acesso aos nove destinos e às preferências.
- **Recorrências:** depois de gravar a primeira programação, a mensagem de lista vazia e os totais zerados dão lugar ao aviso de atualização. Mesmo se você sair e voltar, vale a consulta mais recente. Se a gravação foi confirmada e a consulta falhar, use **Atualizar lista**. Se a gravação ficou incerta, use **Conferir registro**. As duas ações só consultam a lista, sem repetir o cadastro, processar lançamentos ou debitar contas.
- **Exportação CSV localizada** via `/api/export` (`?locale=pt|es|en`, cookie `NEXT_LOCALE` ou `Accept-Language`) com proteção contra formula injection.
- **Assistente financeiro (opcional)** sob demanda via `/api/advisor`, com respostas e contexto financeiro sanitizado localizados em `pt`, `es` ou `en` mantendo `BRL`.

---

## Stack Real do Projeto

- **Framework & UI:** Next.js `16.1.1` (App Router, saída `standalone`), React `19`, TypeScript `5`
- **Internacionalização (i18n):** `next-intl` `4.7.0` sem URL routing (cookie `NEXT_LOCALE` + `Accept-Language`, catálogos estáticos em [`src/messages/`](src/messages/), [`src/i18n/`](src/i18n/) e [`src/lib/server-i18n.ts`](src/lib/server-i18n.ts) nas APIs), com moeda contábil fixa em `BRL`
- **Estilização & Componentes:** Tailwind CSS v4, shadcn/ui (Radix UI), tokens `--ds-*` (`docs/reference/design-system.premium-theme.css`), Lucide Icons, Sonner e utilitário `cn()` (`src/lib/utils.ts`)
- **Estado & Gráficos:** Zustand (`src/lib/store.ts`) e Recharts (`2.15.4`)
- **Persistência:** Prisma `6.11.1` + SQLite (`prisma/schema.prisma`)
- **Tempo real:** Socket.io (`socket.io-client` no frontend via `src/hooks/use-realtime.ts`) conectado ao serviço auxiliar [`mini-services/finance-ws/`](mini-services/finance-ws/) na porta `3004`, com reconexão finita (`3` tentativas em backoff exponencial de `2000ms` a `30000ms` e degradação silenciosa quando `:3004` estiver ausente) e suporte ao gateway [`Caddyfile`](Caddyfile) (`:81` encaminhando para `:3000` e `XTransformPort=3004` para `:3004`)
- **Assistente de IA (`/api/advisor`):** [`src/app/api/advisor/route.ts`](src/app/api/advisor/route.ts) utiliza `z-ai-web-dev-sdk` para enviar um resumo financeiro sanitizado a um modelo de linguagem. O aplicativo funciona normalmente sem configurar esse provedor, mas as respostas do assistente dependem de credenciais/serviço externos compatíveis com `z-ai-web-dev-sdk`.

---

## Pré-requisitos

- **Bun `1.4.2`** (gerenciador e runtime padrão do repositório; lockfile [`bun.lock`](bun.lock) — não use `npm` ou `yarn`)
- **Node.js `>= 20.9.0`** (exigido pelo executável do Next.js 16)
- **Testes SQLite isolados** *(opcionais no desenvolvimento)* — o [runner](.zscripts/test-sqlite.sh) requer Linux com `bubblewrap` (`bwrap`) e suporte a namespaces de usuário, Bash, `realpath`, Bun, Node.js e o CLI local do Prisma. Na execução de Caixinhas, ele também exige `sqlite3` para testar o upgrade, `python3` para testar o rollback do SQL e `strace` para observar a contenção entre conexões. Essas ferramentas extras não são pré-requisitos para desenvolver ou executar a aplicação.
- **Caddy** *(opcional)* — necessário apenas para subir o pacote de produção completo com [`Caddyfile`](Caddyfile)

---

## Setup Local Passo a Passo

1. **Configure o arquivo de ambiente:**
   ```sh
   cp .env.example .env
   ```
   O template [`.env.example`](.env.example) define `DATABASE_URL="file:../db/custom.db"`, pois o Prisma resolve caminhos SQLite relativos a [`prisma/schema.prisma`](prisma/schema.prisma) — apontando corretamente para `db/custom.db` na raiz do projeto.

2. **Instale as dependências:**
   ```sh
   bun install
   ```

3. **Gere o Prisma Client e crie o banco SQLite local:**
   ```sh
   bun --no-env-file run db:generate
   bun run db:push
   ```
   > **Nota:** `db/custom.db` e arquivos `.env` permanecem fora do controle de versão e nunca devem ser commitados.

4. **(Opcional) Popule dados de demonstração em desenvolvimento:**
   ```sh
   bun run prisma/seed.ts
   ```
   > **Atenção:** [`prisma/seed.ts`](prisma/seed.ts) apaga registros existentes antes de inserir a massa de exemplo; execute apenas em base de desenvolvimento/demonstração.

5. **Inicie a aplicação em desenvolvimento:**
   ```sh
   bun run dev
   ```
   Acesse `http://localhost:3000`.

6. **(Opcional) Inicie o serviço Socket.io de notificações em tempo real:**
   ```sh
   cd mini-services/finance-ws
   bun install
   bun run dev
   ```
   Por padrão, o serviço escuta em `127.0.0.1:3004`.

---

## Scripts Disponíveis (`package.json`)

| Script | Comando subjacente | Finalidade |
|---|---|---|
| `bun run dev` | `next dev -p 3000 2>&1 \| tee dev.log` | Servidor de desenvolvimento Next.js na porta `3000` |
| `bun run build` | `prisma generate && next build && ...` | Gera Prisma Client e compila o build `standalone` em `.next/` |
| `bun run start` | `NODE_ENV=production bun .next/standalone/server.js ...` | Inicia a saída compilada em produção |
| `bun run db:generate` | `prisma generate` | Gera o Prisma Client (execute com `--no-env-file` antes de `typecheck` em checkout limpo) |
| `bun run db:push` | `prisma db push` | Sincroniza o schema Prisma com o SQLite local de desenvolvimento |
| `bun run typecheck` | `tsc --noEmit` | Verificação estrita de tipos TypeScript |
| `bun run lint` | `eslint .` | Verificação ESLint em `src/`, `.zscripts/` e `mini-services/` |
| `bun run arch:check` | `bun --no-env-file .zscripts/check-frontend-architecture.ts ...` | Gate AST de arquitetura frontend contra o baseline aprovado |
| `bun test` | `bun test` | Suíte unitária/componente padrão |
| `bun run test:scripts` | `bun --no-env-file test ./.zscripts/tests/packaging.test.ts ./.zscripts/check-frontend-architecture.test.ts` | Testes de empacotamento, launcher, ambiente e gate AST |
| `bun --no-env-file run test:sqlite` | `bash .zscripts/test-sqlite.sh` | Executa cinco arquivos de teste em seis execuções isoladas com `bwrap` e `tmpfs`, sem tocar em `db/custom.db` |
| `bun run check` | `typecheck && lint && arch:check && test && test:scripts` | Encadeia todos os gates estáticos e suítes padrão |

O runner executa o teste de datas de compras em `UTC` e `America/Bahia`. Os testes de parcelamentos, integridade de compras, assembleias de consórcio e Caixinhas rodam uma vez cada, em `UTC`. Para preparar o SQLite do pacote de produção, siga o [guia de operação e empacotamento](docs/operacao-empacotamento.md#preparar-a-base-e-iniciar).

---

## CI e Proteção de Branch

O workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) executa em `ubuntu-latest` (Bun `1.4.2`) a cada `push` para `main` e `pull_request`:

1. Instala `bubblewrap`, habilita namespaces de usuário quando a configuração correspondente do AppArmor está presente e executa `bun install --frozen-lockfile`
2. `bun --no-env-file run db:generate`
3. `typecheck`, `lint`, `arch:check`
4. `bun --no-env-file test` e `test:scripts`
5. `bun --no-env-file run test:sqlite`, com `RUNNER_TEMP` apontando para o diretório temporário do job. O workflow não tem uma etapa separada para provisionar ou checar `sqlite3`, `python3` e `strace`; o próprio script exige os três ao chegar na execução de Caixinhas.
6. `build` com `DATABASE_URL` inerte em `$RUNNER_TEMP`

As suítes manuais `.qa.mjs` de Playwright permanecem fora do CI padrão. A [jornada Quiet](docs/reference/frontend-componentization-coverage.md#jornada-quiet-no-produto) orienta a verificação de navegação no produto com SQLite isolado e dados sintéticos. A branch `main` é protegida pelo ruleset `main-ci-protection` (`id: 28102433`), exigindo aprovação do status check do CI.

---

## Documentação e Referências

- [Guia de operação e empacotamento de produção](docs/operacao-empacotamento.md) — build limpo via `.zscripts/build.sh`, verificação do `.tar.gz` e inicialização isolada com SQLite externo
- [Contrato visual — Quiet Financial OS](docs/reference/design-system.contract.md) — tokens, hierarquia visual e invariantes das telas
- [Guia de conduta para agentes de IA](AGENTS.md) — convenções de código, estrutura do repositório, OpenSpec (`superpowers-bridge`) e regras de segurança
- [Especificações OpenSpec](openspec/specs/) — requisitos canônicos por capability
