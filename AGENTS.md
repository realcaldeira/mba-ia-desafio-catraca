# AGENTS.md — Catraca

Guia de entrada para agentes que implementam, integram ou avaliam features do produto **Catraca**.

## Comandos do Harness

Execute sempre a partir da raiz do repositório:

- **Subir ambiente completo (db + api + web + migrations + seed idempotente):**
  ```sh
  ./scripts/up.sh
  ```
  Endereços após subir:
  - Produto Web (`$WEB`): `http://localhost:3000`
  - API / API de Parceiros (`$API`): `http://localhost:3001`

- **Derrubar tudo que a subida iniciou:**
  ```sh
  ./scripts/down.sh
  ```

- **Rodar os gates (build, typecheck API/Web e suíte automatizada com Postgres de teste):**
  ```sh
  ./scripts/gates.sh
  ```

- **Portas e cópias em paralelo:** `API_PORT` (padrão `3001`) e `WEB_PORT` (padrão `3000`) trocam as portas do host; com `COMPOSE_PROJECT_NAME` distinto, duas cópias (worktrees) sobem juntas, ex.: `COMPOSE_PROJECT_NAME=catraca-f04 API_PORT=3101 WEB_PORT=3100 ./scripts/up.sh` (use o mesmo `COMPOSE_PROJECT_NAME` no `down.sh` e no `gates.sh`).

- **Segredos locais:** `up.sh`, `down.sh` e `gates.sh` geram automaticamente, via `scripts/ensure-env.sh`, um `.env` local (fora do git) com `POSTGRES_PASSWORD` e `JWT_SECRET` aleatórios quando ele não existe e o reaproveitam depois, porque o volume do Postgres guarda a senha da primeira inicialização.

## Credenciais da Seed e Parceiro

A seed (`api/src/db/seed.ts`) é idempotente e roda automaticamente em `./scripts/up.sh`:

- **Organizador A:** `org-a@catraca.local` / `SenhaOrgA123!`
- **Organizador B:** `org-b@catraca.local` / `SenhaOrgB123!`
- **Participante:** `participante@catraca.local` / `SenhaPart123!`
- **Chave de Parceiro (`X-Api-Key` / `$KEY`):** `catraca-partner-key-dev-2026`

## Regras Inegociáveis do Produto (R01–R13)

- **R01:** Evento tem nome, data/hora de início futura (na criação e edição), local, lotação inteira >= 1 e preço > 0.
- **R02:** Evento nasce `draft`. Só `published` aparece na vitrine e na listagem da API de parceiros e aceita compras.
- **R03:** Lotação nunca pode ficar menor que vagas ocupadas (`pending + confirmed`). Mudança de preço vale só para compras posteriores (`tickets.price_cents` é snapshot da compra).
- **R04:** Cada evento tem URL própria de gestão (`/organizer/events/:eventId`).
- **R05:** Vagas ocupadas = `pending + confirmed`. Vagas disponíveis = `capacity - occupied` (ou `0` se `cancelled`).
- **R06:** Cada compra é de 1 ingresso, nasce `pending`, já ocupa vaga e responde `202` sem esperar o gateway.
- **R07:** Sem vaga, vitrine exibe `Ingressos esgotados` e API responde `409 {"error":"sold_out"}`. Concorrência serializada por `SELECT ... FOR UPDATE` na linha do evento no PostgreSQL.
- **R08:** Gateway simulado (`0001` aprova 2–5s, `0002` recusa 2–5s, `0003` aprova 30–40s, `0004` recusa 30–40s, outro final de 16 dígitos recusa 2–5s). Recusa libera vaga.
- **R09:** Código único por ingresso. Participante vê evento, status em português (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`) e código em `Meus ingressos`.
- **R10:** Check-in avalia nesta ordem exata:
  1. Código inexistente ou de outro evento -> `Ingresso inválido para este evento`
  2. Evento cancelado -> `Evento cancelado`
  3. Ingresso não confirmado -> `Ingresso não confirmado`
  4. Ingresso já utilizado -> `Ingresso já utilizado`
  5. Caso contrário -> `Entrada liberada`
- **R11:** Cancelamento é irreversível: sai da vitrine/API, bloqueia edição/republicação/compras (`404 event_not_available`), em até 10s `confirmed -> refunded` e `pending -> cancelled`, e respostas tardias do gateway não alteram o status.
- **R12:** Painel do evento consolida vitrine + API: `Confirmados` (inclui check-ins), `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita` (preço vigente em cada compra confirmada) e `Estornados`.
- **R13:** Organizador só vê e opera os próprios eventos (lista e URL direta). Visitante e participante não acessam área de organizador.

## Convenções de Engenharia e Avaliação

1. **Avaliação independente:** Quem implementou não avalia. Cada relatório vai em um novo arquivo `evaluations/eval-0N.md` na pasta da feature e não deve ser editado após o commit que o criou.
2. **Estado do projeto:** Atualize `state.json` ao concluir cada feature apontando para o relatório mais recente aprovado.
3. **Sem poluição de histórico:** Não incluir trailers `Co-Authored-By` ou menções desnecessárias em mensagens de commit.

## Mapa dos Artefatos

- **PRD:** `docs/prd.md`
- **Estado do projeto:** `state.json`
- **Features (spec, plano, contrato e relatórios):**
  - `F01`: `docs/features/F01-identidade-e-acesso/`
  - `F02`: `docs/features/F02-gestao-de-eventos-e-vitrine/`
  - `F03`: `docs/features/F03-compras-gateway-e-concorrencia/`
  - `F04`: `docs/features/F04-api-de-parceiros/`
  - `F05`: `docs/features/F05-checkin-e-painel/`
  - `F06`: `docs/features/F06-cancelamento-de-eventos/`
- **Código-fonte:**
  - Backend (Fastify + TypeScript + PostgreSQL): `api/`
  - Frontend (React + Vite + TypeScript + Nginx): `web/`
  - Scripts de harness: `scripts/`
