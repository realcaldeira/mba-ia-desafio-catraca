# Relatório de avaliação — F06: Cancelamento de Eventos (eval-01)

- **Feature avaliada:** F06 — Cancelamento de Eventos (`docs/features/F06-cancelamento-de-eventos/`)
- **Data e hora da avaliação:** 2026-12-10T06:59:41-03:00
- **Commit avaliado:** `3bee2e4fdfc56ff9bf958ea1a550163408649129` (`3bee2e4`, cabeça de `feature/F06-cancelamento-de-eventos`, com F01 a F05 já integradas)
- **Ferramenta:** Claude Code (subagente avaliador com contexto novo)
- **Modelo:** Claude Opus 5.5 (claude-opus-5-5)
- **Veredito geral:** **APPROVED**

## Ambiente e método

- Worktree própria e destacada no commit avaliado (sem `.env` prévio; o `ensure-env.sh` gerou os segredos). Ambiente subido com
  `COMPOSE_PROJECT_NAME=catraca-aval-f06 API_PORT=3151 WEB_PORT=3150 ./scripts/up.sh` (saída: `WEB: http://localhost:3150`, `API: http://localhost:3151`).
- Gateway no modo padrão do `docker-compose.yml`: `GATEWAY_FAST_MIN_MS=2000`, `GATEWAY_FAST_MAX_MS=3500`, `GATEWAY_SLOW_MIN_MS=31000`, `GATEWAY_SLOW_MAX_MS=36000` (dentro de 2–5 s e 30–40 s). Nenhum atraso foi encurtado: todas as esperas abaixo são reais.
- Rotas das telas chamadas pelo Nginx da web (`$WEB/api/...`, o mesmo caminho relativo que `web/src/lib/api.ts` usa), com sessão por cookie de `POST /api/auth/login` / `POST /api/auth/register`. API de parceiros chamada em `$API` com `X-Api-Key: catraca-partner-key-dev-2026`.
- O fluxo inteiro (passos 2 a 16 do enunciado e os itens do contrato) rodou num único roteiro bash de rascunho, fora do repositório, com horário de cada chamada; consultas SQL via `docker compose exec -T db psql`.
- Identificadores da rodada: `E1=evt_de7a1512e2a4`, `E2=evt_90d189f9856f` (B), `E3=evt_b0aefc8f4be7`, `E4=evt_75696baf884b`, `E5=evt_b507d0146102`, `E6=evt_933ee19aeadb` (extra), `E7=evt_46c33f9557fb` (extra); `T2=tkt_abd3031d9b13`, `T3=tkt_3694fa0a9bca`, `T4=tkt_2b807546cb19`, `T5=tkt_b7465b2c1461`, `T6=tkt_2686b2921b63`; `C1=M37ZTR89`, `C2=R7FCMYEA`, `C3=3NABK3AG`, `C6=VU68EVDP`.

## Código da feature (diff `337dc69..3bee2e4`)

```
api/src/__tests__/f06-cancel.test.ts       | 402 +++
api/src/app.ts                             |   2 +   (registra cancelRoutes)
api/src/routes/cancel.routes.ts            |  27 ++  (POST /api/organizer/events/:eventId/cancel, preHandler requireOrganizer)
api/src/services/cancel.service.ts         |  75 ++
web/src/pages/OrganizerEventManagePage.tsx |  81 ++
web/src/styles.css                         |  14 +
```

- `cancel.service.ts`: uma transação com `SELECT * FROM events WHERE id = $1 FOR UPDATE`; 404 `event_not_found`, 403 `forbidden` (outro dono), 409 `event_cannot_be_cancelled` (status diferente de `published`); depois `UPDATE events SET status='cancelled'`, `UPDATE tickets SET status='refunded' ... AND status='confirmed'`, `UPDATE tickets SET status='cancelled' ... AND status='pending'` e `COMMIT`.
- `gateway.worker.ts` (F03, sem alteração): trava o evento com `FOR UPDATE` antes de aplicar a decisão e só atualiza `WHERE id = $1 AND status = 'pending' AND EXISTS (... e.status = 'published')`. Como o cancelamento e o worker disputam o mesmo lock do evento, a aprovação tardia encontra o ingresso `cancelled` em evento `cancelled` e não muda nada.
- `event.service.ts` (F02) já bloqueia `PUT` e `publish` com `409 event_cancelled`; `purchase.service.ts` exige `published` (`404 event_not_available`).
- Tela `OrganizerEventManagePage.tsx`: botão `Cancelar evento` só com `status === 'published'`, confirmação (`Confirmar cancelamento` / `Voltar`) que chama `POST /api/organizer/events/${eventId}/cancel`; com `status === 'cancelled'` mostra `Evento cancelado. Esta ação é irreversível: o evento não pode ser editado nem republicado.`, não renderiza o formulário `Editar evento` (`{event.status !== 'cancelled' && (...)}`) nem o botão `Publicar evento` (só em `draft`). Painel e formulário de check-in continuam na página (o check-in devolve `Evento cancelado`, o que R10 admite).
- Bundle servido pela web conferido (`/assets/index-PH9TuueE.js`): contém `Cancelar evento`, `Confirmar cancelamento`, `/cancel`, `não pode ser editado nem`, `estornado` e `cancelado`.

