# PRD — Catraca (MVP)

## 1. Visão Geral

A **Catraca** é uma plataforma de venda de ingressos para eventos pequenos (shows em bar, workshops, meetups). Este PRD organiza o MVP em **6 features** conectadas por contratos explícitos (`Provides` / `Consumes`), executadas em **5 waves** (com a **Wave 4 paralela**) e verificadas contra as regras **R01–R13** do brief.

---

## 2. Features, Provisões e Consumos

### F01 — Identidade e Acesso (`F01-identidade-e-acesso`)
- **Provides:**
  - Modelo de usuários (`organizer`, `participant`), hash de senha e seed idempotente (Organizador A, Organizador B e Participante).
  - Cadastro de participante (`POST /api/auth/register`), login/logout com cookie HTTP-only JWT (`POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`).
  - Middleware de autenticação/autorização por perfil (`requireOrganizer`, `requireParticipant`) e middleware de chave de parceiro (`requirePartnerApiKey` via header `X-Api-Key`).
  - Shell web inicial (navegação, contexto de sessão, telas de login e cadastro de participante, proteção de rotas `/organizer/*` e `/my-tickets`).
- **Consumes:** Nenhum (fundação).

### F02 — Gestão de Eventos e Vitrine (`F02-gestao-de-eventos-e-vitrine`)
- **Provides:**
  - Modelo e migração de `events` (`draft`, `published`, `cancelled`), cálculo de `occupiedSeats` / `availableSeats` (R05).
  - Endpoints do organizador para criar, listar os próprios, visualizar detalhe, editar e publicar eventos, impondo R01, R02, R03 e R13.
  - Endpoints públicos da vitrine (`GET /api/events`, `GET /api/events/:eventId`) exibindo exclusivamente eventos `published` (R02).
  - Páginas Web: Vitrine (`/`), Detalhe do evento (`/events/:eventId`), Lista do organizador (`/organizer`), Criação e Página de gestão com URL própria (`/organizer/events/:eventId`, R04) e isolamento de acesso (R13).
- **Consumes:** `F01` (sessão autenticada, perfis `organizer`/`participant`, usuários da seed).

### F03 — Compras, Gateway Simulado e Concorrência (`F03-compras-gateway-e-concorrencia`)
- **Provides:**
  - Modelo e migração de `tickets` e `payment_jobs`.
  - Motor transacional `PurchaseService.purchaseTicket` com `SELECT ... FOR UPDATE` na linha do evento, garantindo serialização sob concorrência (R07), snapshot de `price_cents` vigente no momento da compra (R03), geração de código único de 8 caracteres (R09) e resposta imediata `pending` (R06).
  - Gateway simulado e worker assíncrono (`GatewayWorker`) processando os finais `0001`–`0004` e demais dígitos nos atrasos configurados, atualizando `confirmed` / `declined` e liberando vaga na recusa (R08).
  - Endpoint `POST /api/events/:eventId/purchases` e `GET /api/my-tickets`, além da compra na vitrine (exibindo `Ingressos esgotados` sem vaga, R07) e da tela `Meus ingressos` (`/my-tickets`, R09).
- **Consumes:** `F01` (usuário autenticado para vitrine), `F02` (tabela `events`, regras de status `published`, `capacity`, `price_cents` e cálculo de vagas).

### F04 — API de Parceiros (`F04-api-de-parceiros`)
- **Provides:**
  - Contrato fixo autenticado por `X-Api-Key`:
    - `GET /api/partner/events`
    - `POST /api/partner/events/:eventId/purchases` (validação 422 -> 404 -> 409 -> 202)
    - `GET /api/partner/tickets/:ticketId` (consulta ingressos de qualquer canal)
  - Suíte automatizada de contrato HTTP e teste de carga concorrente (30 requisições simultâneas em múltiplas rodadas).
- **Consumes:** `F01` (`requirePartnerApiKey`), `F02` (listagem/disponibilidade de eventos `published`), `F03` (`PurchaseService.purchaseTicket` e repositório de `tickets`).

