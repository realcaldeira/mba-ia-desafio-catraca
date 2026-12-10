<p align="center">
  <img src="docs/images/banner-catraca.jpg" alt="Catraca — Plataforma de Venda de Ingressos para Eventos" width="100%" />
</p>

<h1 align="center">Catraca — Plataforma de Venda de Ingressos</h1>

<p align="center">
  <strong>Vitrine de eventos, API de parceiros, controle estrito de concorrência em PostgreSQL, gateway assíncrono, check-in e painel do organizador — entregue em 5 waves com avaliação independente.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Fastify-5%20%2B%20TypeScript-000000?style=flat-square&logo=fastify&logoColor=white" alt="Fastify 5 + TypeScript" />
  <img src="https://img.shields.io/badge/React-19%20%2B%20Vite%20%2B%20Nginx-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19 + Vite" />
  <img src="https://img.shields.io/badge/PostgreSQL-16%20(pg%20SQL)-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
  <img src="https://img.shields.io/badge/Docker%20Compose-1%20Comando-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Compose" />
  <img src="https://img.shields.io/badge/Features-6%2F6%20(5%20Waves)-6366F1?style=flat-square" alt="6 Features em 5 Waves" />
  <img src="https://img.shields.io/badge/Concorr%C3%AAncia-SELECT%20FOR%20UPDATE-34D399?style=flat-square" alt="SELECT FOR UPDATE" />
</p>

<p align="center">
  <a href="#visão-geral">Visão geral</a> •
  <a href="#arquitetura-e-compra-sob-concorrência">Arquitetura &amp; R07</a> •
  <a href="#ciclo-de-vida-e-check-in">Estados &amp; Check-in</a> •
  <a href="#como-rodar">Como rodar</a> •
  <a href="#endereços-e-credenciais">Credenciais</a> •
  <a href="#waves-e-mapa-dos-artefatos">Waves &amp; Artefatos</a> •
  <a href="#decisões">Decisões</a>
</p>

---

## Visão geral

O **Catraca** é uma plataforma de venda de ingressos para eventos pequenos: organizadores criam e publicam eventos, participantes compram pela vitrine web, parceiros compram pela API (`X-Api-Key`), e o organizador realiza check-in em ordem estrita, acompanha o painel consolidado e pode cancelar eventos de forma irreversível com estorno automático.

---

## Arquitetura e compra sob concorrência

Vitrine web e API de parceiros compartilham o mesmo motor transacional (`purchaseTicket`), serializando disputas pelo mesmo evento via `SELECT ... FOR UPDATE` no PostgreSQL 16 e processando o gateway simulado de forma assíncrona com `FOR UPDATE SKIP LOCKED`:

<p align="center">
  <img src="docs/images/arquitetura-concorrencia.svg" alt="Arquitetura do Catraca, fluxo de compra concorrente (R07) e worker do gateway assíncrono" width="100%" />
</p>

---

## Ciclo de vida e check-in

As 13 regras inegociáveis do produto (`R01`–`R13`) definem as transições de estado de eventos e ingressos e a precedência exata das 5 verificações de check-in (`R10`):

<p align="center">
  <img src="docs/images/ciclo-vida-ingresso-checkin.svg" alt="Ciclo de vida do evento e ingresso e ordem exata das 5 validações de check-in (R10)" width="100%" />
</p>

---

## Como rodar

### Pré-requisitos

- Docker com Docker Compose (`docker compose` ou `docker-compose`);
- `bash`, `curl` e `openssl` (ou `/dev/urandom`) no host;
- portas `3000` e `3001` livres (configuráveis via variáveis de ambiente).

### Comandos (a partir da raiz do repositório)

| Ação | Comando |
|---|---|
| Subir tudo (Postgres, API, web, migrations e seed) | `./scripts/up.sh` |
| Derrubar tudo o que a subida iniciou | `./scripts/down.sh` |
| Rodar os gates (typecheck da API e da web e testes automatizados com Postgres de teste) | `./scripts/gates.sh` |