---

## F06-C1: Cancelamento irreversível e remoção da vitrine/API/edição (R11, CF-10, CF-12) — **PASS**

Preparação (passo 12): E3 criado e publicado pelo Organizador A, lotação 5, R$ 50,00.

```
[07:02:58] POST 3150/api/organizer/events/evt_b0aefc8f4be7/publish  (a.jar)
  -> HTTP 200 {"event":{...,"capacity":5,"priceCents":5000,"status":"published","occupiedSeats":0,"availableSeats":5}}
[07:03:02] POST 3150/api/organizer/events/evt_b0aefc8f4be7/cancel  (a.jar)
  -> HTTP 200 {"event":{"id":"evt_b0aefc8f4be7",...,"status":"cancelled","occupiedSeats":0,"availableSeats":0}}
```

Depois do cancelamento:

```
GET $WEB/api/events (deslogado)                    -> E3 na vitrine? 0
[07:03:02] GET 3150/api/events/evt_b0aefc8f4be7     -> HTTP 404 {"error":"event_not_found"}   (tela de detalhe: "Evento indisponível")
GET $API/api/partner/events                        -> E3 na API de parceiros? 0
[07:03:02] POST $API/api/partner/events/evt_b0aefc8f4be7/purchases {"buyerEmail":"pos@example.com","cardNumber":"4000000000000001"} key=ok
  -> HTTP 404 {"error":"event_not_available"}
[07:03:02] POST 3150/api/events/evt_b0aefc8f4be7/purchases {"cardNumber":"4000000000000001"} (participante)
  -> HTTP 404 {"error":"event_not_available"}
[07:03:02] PUT 3150/api/organizer/events/evt_b0aefc8f4be7 {"name":"E3 editado",...,"capacity":10,"priceCents":6000} (a.jar)
  -> HTTP 409 {"error":"event_cancelled"}
[07:03:02] POST 3150/api/organizer/events/evt_b0aefc8f4be7/publish  (a.jar)
  -> HTTP 409 {"error":"event_cancelled"}
[07:03:02] POST 3150/api/organizer/events/evt_b0aefc8f4be7/cancel  (a.jar)
  -> HTTP 409 {"error":"event_cannot_be_cancelled"}
[07:03:02] GET 3150/api/organizer/events/evt_b0aefc8f4be7  (a.jar)
  -> HTTP 200 {"event":{...,"status":"cancelled","occupiedSeats":0,"availableSeats":0}}
db: event=cancelled
```

Irreversível também depois de derrubar e subir de novo (passo 17): `evt_b0aefc8f4be7|cancelled`, `VU68EVDP|refunded`, `QEWW94DQ|cancelled`.

Acesso ao cancelamento (evento extra E6, publicado com ingressos):

```
POST .../events/evt_933ee19aeadb/cancel  (rascunho, a.jar)    -> HTTP 409 {"error":"event_cannot_be_cancelled"}
POST .../events/evt_933ee19aeadb/cancel  (Organizador B)      -> HTTP 403 {"error":"forbidden"}
POST .../events/evt_933ee19aeadb/cancel  (participante seed)  -> HTTP 403 {"error":"forbidden"}
POST .../events/evt_933ee19aeadb/cancel  (visitante)          -> HTTP 401 {"error":"unauthorized"}
POST .../events/evt_naoexiste/cancel     (a.jar)              -> HTTP 404 {"error":"event_not_found"}
db E6 apos tentativas negadas: published
```