### F05 — Check-in e Painel do Evento (`F05-checkin-e-painel`)
- **Provides:**
  - `CheckinService.checkIn` aplicando estritamente a ordem de mensagens de R10 e marcando `checked_in = true` apenas em `Entrada liberada`.
  - `DashboardService.getEventDashboard` consolidando vitrine + API com as 6 métricas de R12 (`confirmed`, `pending`, `checkIns`, `availableSeats`, `revenueCents`, `refunded`).
  - Rotas autenticadas para o organizador dono (`POST /api/organizer/events/:eventId/checkin`, `GET /api/organizer/events/:eventId/dashboard`, R13) e componentes integrados à página `/organizer/events/:eventId`.
- **Consumes:** `F01` (`requireOrganizer`), `F02` (ownership de evento e página `/organizer/events/:eventId`), `F03` (registros `tickets` de ambos os canais com `status`, `price_cents`, `code` e `checked_in`).

### F06 — Cancelamento de Eventos (`F06-cancelamento-de-eventos`)
- **Provides:**
  - `CancelService.cancelEvent` e endpoint `POST /api/organizer/events/:eventId/cancel` com lock exclusivo no evento:
    - Transição irreversível do evento para `cancelled` (R11).
    - Atualização atômica (muito abaixo de 10s) de ingressos `confirmed -> refunded` e `pending -> cancelled`.
    - Blindagem definitiva no `GatewayWorker` e `EventService` contra mutações tardias de gateway ou edição/republicação pós-cancelamento.
  - Botão `Cancelar evento` e bloqueio de formulário de edição/publicação na página `/organizer/events/:eventId`.
- **Consumes:** `F02` (estado/edição de eventos e vitrine), `F03` (`tickets` e `GatewayWorker`), `F04` (comportamento da API de parceiros pós-cancelamento), `F05` (comportamento de check-in e painel pós-cancelamento).

---

## 3. Grafo de Dependências e Waves

```mermaid
flowchart LR
  F01["F01: Identidade e Acesso"]
  F02["F02: Eventos e Vitrine"]
  F03["F03: Compras e Gateway"]
  F04["F04: API de Parceiros"]
  F05["F05: Check-in e Painel"]
  F06["F06: Cancelamento de Eventos"]

  F01 --> F02
  F01 --> F03
  F02 --> F03
  F01 --> F04
  F02 --> F04
  F03 --> F04
  F01 --> F05
  F02 --> F05
  F03 --> F05
  F02 --> F06
  F03 --> F06
  F04 --> F06
  F05 --> F06
```

### Arestas do Grafo (Dependências)
1. `F01 -> F02`
2. `F01 -> F03`
3. `F02 -> F03`
4. `F01 -> F04`
5. `F02 -> F04`
6. `F03 -> F04`
7. `F01 -> F05`
8. `F02 -> F05`
9. `F03 -> F05`
10. `F02 -> F06`
11. `F03 -> F06`
12. `F04 -> F06`
13. `F05 -> F06`

### Plano de Waves
- **Wave 1 (Sequencial):** `F01`
- **Wave 2 (Sequencial):** `F02`
- **Wave 3 (Sequencial):** `F03`
- **Wave 4 (Paralela — 2 branches/worktrees simultâneos):** `F04` e `F05`
- **Wave 5 (Sequencial):** `F06`

---

## 4. Critérios de Aceite por Feature (Rastreabilidade R01–R13)

### F01 — Identidade e Acesso
- **F01-AC-1:** Seed idempotente cria Organizador A, Organizador B e Participante sem erro ao executar repetidamente.
- **F01-AC-2:** Participante consegue se cadastrar com nome, e-mail e senha, fazer login e fazer logout pela interface e API.
- **F01-AC-3 (R13):** Rotas de organizador rejeitam visitante (401) e participante (403); interface impede acesso não autorizado à área de organizador.
- **F01-AC-4:** Middleware `requirePartnerApiKey` rejeita ausência ou chave `X-Api-Key` inválida com `401 {"error":"unauthorized"}`.

### F02 — Gestão de Eventos e Vitrine
- **F02-AC-1 (R01):** Criação e edição de evento validam nome, data/hora futura, local, lotação inteira `>= 1` e preço `> 0`; datas no passado são rejeitadas.
- **F02-AC-2 (R02):** Evento recém-criado nasce como `draft`, não aparece na vitrine (`GET /api/events`) e passa a aparecer somente após publicado.
- **F02-AC-3 (R03, R05):** Reduzir lotação abaixo de `pending + confirmed` é rejeitado; aumentar é aceito; mudança de preço não altera compras anteriores.
- **F02-AC-4 (R04, R13):** Cada evento possui página de gestão em `/organizer/events/:eventId`; Organizador B não vê eventos de Organizador A na lista nem ao abrir a URL direta, e visitante/participante não veem nenhum dado do evento nessa URL.

