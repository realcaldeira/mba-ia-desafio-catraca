# Catraca

Plataforma de venda de ingressos para eventos pequenos: organizadores criam e publicam eventos, participantes compram pela vitrine, parceiros compram pela API, e o organizador faz check-in, acompanha o painel e pode cancelar o evento.

## Como rodar

Pré-requisitos:

- Docker com Docker Compose (`docker compose` ou `docker-compose`);
- `bash`, `curl` e `openssl` (ou `/dev/urandom`) no host;
- portas 3000 e 3001 livres (dá para trocar, veja abaixo).

Comandos, sempre a partir da raiz do repositório:

| Ação | Comando |
|---|---|
| Subir tudo (Postgres, API, web, migrations e seed) | `./scripts/up.sh` |
| Derrubar tudo o que a subida iniciou | `./scripts/down.sh` |
| Rodar os gates (typecheck da API e da web e testes automatizados com Postgres de teste) | `./scripts/gates.sh` |

A subida não pede nenhum outro passo. Na primeira execução, `scripts/ensure-env.sh` gera um `.env` local (fora do git) com `POSTGRES_PASSWORD` e `JWT_SECRET` aleatórios e o reaproveita depois. A seed é idempotente e pode rodar de novo sem erro. O gateway de pagamento é simulado e não usa chave real.

Para usar outras portas ou subir duas cópias ao mesmo tempo, use `API_PORT`, `WEB_PORT` e `COMPOSE_PROJECT_NAME`, por exemplo `COMPOSE_PROJECT_NAME=catraca-2 API_PORT=3101 WEB_PORT=3100 ./scripts/up.sh`, com o mesmo `COMPOSE_PROJECT_NAME` no `down.sh` e no `gates.sh`.

## Endereços

- `$WEB`: http://localhost:3000
- `$API`: http://localhost:3001 (a API de parceiros fica em `$API/api/partner/...`)

## Credenciais

| Perfil | E-mail | Senha |
|---|---|---|
| Organizador A | `org-a@catraca.local` | `SenhaOrgA123!` |
| Organizador B | `org-b@catraca.local` | `SenhaOrgB123!` |
| Participante | `participante@catraca.local` | `SenhaPart123!` |

Chave de parceiro (`$KEY`, cabeçalho `X-Api-Key`): `catraca-partner-key-dev-2026`.

São credenciais de desenvolvimento local, criadas pela seed (`api/src/db/seed.ts`).

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| PRD | [`docs/prd.md`](docs/prd.md) |
| Estado do projeto | [`state.json`](state.json) |
| Guia dos agentes | [`AGENTS.md`](AGENTS.md) (o [`CLAUDE.md`](CLAUDE.md) aponta para ele) |
| Mapa dos hashes reescritos | [`docs/historico-de-commits.md`](docs/historico-de-commits.md) |

Cada feature tem `spec.md`, `plan.md`, `contract.md` e a pasta `evaluations/` com os relatórios:

| Feature | Wave | Pasta | Relatório aprovado | PR |
|---|---|---|---|---|
| F01 Identidade e acesso | 1 | [`docs/features/F01-identidade-e-acesso/`](docs/features/F01-identidade-e-acesso/) | [`eval-02.md`](docs/features/F01-identidade-e-acesso/evaluations/eval-02.md) | — |
| F02 Gestão de eventos e vitrine | 2 | [`docs/features/F02-gestao-de-eventos-e-vitrine/`](docs/features/F02-gestao-de-eventos-e-vitrine/) | [`eval-02.md`](docs/features/F02-gestao-de-eventos-e-vitrine/evaluations/eval-02.md) (o `eval-01.md` reprovou) | — |
| F03 Compras, gateway e concorrência | 3 | [`docs/features/F03-compras-gateway-e-concorrencia/`](docs/features/F03-compras-gateway-e-concorrencia/) | [`eval-01.md`](docs/features/F03-compras-gateway-e-concorrencia/evaluations/eval-01.md) | — |
| F04 API de parceiros | 4 (paralela) | [`docs/features/F04-api-de-parceiros/`](docs/features/F04-api-de-parceiros/) | [`eval-01.md`](docs/features/F04-api-de-parceiros/evaluations/eval-01.md) | [#2](https://github.com/realcaldeira/mba-ia-desafio-catraca/pull/2) |
| F05 Check-in e painel | 4 (paralela) | [`docs/features/F05-checkin-e-painel/`](docs/features/F05-checkin-e-painel/) | [`eval-01.md`](docs/features/F05-checkin-e-painel/evaluations/eval-01.md) | [#3](https://github.com/realcaldeira/mba-ia-desafio-catraca/pull/3) |
| F06 Cancelamento de eventos | 5 | [`docs/features/F06-cancelamento-de-eventos/`](docs/features/F06-cancelamento-de-eventos/) | [`eval-01.md`](docs/features/F06-cancelamento-de-eventos/evaluations/eval-01.md) | [#4](https://github.com/realcaldeira/mba-ia-desafio-catraca/pull/4) |

Wave paralela: F04 e F05 foram implementadas ao mesmo tempo, em branches separadas, e entraram na `main` pelos PRs [#2](https://github.com/realcaldeira/mba-ia-desafio-catraca/pull/2) e [#3](https://github.com/realcaldeira/mba-ia-desafio-catraca/pull/3). O primeiro commit de cada PR é anterior ao último commit do outro.

Código: backend em [`api/`](api/), frontend em [`web/`](web/) e harness em [`scripts/`](scripts/).

## Decisões

**Stack.** API em Fastify 5 com TypeScript e PostgreSQL 16 (`pg`, sem ORM), web em React 19 com Vite e TypeScript servida por Nginx, tudo em Docker Compose. Uma única linguagem nas duas pontas, tipos checados nos gates, SQL explícito onde a regra de estoque precisa de transação e lock, e subida com um comando sem nada instalado além do Docker.

**R07 sob concorrência.** Toda compra, da vitrine ou da API de parceiros, passa pelo mesmo `purchaseTicket` (`api/src/services/purchase.service.ts`). Ele abre uma transação, trava a linha do evento com `SELECT ... FOR UPDATE`, conta os ingressos `pending` e `confirmed` e só insere o novo ingresso se ainda houver vaga. Compras do mesmo evento ficam serializadas pelo lock, e compras de eventos diferentes seguem em paralelo. Cancelamento, edição de lotação, check-in e o worker do gateway travam a mesma linha, então nenhum deles cruza com uma compra no meio. Rajadas de 30 compras simultâneas em eventos com lotação 5 deram sempre 5 × 202 e 25 × 409.

**Resposta assíncrona do gateway.** A compra responde 202 com o ingresso `pending` e, na mesma transação, grava um job em `payment_jobs` com a decisão do cartão simulado e o horário em que ela deve ser aplicada (2–5 s ou 30–40 s, conforme o final do cartão). Um worker dentro da API (`api/src/services/gateway.worker.ts`) busca os jobs vencidos com `FOR UPDATE SKIP LOCKED` e muda o ingresso só se ele ainda estiver `pending` e o evento ainda estiver publicado. Por isso uma resposta tardia não mexe em ingresso de evento cancelado, e o job sobrevive a reinício da API. Os gates encurtam os atrasos por variáveis de ambiente; o modo padrão usa os tempos reais.

**Avaliação isolada do implementador.** Cada feature foi implementada por um agente e avaliada por outro, com contexto novo, numa worktree própria criada a partir do commit avaliado e com um ambiente Docker separado (`COMPOSE_PROJECT_NAME` e portas próprias). O avaliador leu só o PRD, a spec, o plano, o contrato e o enunciado, rodou o harness e cada item do contrato e escreveu o relatório com data, commit, ferramenta, modelo e veredito por item com evidência. O relatório entra no repositório num único commit e não é editado depois. Uma reprovação gera correção e um novo relatório (`eval-02.md`), como aconteceu na F02.

**Risco conhecido.** Ingressos `pending` ocupam vaga até o gateway responder (R06 e R08). Muitas compras com cartão de resposta lenta podem segurar o estoque por até 40 s; não há limite de taxa por comprador no MVP.