UI: a página de gestão em evento cancelado não renderiza o formulário de edição nem o botão de publicar e exibe o aviso de evento cancelado (código citado acima). Se algo tentasse salvar, o `PUT` ainda cairia no `409 event_cancelled`, que a tela traduz em `Evento cancelado não pode ser editado.`

**Conclusão:** E3 sai da vitrine e de `/api/partner/events`, a compra pela API responde `404 {"error":"event_not_available"}` e edição e republicação são bloqueadas com `409` na API e escondidas na UI.

## F06-C2: Transição rápida (<10 s) e imunidade ao gateway tardio (R08, R11, CF-11, CF-12) — **PASS**

Compras antes do cancelamento (tempos reais do gateway):

```
[07:02:58] POST $API/api/partner/events/evt_b0aefc8f4be7/purchases {"buyerEmail":"t5@example.com","cardNumber":"4000000000000003"} key=ok
  -> HTTP 202 {"ticketId":"tkt_b7465b2c1461","code":"QEWW94DQ","status":"pending"}
[07:02:59] POST $API/api/partner/events/evt_b0aefc8f4be7/purchases {"buyerEmail":"t6@example.com","cardNumber":"4000000000000001"} key=ok
  -> HTTP 202 {"ticketId":"tkt_2686b2921b63","code":"VU68EVDP","status":"pending"}
  T6=confirmed em t+2.9s (desde a compra de T5); T5=pending
job QEWW94DQ decision=confirmed delay_s=33.9 processed=false     (T5: aprovação marcada para 33,9 s após a compra)
job VU68EVDP decision=confirmed delay_s=2.3 processed=true
[07:03:02] GET 3150/api/organizer/events/evt_b0aefc8f4be7/dashboard
  -> HTTP 200 {"confirmed":1,"pending":1,"checkIns":0,"availableSeats":3,"revenueCents":5000,"refunded":0}
  cancelando em t+3.2s da compra de T5
```

Logo após o cancelamento:

```
[07:03:02] GET $API/api/partner/tickets/tkt_2686b2921b63
  -> HTTP 200 {"ticketId":"tkt_2686b2921b63","code":"VU68EVDP","eventId":"evt_b0aefc8f4be7","status":"refunded","checkedIn":false}
  (t+0.1s do cancelamento)
[07:03:02] GET $API/api/partner/tickets/tkt_b7465b2c1461
  -> HTTP 200 {"ticketId":"tkt_b7465b2c1461","code":"QEWW94DQ","eventId":"evt_b0aefc8f4be7","status":"cancelled","checkedIn":false}
  (t+0.1s do cancelamento)
db: QEWW94DQ cancelled updated_at=10:03:02.109 (UTC)
db: VU68EVDP refunded  updated_at=10:03:02.109 (UTC)
```

Prova de que a resposta tardia do cartão `0003` não altera o status (observação a cada ~4 s até 45 s da compra de T5; `job_T5_processado` é `payment_jobs.processed_at IS NOT NULL`):

```
  t+3.9s  (compra T5) T5=cancelled T6=refunded job_T5_processado=f
  t+16.6s (compra T5) T5=cancelled T6=refunded job_T5_processado=f
  t+29.4s (compra T5) T5=cancelled T6=refunded job_T5_processado=f
  t+33.6s (compra T5) T5=cancelled T6=refunded job_T5_processado=f
  t+37.9s (compra T5) T5=cancelled T6=refunded job_T5_processado=t
  t+42.1s (compra T5) T5=cancelled T6=refunded job_T5_processado=t
  t+46.4s (compra T5) T5=cancelled T6=refunded job_T5_processado=t
job T5: decision=confirmed process_at-compra_s=33.9 processed_at-compra_s=34.0 ticket=cancelled
[07:03:45] GET $API/api/partner/tickets/tkt_b7465b2c1461
  -> HTTP 200 {"ticketId":"tkt_b7465b2c1461","code":"QEWW94DQ","eventId":"evt_b0aefc8f4be7","status":"cancelled","checkedIn":false}
[07:03:45] GET $API/api/partner/tickets/tkt_2686b2921b63
  -> HTTP 200 {...,"status":"refunded","checkedIn":false}
```

O worker processou a aprovação de T5 aos 34,0 s (decisão `confirmed`), e o ingresso continuou `cancelled`.

Corrida extra (E7, lotação 5): 20 compras simultâneas pela API e o cancelamento disparado 50 ms depois:

```
   5 compra 202
   7 compra 409
   8 compra 404
cancel -> "cancelled"
db: cancelled|5
apos 6s (gateway 0001 já teria aprovado): cancelled|5
painel: {"confirmed":0,"pending":0,"checkIns":0,"availableSeats":0,"revenueCents":0,"refunded":0}
```

Nenhum ingresso ficou `pending` ou `confirmed` em evento cancelado.

**Conclusão:** em 0,1 s do cancelamento (bem abaixo de 10 s), T6 está `refunded` e T5 `cancelled`. Passados 45 s da compra, depois de o gateway aprovar T5 aos 34 s, T5 continua `cancelled`.

## F06-C3: Check-in e painel depois do cancelamento (R05, R10, R12, CF-13) — **PASS**

```
[07:03:45] POST 3150/api/organizer/events/evt_b0aefc8f4be7/checkin {"code":"VU68EVDP"} (a.jar)
  -> HTTP 200 {"allowed":false,"message":"Evento cancelado"}
[07:03:45] POST 3150/api/organizer/events/evt_b0aefc8f4be7/checkin {"code":"ZZZZZZZZ"} (a.jar)
  -> HTTP 200 {"allowed":false,"message":"Ingresso inválido para este evento"}   (regra 1 de R10 antes da 2)
[07:03:45] GET 3150/api/organizer/events/evt_b0aefc8f4be7/dashboard  (a.jar)
  -> HTTP 200 {"confirmed":0,"pending":0,"checkIns":0,"availableSeats":0,"revenueCents":0,"refunded":1}
```