### F03 — Compras, Gateway Simulado e Concorrência
- **F03-AC-1 (R06, R09):** Compra na vitrine exige apenas cartão (16 dígitos), nasce `pending`, ocupa vaga imediatamente, responde sem esperar o gateway e gera código único exibido em `Meus ingressos` com nome do evento, status em português (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`) e código.
- **F03-AC-2 (R08):** Cartão final `0001` confirma em 2–5s; `0002` e outros finais recusam em 2–5s; `0003` confirma em 30–40s; `0004` recusa em 30–40s; recusa libera a vaga imediatamente ao atualizar para `declined`.
- **F03-AC-3 (R05, R07):** Sem vaga disponível (`availableSeats === 0`), a vitrine exibe `Ingressos esgotados` e impede a compra; sob compras simultâneas, as vagas ocupadas nunca excedem a lotação.
- **F03-AC-4 (R03):** Cada ticket grava `price_cents` vigente no instante da compra.

### F04 — API de Parceiros
- **F04-AC-1 (R02, R05):** `GET /api/partner/events` retorna apenas eventos publicados e não cancelados com `{ id, name, startsAt, priceCents, availableSeats }`.
- **F04-AC-2 (R06, R07):** `POST /api/partner/events/:eventId/purchases` verifica nesta ordem após `X-Api-Key`: `422 invalid_request` (campo faltando, e-mail inválido, cartão sem 16 dígitos), `404 event_not_available` (inexistente/rascunho/cancelado), `409 sold_out` (sem vaga), `202 { ticketId, code, status: "pending" }`.
- **F04-AC-3 (R07):** Em duas rodadas independentes em eventos novos com lotação 5, 30 compras simultâneas na API retornam exatamente 5 respostas `202` e 25 respostas `409`.
- **F04-AC-4 (R09):** `GET /api/partner/tickets/:ticketId` retorna `{ ticketId, code, eventId, status, checkedIn }` para ingressos de qualquer canal ou `404 {"error":"ticket_not_found"}`.

### F05 — Check-in e Painel do Evento
- **F05-AC-1 (R10):** O check-in na página de gestão avalia estritamente nesta ordem:
  1. código inexistente ou de outro evento -> `Ingresso inválido para este evento`
  2. evento cancelado -> `Evento cancelado`
  3. ingresso não confirmado -> `Ingresso não confirmado`
  4. ingresso já utilizado -> `Ingresso já utilizado`
  5. válido -> `Entrada liberada` (e marca `checkedIn = true`)
- **F05-AC-2 (R12):** O painel na página de gestão consolida vendas da vitrine e da API exibindo `Confirmados` (inclui check-ins), `Pendentes`, `Check-ins`, `Vagas disponíveis` (R05), `Receita` (soma do `price_cents` vigente em cada compra confirmada) e `Estornados`.
- **F05-AC-3 (R13):** Somente o organizador dono do evento consegue consultar o painel e executar check-in.

### F06 — Cancelamento de Eventos
- **F06-AC-1 (R11):** Organizador dono cancela evento publicado; o evento torna-se `cancelled` de forma irreversível, não podendo ser editado nem republicado, e desaparece imediatamente da vitrine e da API de parceiros.
- **F06-AC-2 (R11):** Em até 10 segundos após o cancelamento, ingressos `confirmed` passam a `refunded` e ingressos `pending` passam a `cancelled`.
- **F06-AC-3 (R08, R11):** Respostas do gateway simulado (ex.: cartão `0003` de 30–40s) que cheguem após o cancelamento não alteram o status de nenhum ingresso (`cancelled` permanece `cancelled`; `refunded` permanece `refunded`).
- **F06-AC-4 (R05, R10, R12):** Após cancelamento, `availableSeats` passa a `0`, compras pela API retornam `404 event_not_available`, check-in exibe `Evento cancelado` e o painel exibe `Confirmados 0`, `Pendentes 0`, `Check-ins 0`, `Vagas disponíveis 0`, `Receita R$ 0,00` e `Estornados` igual ao total estornado.

---

## 5. Critérios Cross-Feature (Cobertura Completa do Grafo)

- **CF-01 (`F01 -> F02`):** Usuário autenticado pela sessão de `F01` só acessa e opera eventos se for `organizer` dono em `F02` (R13).
- **CF-02 (`F01 -> F03`):** Novo participante cadastrado pela interface (`F01`) realiza compra na vitrine e visualiza o ingresso atualizado em `Meus ingressos` (`F03`, R09).
- **CF-03 (`F02 -> F03`):** Alterar preço de evento publicado (`F02`) preserva o preço antigo nos ingressos anteriores e aplica o novo apenas às compras posteriores (`F03`, R03); tentar reduzir lotação abaixo de `pending + confirmed` criados em `F03` é bloqueado por `F02` (R03, R05).
- **CF-04 (`F01 -> F04`):** Middleware `requirePartnerApiKey` (`F01`) bloqueia com `401 unauthorized` requisições sem `X-Api-Key` ou com chave inválida nas 3 rotas de `F04`.
- **CF-05 (`F02 -> F04`):** Evento em `draft` (`F02`) não aparece em `GET /api/partner/events` e responde `404 event_not_available` em `F04`; ao publicar em `F02`, aparece imediatamente em `F04` (R02).
- **CF-06 (`F03 -> F04`):** Compra pendente via API (`F04`) ocupa vaga no motor transacional de `F03`, bloqueia compra simultânea na vitrine com `Ingressos esgotados` (`F03`, R07) e, quando recusada pelo gateway de `F03`, libera a vaga de volta em `GET /api/partner/events` (`F04`, R08). Ingressos da vitrine também são consultáveis em `GET /api/partner/tickets/:ticketId`.
- **CF-07 (`F01 -> F05`):** Organizador B (`F01`) não consegue ler painel nem operar check-in de evento do Organizador A em `F05` (R13).
- **CF-08 (`F02 -> F05`):** A página `/organizer/events/:eventId` criada em `F02` renderiza os dados do painel e o formulário de check-in de `F05` sincronizados com `capacity` e status do evento (R04).
- **CF-09 (`F03 -> F05`):** Compras feitas na vitrine e na API (`F03`/`F04`) somam igualmente no painel (`F05`, R12) respeitando o preço de cada compra (`F03`), e o código gerado em `F03`/`F04` valida no check-in de `F05` (R10) e impede uso em evento de outro organizador.
- **CF-10 (`F02 -> F06`):** Cancelar evento em `F06` muda seu status em `F02` para `cancelled`, removendo-o da vitrine e bloqueando edição/republicação na API e na UI (R11).
- **CF-11 (`F03 -> F06`):** Ao cancelar um evento em `F06` antes do término de um cartão lento (`0003`), `F06` marca o ingresso como `cancelled` e o `GatewayWorker` de `F03` descarta a aprovação tardia sem alterar o ingresso (R11).
- **CF-12 (`F04 -> F06`):** Após cancelamento em `F06`, `GET /api/partner/events` não lista o evento, `POST /api/partner/events/:eventId/purchases` retorna `404 event_not_available` e `GET /api/partner/tickets/:ticketId` retorna `cancelled`/`refunded` (R11).
- **CF-13 (`F05 -> F06`):** Após cancelamento em `F06`, o check-in em `F05` retorna `Evento cancelado` e o painel de `F05` exibe `Confirmados 0`, `Pendentes 0`, `Vagas disponíveis 0`, `Receita R$ 0,00` e `Estornados` atualizado (R10, R11, R12).

---

## 6. Fora de Escopo

- Deploy em nuvem ou qualquer ambiente além do local em Docker Compose.
- Gateway de pagamento real, envio de e-mails ou notificações push.
- Aplicativo mobile e refinamento estético/visual além da clareza funcional dos rótulos e fluxos.
- Auto-cadastro de organizador pelo produto (apenas via seed).
- Compra de múltiplos ingressos em uma única transação, mapa de assentos numerados, cancelamento ou transferência de ingresso pelo participante.
- Atualização em tempo real por WebSocket/SSE (recarregar a página ou reconsultar a API basta).
- Fuso horário por evento: a data é digitada e exibida no fuso do navegador e gravada em UTC, sem conversão por região.