A subida não pede nenhum outro passo. Na primeira execução, `scripts/ensure-env.sh` gera um `.env` local (fora do git) com `POSTGRES_PASSWORD` e `JWT_SECRET` aleatórios e o reaproveita depois. A seed é idempotente e pode rodar de novo sem erro. O gateway de pagamento é simulado e não usa chave real.

> [!TIP]
> **Múltiplas cópias em paralelo:** para trocar as portas ou subir duas worktrees ao mesmo tempo, informe `API_PORT`, `WEB_PORT` e `COMPOSE_PROJECT_NAME`:
>
> ```sh
> COMPOSE_PROJECT_NAME=catraca-2 API_PORT=3101 WEB_PORT=3100 ./scripts/up.sh
> ```
>
> Use o mesmo `COMPOSE_PROJECT_NAME` ao executar `./scripts/down.sh` e `./scripts/gates.sh`.

---

## Endereços e credenciais

### Endereços locais

- **`$WEB`** (vitrine e painel): <http://localhost:3000>
- **`$API`** (API e parceiros): <http://localhost:3001> *(rotas de parceiros em `$API/api/partner/...`)*

### Credenciais da seed (`api/src/db/seed.ts`)

| Perfil | E-mail | Senha |
|---|---|---|
| **Organizador A** | `org-a@catraca.local` | `SenhaOrgA123!` |
| **Organizador B** | `org-b@catraca.local` | `SenhaOrgB123!` |
| **Participante** | `participante@catraca.local` | `SenhaPart123!` |

- **Chave de parceiro (`$KEY`, cabeçalho `X-Api-Key`):** `catraca-partner-key-dev-2026`

*(Credenciais exclusivamente de desenvolvimento local criadas automaticamente pela seed idempotente.)*

---

## Waves e mapa dos artefatos

O produto foi entregue em **5 waves** (com a **Wave 4 executada em paralelo** em duas branches simultâneas) e com avaliação independente em worktree e Docker isolados para cada feature:

<p align="center">
  <img src="docs/images/waves-e-avaliacao.svg" alt="Fluxo de entrega das 6 features em 5 waves com Wave 4 paralela e protocolo de avaliação isolada" width="100%" />
</p>

### Documentos centrais

| Artefato | Caminho |
|---|---|
| PRD | [`docs/prd.md`](docs/prd.md) |
| Estado do projeto | [`state.json`](state.json) |
| Guia de operação e regras (R01–R13) | [`AGENTS.md`](AGENTS.md) |
| Mapa dos hashes reescritos | [`docs/historico-de-commits.md`](docs/historico-de-commits.md) |

### Features (`spec.md`, `plan.md`, `contract.md` e `evaluations/`)