A tela renderiza esses números com `EventDashboardPanel` como `Confirmados: 0`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 0,00` (`formatBrl(0)`) e `Estornados: 1`. O check-in (`EventCheckinForm`) mostra a `message` da resposta, ou seja, `Evento cancelado`.

**Conclusão:** check-in de C6 responde `Evento cancelado` e o painel bate exatamente com o critério do contrato.

---

## Fluxo do avaliador do enunciado (passos 1 a 18)

| Passo | Resultado | Evidência (recorte) |
|---|---|---|
| 1 | PASS | Worktree limpa (sem `.env`) + `./scripts/up.sh` → `Ambiente pronto: WEB http://localhost:3150 / API http://localhost:3151`; seed rodou (`[catraca] Executando migrations e seed idempotente...`) e o login de A respondeu 200 em seguida. |
| 2 | PASS | `POST /api/organizer/events` → `201 ... "capacity":2,"priceCents":10000,"status":"draft"`; vitrine deslogada: `E1 na vitrine? 0`; `GET $API/api/partner/events`: `E1 na API? 0`. |
| 3 | PASS | data de ontem → `HTTP 422 {"error":"starts_at_must_be_future"}`. |
| 4 | PASS | publish → `200 "status":"published"`; vitrine `{"id":"evt_de7a1512e2a4","availableSeats":2,"priceCents":10000}`; API `{"id":"evt_de7a1512e2a4","name":"E1 Aval F06","startsAt":"2027-01-10T20:00:00.000Z","priceCents":10000,"availableSeats":2}`. |
| 5 | PASS | `POST /api/auth/register` → 201; compra na vitrine com `...0001` → `202 {"code":"M37ZTR89","status":"pending"}`; `Meus ingressos` `{"name":"E1 Aval F06","status":"pending","code":"M37ZTR89"}` e `status=confirmed apos 2.4s da compra`. |
| 6 | PASS | API com `...0004` → `202 {"ticketId":"tkt_abd3031d9b13","code":"R7FCMYEA","status":"pending"}`; listagem `E1 ... "availableSeats":0`. |
| 7 | PASS | 0,2 s depois: API `...0001` → `409 {"error":"sold_out"}`; `GET /api/events/E1` para o participante → `"availableSeats":0` (a tela mostra `Ingressos esgotados`); compra na vitrine → `409 sold_out` (tela: `Ingressos esgotados`). |
| 8 | PASS | T2 `pending` até t+27,9 s e `declined` em t+33,4 s (job `delay_s=32.2 decision=declined`); em t+45,5 s `GET /api/partner/tickets/T2` → `"status":"declined"`, E1 `"availableSeats":1`; T3 (`...0001`) → 202 e `confirmed` (no banco, `updated_at - created_at = 3.38 s`; o laço de consulta mediu 5,1 s por somar o intervalo de polling). |
| 9 | PASS | lotação 1 → `422 {"error":"capacity_below_occupied"}`; preço 15000 e lotação 3 → `200 ... "capacity":3,"priceCents":15000`; T4 `confirmed apos 2.5s`; painel `{"confirmed":3,"pending":0,"checkIns":0,"availableSeats":0,"revenueCents":35000,"refunded":0}`. |
| 10 | PASS | C1 → `Entrada liberada`; C1 → `Ingresso já utilizado`; C2 → `Ingresso não confirmado`; ZZZZZZZZ → `Ingresso inválido para este evento`; painel `"checkIns":1`. |
| 11 | PASS | Lista de B: `contem E1? 0`; B em `GET /api/organizer/events/E1` e `/dashboard` → `403 forbidden`; E2 de B publicado, compra API → `C3=3NABK3AG`; participante seed → `403`; deslogado → `401 unauthorized`; A faz check-in de C3 em E1 → `Ingresso inválido para este evento`. |
| 12 | PASS | Ver F06-C2: T5 (`0003`) e T6 (`0001`, C6=`VU68EVDP`), T6 `confirmed` em t+2,9 s, cancelamento em t+3,2 s da compra de T5 (antes de 30 s). |
| 13 | PASS | Ver F06-C1/C2: some da vitrine e da API, compra → `404 event_not_available`, T6 `refunded` e T5 `cancelled` em 0,1 s, `PUT` e `publish` → `409 event_cancelled`, formulário de edição fora da tela. |
| 14 | PASS | T5 `cancelled` em t+46,4 s (gateway processou aos 34,0 s); C6 → `Evento cancelado`; painel `{"confirmed":0,"pending":0,"checkIns":0,"availableSeats":0,"revenueCents":0,"refunded":1}`. |
| 15 | PASS | E4: `5 202` / `25 409`; 6 s depois, painel `{"confirmed":5,...,"availableSeats":0,...}`. E5: `5 202` / `25 409`; painel `{"confirmed":5,...,"availableSeats":0,...}`. |
| 16 | PASS | 3 rotas sem cabeçalho e com `chave-errada` → 6 × `HTTP 401 {"error":"unauthorized"}`; `"cardNumber":"123"` → `422 {"error":"invalid_request"}`; `tkt_inexistente` → `404 {"error":"ticket_not_found"}`. |
| 17 | PASS | Gates: `Test Files 6 passed (6)`, `Tests 27 passed (27)`, `[gates] Todos os gates passaram.` (exit 0, 23 s). `./scripts/down.sh` → portas 3150 e 3151 com `curl exit 7` (conexão recusada) e `docker ps --filter name=catraca-aval-f06` vazio. `./scripts/up.sh` de novo → `Ambiente pronto`, logins de A, B e participante → `HTTP 200`, e cada usuário da seed existe uma única vez (`org-a...|1`, `org-b...|1`, `participante...|1`). |
| 18 | Parcial (informativo) | Conferidos no commit: `docs/prd.md`, `spec.md`/`plan.md`/`contract.md` das 6 features, `AGENTS.md` (comandos e mapa), `state.json` (F01–F05 `completed` com relatórios existentes, cada um num único commit: ex. `docs/features/F05-checkin-e-painel/evaluations/eval-01.md: 118c1b6 2026-12-10 06:50:58 -0300`; F06 `pending`), merges dos PRs da wave 4 (`039d719 Merge F04: partner API (#2)`, `46d6a7d Merge F05 ... (#3)`). **Neste commit ainda não existem `README.md` nem `CLAUDE.md`**, e a pasta `evaluations/` de F06 ainda não existe (é criada quando este relatório for versionado). Isso fica fora do contrato de F06, mas precisa estar na main antes da entrega. |

## Critérios cruzados do PRD que envolvem o cancelamento