| Feature | Wave | Pasta | Relatório aprovado | Merge na `main` |
|---|---|---|---|---|
| **F01** Identidade e acesso | 1 | [`docs/features/F01-identidade-e-acesso/`](docs/features/F01-identidade-e-acesso/) | [`eval-02.md`](docs/features/F01-identidade-e-acesso/evaluations/eval-02.md) | — |
| **F02** Gestão de eventos e vitrine | 2 | [`docs/features/F02-gestao-de-eventos-e-vitrine/`](docs/features/F02-gestao-de-eventos-e-vitrine/) | [`eval-02.md`](docs/features/F02-gestao-de-eventos-e-vitrine/evaluations/eval-02.md) *(o `eval-01.md` reprovou)* | — |
| **F03** Compras, gateway e concorrência | 3 | [`docs/features/F03-compras-gateway-e-concorrencia/`](docs/features/F03-compras-gateway-e-concorrencia/) | [`eval-01.md`](docs/features/F03-compras-gateway-e-concorrencia/evaluations/eval-01.md) | — |
| **F04** API de parceiros | 4 *(paralela)* | [`docs/features/F04-api-de-parceiros/`](docs/features/F04-api-de-parceiros/) | [`eval-01.md`](docs/features/F04-api-de-parceiros/evaluations/eval-01.md) | [`039d719`](https://github.com/realcaldeira/mba-ia-desafio-catraca/commit/039d719) (`feature/F04-api-de-parceiros`) |
| **F05** Check-in e painel | 4 *(paralela)* | [`docs/features/F05-checkin-e-painel/`](docs/features/F05-checkin-e-painel/) | [`eval-01.md`](docs/features/F05-checkin-e-painel/evaluations/eval-01.md) | [`46d6a7d`](https://github.com/realcaldeira/mba-ia-desafio-catraca/commit/46d6a7d) (`feature/F05-checkin-e-painel`) |
| **F06** Cancelamento de eventos | 5 | [`docs/features/F06-cancelamento-de-eventos/`](docs/features/F06-cancelamento-de-eventos/) | [`eval-01.md`](docs/features/F06-cancelamento-de-eventos/evaluations/eval-01.md) | [`8bb68ff`](https://github.com/realcaldeira/mba-ia-desafio-catraca/commit/8bb68ff) (`feature/F06-cancelamento-de-eventos`) |

> [!NOTE]
> **Wave paralela:** F04 e F05 foram implementadas ao mesmo tempo, em branches separadas (`feature/F04-api-de-parceiros` e `feature/F05-checkin-e-painel`), e integradas na `main` nos merges [`039d719`](https://github.com/realcaldeira/mba-ia-desafio-catraca/commit/039d719) e [`46d6a7d`](https://github.com/realcaldeira/mba-ia-desafio-catraca/commit/46d6a7d). O primeiro commit de cada branch é anterior ao último commit da outra.

**Código-fonte:** backend em [`api/`](api/), frontend em [`web/`](web/) e harness em [`scripts/`](scripts/).

---

## Decisões

- **Stack:** API em Fastify 5 com TypeScript e PostgreSQL 16 (`pg`, sem ORM), web em React 19 com Vite e TypeScript servida por Nginx, tudo em Docker Compose. Uma única linguagem nas duas pontas, tipos checados nos gates, SQL explícito onde a regra de estoque precisa de transação e lock, e subida com um comando sem nada instalado além do Docker.
- **R07 sob concorrência:** toda compra, da vitrine ou da API de parceiros, passa pelo mesmo `purchaseTicket` (`api/src/services/purchase.service.ts`). Ele abre uma transação, trava a linha do evento com `SELECT ... FOR UPDATE`, conta os ingressos `pending` e `confirmed` e só insere o novo ingresso se ainda houver vaga. Compras do mesmo evento ficam serializadas pelo lock, e compras de eventos diferentes seguem em paralelo. Cancelamento, edição de lotação, check-in e o worker do gateway travam a mesma linha, então nenhum deles cruza com uma compra no meio. Rajadas de 30 compras simultâneas em eventos com lotação 5 deram sempre `5 × 202` e `25 × 409`.
- **Resposta assíncrona do gateway:** a compra responde `202` com o ingresso `pending` e, na mesma transação, grava um job em `payment_jobs` com a decisão do cartão simulado e o horário em que ela deve ser aplicada (`2–5 s` ou `30–40 s`, conforme o final do cartão). Um worker dentro da API (`api/src/services/gateway.worker.ts`) busca os jobs vencidos com `FOR UPDATE SKIP LOCKED` e muda o ingresso só se ele ainda estiver `pending` e o evento ainda estiver publicado. Por isso uma resposta tardia não mexe em ingresso de evento cancelado, e o job sobrevive a reinício da API. Os gates encurtam os atrasos por variáveis de ambiente; o modo padrão usa os tempos reais.
- **Avaliação isolada do implementador:** cada feature foi implementada por um agente e avaliada por outro, com contexto novo, numa worktree própria criada a partir do commit avaliado e com um ambiente Docker separado (`COMPOSE_PROJECT_NAME` e portas próprias). O avaliador leu só o PRD, a spec, o plano, o contrato e o enunciado, rodou o harness e cada item do contrato e escreveu o relatório com data, commit, ferramenta, modelo e veredito por item com evidência. O relatório entra no repositório num único commit e não é editado depois. Uma reprovação gera correção e um novo relatório (`eval-02.md`), como aconteceu na F02.
- **Risco conhecido:** ingressos `pending` ocupam vaga até o gateway responder (R06 e R08). Muitas compras com cartão de resposta lenta podem segurar o estoque por até 40 s; não há limite de taxa por comprador no MVP.