| Critério | Resultado | Evidência |
|---|---|---|
| CF-10 (`F02 -> F06`): status vira `cancelled`, some da vitrine, edição/republicação bloqueadas na API e na UI | PASS | `db: event=cancelled`; `E3 na vitrine? 0`; `GET /api/events/E3` → 404; `PUT`/`publish` → `409 event_cancelled`; tela sem formulário de edição nem botão de publicar. |
| CF-11 (`F03 -> F06`): `0003` cancelado antes da resposta, aprovação tardia descartada | PASS | job T5 `decision=confirmed processed_at-compra_s=34.0 ticket=cancelled`; T5 `cancelled` em todas as leituras até t+46,4 s. Mesma prova pelo canal da vitrine (E6, abaixo). |
| CF-12 (`F04 -> F06`): listagem sem o evento, compra 404, consulta de ingresso `cancelled`/`refunded` | PASS | `E3 na API de parceiros? 0`; `404 {"error":"event_not_available"}`; `GET /api/partner/tickets/T5` → `cancelled`, `T6` → `refunded`. |
| CF-13 (`F05 -> F06`): check-in `Evento cancelado` e painel zerado com estornados | PASS | `{"allowed":false,"message":"Evento cancelado"}`; painel `{"confirmed":0,"pending":0,"checkIns":0,"availableSeats":0,"revenueCents":0,"refunded":1}`. |
| Vitrine (R02/R11) | PASS | evento cancelado fora de `GET /api/events`, detalhe 404 (tela `Evento indisponível`) e compra pela vitrine `404 event_not_available` (tela `Este evento não está mais disponível para compra.`). |
| "Meus ingressos" (R09/R11) | PASS | E6 (lotação 5, R$ 30,00): o participante compra pela vitrine com `0001` (vira `confirmed`) e `0003` (`pending`); A cancela; `GET /api/my-tickets` → `{"name":"E6 Aval F06 vitrine","eventStatus":"cancelled","status":"refunded","code":"2UV7CB3G"}` e `{"...","status":"cancelled","code":"QFXZBMYT"}`; em t+47,1 s da compra `0003`, `job PK3 processado=true` e `Meus ingressos` continua `refunded`/`cancelled`; a tela traduz para `estornado` / `cancelado` (`translateTicketStatus`). Painel de E6: `{"confirmed":0,"pending":0,"checkIns":0,"availableSeats":0,"revenueCents":0,"refunded":1}`. |

## Gates

```
$ COMPOSE_PROJECT_NAME=catraca-aval-f06 API_PORT=3151 WEB_PORT=3150 ./scripts/gates.sh
[gates] 1/4 Construindo imagens de teste e producao...
[gates] 2/4 Validando typecheck e build da Web...
[gates] 3/4 Validando typecheck da API...
[gates] 4/4 Subindo db-test e executando testes automatizados da API...
 ✓ src/__tests__/f06-cancel.test.ts (4 tests)
   ✓ F06 - Cancelamento de eventos > F06-C1/C2/C3: cancela E3, estorna confirmados, cancela pendentes e ignora a resposta tardia do gateway
   ✓ F06 - Cancelamento de eventos > ingressos da vitrine viram refunded e cancelled, aparecem em Meus ingressos e a vitrine recusa nova compra
   ✓ F06 - Cancelamento de eventos > cancelamento concorrente com compras e com o worker não deixa ingresso pendente ou confirmado
   ✓ F06 - Cancelamento de eventos > rejeita cancelar rascunho e respeita autenticação e isolamento entre organizadores
 Test Files  6 passed (6)
      Tests  27 passed (27)
[gates] Todos os gates passaram.
exit=0
```

## Observações (não reprovam)

1. `README.md` e `CLAUDE.md` não existem neste commit. O enunciado exige README com as seções do Entregável na main (passo 18), e o arquivo da ferramenta, se houver, precisa apontar para o `AGENTS.md`. Fora do contrato de F06.
2. O cancelamento por outro organizador responde `403 forbidden`, no mesmo padrão das rotas de F02/F05. Nenhum dado do evento é exposto e o evento não muda (`db E6 apos tentativas negadas: published`).
3. Em evento cancelado, o campo de check-in continua na tela e a resposta é `Evento cancelado`, o que R10 permite ("se o campo continuar disponível, vale a lista"). Código de outro evento continua `Ingresso inválido para este evento`, respeitando a ordem.
4. Passo 1: a avaliação usou uma worktree destacada (equivalente a um clone limpo: sem `.env` e sem volume do projeto), mas as imagens Docker podem ter vindo do cache local.

## Itens que falharam

Nenhum. F06-C1, F06-C2 e F06-C3 estão PASS, e os passos 1 a 17 do fluxo do avaliador também passaram.

## Limpeza

```
$ COMPOSE_PROJECT_NAME=catraca-aval-f06 ./scripts/down.sh && docker compose --profile test down -v --remove-orphans
 Volume catraca-aval-f06_catraca_pgdata Removed
--- containers: (vazio)   --- volumes: (vazio)   --- redes: (vazio)
3150 curl_exit=7
3151 curl_exit=7
```

A worktree de avaliação foi removida (`git worktree remove --force` + `git worktree prune`), e o repositório principal não foi alterado.
