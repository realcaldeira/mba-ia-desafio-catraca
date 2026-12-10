# Relatório de Avaliação — F04: API de Parceiros

- **Feature avaliada:** F04 — `docs/features/F04-api-de-parceiros/`
- **Data e hora da avaliação:** 2026-12-10T06:47:24-03:00
- **Commit avaliado:** `782f15d4c9dd37809c7ccc6d1b6f66c89daf233f` (`782f15d`)
- **Ferramenta:** Claude Code (subagente avaliador com contexto novo)
- **Modelo:** Claude Opus 5.5 (claude-opus-5-5)
- **Veredito geral:** `APPROVED`

## Ambiente

- Worktree isolada criada a partir do commit avaliado (`git worktree add --detach .../wt-aval/F04-782f15d 782f15d4c9dd37809c7ccc6d1b6f66c89daf233f`), removida no fim.
- Subida: `COMPOSE_PROJECT_NAME=catraca-aval-f04 API_PORT=3131 WEB_PORT=3130 ./scripts/up.sh` → `[catraca] Ambiente pronto: WEB: http://localhost:3130  API: http://localhost:3131`.
- `$API=http://localhost:3131` (API de parceiros, como no Fluxo do avaliador) e `$KEY=catraca-partner-key-dev-2026` (AGENTS.md). As rotas do organizador, da vitrine e de "Meus ingressos" foram chamadas em `$WEB=http://localhost:3130/api/...`, pelo proxy nginx, nas mesmas rotas que as telas usam.
- Gateway com os tempos reais do modo padrão (`docker-compose.yml`: `GATEWAY_FAST_MIN/MAX_MS` 2000/3500, `GATEWAY_SLOW_MIN/MAX_MS` 31000/36000). As esperas foram respeitadas: o passo 8 só rodou 46 s depois da compra com `0004`.
- Eventos de teste criados com a conta Organizador A da seed por `POST /api/organizer/events` + `POST /api/organizer/events/:id/publish`, com data `2027-01-15T21:00:00-03:00`.
- Código revisado: `api/src/routes/partner.routes.ts` (plugin encapsulado com `addHook('onRequest', requirePartnerApiKey)` e `setErrorHandler` que converte erro de parse/validação em `422`), registrado em `api/src/app.ts` (`app.register(partnerRoutes)`). A compra delega a `purchaseTicket` (`api/src/services/purchase.service.ts`): Zod (e-mail, cartão `^\d{16}$`) → `SELECT ... FOR UPDATE` no evento → `404` se não `published` → `409` se `occupied >= capacity` → insert `pending`.

---

## F04-C1: Autenticação `X-Api-Key` nas 3 rotas (CF-04) — **PASS**

**Comando** (evento publicado `E0=evt_83938a78c0c5`, lotação 3; cada linha repetida sem cabeçalho e com `-H "X-Api-Key: invalida"`):
```sh
curl -s -w ' HTTP %{http_code}\n' [-H "X-Api-Key: invalida"] $API/api/partner/events
curl -s -w ' HTTP %{http_code}\n' [-H ...] -X POST $API/api/partner/events/$E0/purchases -H 'Content-Type: application/json' \
  -d '{"buyerEmail":"ana@example.com","cardNumber":"4000000000000001"}'
curl -s -w ' HTTP %{http_code}\n' [-H ...] $API/api/partner/tickets/tkt_inexistente
# variações de corpo na compra: JSON malformado '{"buyerEmail":', corpo vazio com Content-Type JSON,
# text/plain 'xyz', evento inexistente com {"cardNumber":"123"}
```
**Evidência (literal):**
```
### sem-chave
GET  /api/partner/events                   -> {"error":"unauthorized"} HTTP 401
POST /api/partner/events/E0/purchases       -> {"error":"unauthorized"} HTTP 401
GET  /api/partner/tickets/tkt_inexistente   -> {"error":"unauthorized"} HTTP 401
POST purchases JSON malformado              -> {"error":"unauthorized"} HTTP 401
POST purchases corpo vazio c/ CT json       -> {"error":"unauthorized"} HTTP 401
POST purchases text/plain                   -> {"error":"unauthorized"} HTTP 401
POST purchases evento inexistente           -> {"error":"unauthorized"} HTTP 401
### chave-errada
GET  /api/partner/events                   -> {"error":"unauthorized"} HTTP 401
POST /api/partner/events/E0/purchases       -> {"error":"unauthorized"} HTTP 401
GET  /api/partner/tickets/tkt_inexistente   -> {"error":"unauthorized"} HTTP 401
POST purchases JSON malformado              -> {"error":"unauthorized"} HTTP 401
POST purchases corpo vazio c/ CT json       -> {"error":"unauthorized"} HTTP 401
POST purchases text/plain                   -> {"error":"unauthorized"} HTTP 401
POST purchases evento inexistente           -> {"error":"unauthorized"} HTTP 401
### chave vazia e chave com caixa diferente
{"error":"unauthorized"} HTTP 401
{"error":"unauthorized"} HTTP 401
### via proxy web, sem chave
{"error":"unauthorized"} HTTP 401
```
Efeito colateral (SQL `SELECT count(*) FROM tickets WHERE event_id='evt_83938a78c0c5'`): `0` antes e `0` depois das 401 (a compra com corpo válido e sem chave não criou ingresso).

Contraprova com a chave correta: `GET /api/partner/tickets/tkt_inexistente` → `{"error":"ticket_not_found"} HTTP 404`; `POST` com JSON malformado → `{"error":"invalid_request"} HTTP 422`.

**Conclusão:** as 6 requisições do contrato e todas as variações com JSON inválido, corpo vazio, outro Content-Type e evento inexistente respondem `401 {"error":"unauthorized"}`. A chave é checada no `onRequest`, antes do parse do corpo, e nenhuma 401 grava ingresso.

---

## F04-C2: Listagem somente de publicados e visibilidade após publicar (R02, R05, CF-05) — **PASS**

**Comando** (passos 2 a 4 do Fluxo do avaliador):
```sh
E1=$(mkevent "F04 Aval E1" 2 10000)        # POST $WEB/api/organizer/events (rascunho)
curl -s -H "X-Api-Key: $KEY" $API/api/partner/events
curl -s $WEB/api/events                      # vitrine, deslogado
curl -s -w ' HTTP %{http_code}\n' -H "X-Api-Key: $KEY" -X POST $API/api/partner/events/$E1/purchases \
  -H 'Content-Type: application/json' -d '{"buyerEmail":"ana@example.com","cardNumber":"4000000000000001"}'
curl -s -b a.jar -X POST $WEB/api/organizer/events -d '{..."startsAt":"<ontem>T21:00:00-03:00"...}'   # passo 3
curl -s -b a.jar -X POST $WEB/api/organizer/events/$E1/publish
curl -s -H "X-Api-Key: $KEY" $API/api/partner/events
```
**Evidência:**
```
E1=evt_45ecdf643a54 (rascunho)
 evt_45ecdf643a54 | draft  |        2 |       10000 | 2027-01-16 00:00:00+00
## partner list contém E1?
itens: 1 contem_E1: False
## vitrine (deslogado) contém E1?
0
## compra no rascunho
{"error":"event_not_available"} HTTP 404
## passo 3: data de ontem
{"error":"starts_at_must_be_future"} HTTP 422
## publicar E1: 200
## partner list após publicar (E1)
{"id": "evt_45ecdf643a54", "name": "F04 Aval E1", "startsAt": "2027-01-16T00:00:00.000Z", "priceCents": 10000, "availableSeats": 2} chaves= ['availableSeats', 'id', 'name', 'priceCents', 'startsAt']
## vitrine contém E1?
1
## tipos
list {'id': 'str', 'name': 'str', 'startsAt': 'str', 'priceCents': 'int', 'availableSeats': 'int'}
```
Evento cancelado (complemento de R02; o cancelamento pela interface é da F06, então mudei o status direto no banco): `UPDATE events SET status='cancelled' WHERE id='evt_83938a78c0c5'` → `E0 na lista: False` e compra → `{"error":"event_not_available"} HTTP 404`.

**Conclusão:** o rascunho fica fora da listagem da API e da vitrine e responde `404 event_not_available` na compra. Depois de publicado, aparece na hora com exatamente os campos `{ id, name, startsAt, priceCents, availableSeats }`, id em string, `priceCents 10000` e `availableSeats 2`. O evento cancelado também sai da lista.

---

## F04-C3: Ordem de validação na compra e consulta multicanal (R06, R08, R09, CF-06) — **PASS**

### 1 e 2 — Ordem 422 → 404 → 409 → 202

**Comando** (com `$KEY`, no E1 já esgotado pelos passos 5 e 6 abaixo, num evento inexistente e num rascunho novo `evt_...` "F04 Aval Rascunho"):
```sh
P() { curl -s -w " HTTP %{http_code}\n" -H "X-Api-Key: $KEY" -X POST $API/api/partner/events/$1/purchases \
      -H 'Content-Type: application/json' -d "$2"; }
```
**Evidência:**
```
cardNumber "123"                 -> {"error":"invalid_request"} HTTP 422
só {"cardNumber":"123"}          -> {"error":"invalid_request"} HTTP 422
sem buyerEmail (cartão válido)   -> {"error":"invalid_request"} HTTP 422
sem cardNumber                   -> {"error":"invalid_request"} HTTP 422
buyerEmail mal formado           -> {"error":"invalid_request"} HTTP 422
cartão 15 dígitos                -> {"error":"invalid_request"} HTTP 422
cartão 17 dígitos                -> {"error":"invalid_request"} HTTP 422
cartão com letras                -> {"error":"invalid_request"} HTTP 422
cartão numérico (não string)     -> {"error":"invalid_request"} HTTP 422
corpo {}                         -> {"error":"invalid_request"} HTTP 422
corpo array                      -> {"error":"invalid_request"} HTTP 422
JSON malformado (chave válida)   -> {"error":"invalid_request"} HTTP 422
inexistente + corpo inválido     -> {"error":"invalid_request"} HTTP 422
inexistente + corpo válido       -> {"error":"event_not_available"} HTTP 404
rascunho + corpo inválido        -> {"error":"invalid_request"} HTTP 422
rascunho + corpo válido          -> {"error":"event_not_available"} HTTP 404
esgotado (E1) + corpo válido     -> {"error":"sold_out"} HTTP 409
```
Os casos inválidos contra E1 esgotado mostram que `422` vem antes de `409`. Os casos inválidos contra evento inexistente e rascunho mostram que `422` vem antes de `404`. O `202` aparece nos passos 6 e 8 abaixo.

### 3 — Pendente via API ocupa vaga, vitrine esgota, recusa `0004` devolve a vaga (passos 5 a 8)

**Comando:** cadastro de participante (`POST $WEB/api/auth/register`), compra na vitrine (`POST $WEB/api/events/$E1/purchases`, rota de `EventDetailPage.tsx`), `GET $WEB/api/my-tickets` a cada 1 s, compra na API com `4000000000000004`, nova compra na API com `0001`, detalhe e compra da vitrine pelo mesmo participante, polling de `GET $API/api/partner/tickets/$T2` e de `GET $API/api/partner/events` até 45 s, e então compra `T3` com `0001`.

**Evidência:**
```
## [06:49:17] passo 5: cadastro participante
HTTP 201
[06:49:17] compra vitrine: {"ticketId":"tkt_dcc5514b66c8","code":"VFB9P722","status":"pending"}
[06:49:18] t+1s my-tickets: pending VFB9P722 F04 Aval E1
[06:49:19] t+2s my-tickets: pending VFB9P722 F04 Aval E1
[06:49:20] t+3s my-tickets: confirmed VFB9P722 F04 Aval E1
## [06:49:22] passo 6: compra API 0004
{"ticketId":"tkt_7ca30de5ca10","code":"UD6KLFVD","status":"pending"} HTTP 202
[06:49:22] listagem E1 availableSeats: [0]
## [06:49:22] passo 7: compra API 0001 (sem vaga)
{"error":"sold_out"} HTTP 409
[06:49:22] vitrine detalhe E1: {"event":{"id":"evt_45ecdf643a54",...,"capacity":2,"priceCents":10000,"availableSeats":0}}
[06:49:23] vitrine compra pelo participante: {"error":"sold_out"} HTTP 409
[06:49:32] T2+10s T2=pending seats=[0]
[06:49:42] T2+20s T2=pending seats=[0]
[06:49:52] T2+30s T2=pending seats=[0]
[06:49:55] T2+33s T2=declined seats=[1]
[06:50:08] T2+46s: {"ticketId":"tkt_7ca30de5ca10","code":"UD6KLFVD","eventId":"evt_45ecdf643a54","status":"declined","checkedIn":false} | E1 seats=[1]
## passo 8: T3 0001
[06:50:08] {"ticketId":"tkt_bce383122500","code":"9UEBK75M","status":"pending"} HTTP 202
[06:50:10] T3+2s: {...,"status":"pending","checkedIn":false}
[06:50:11] T3+3s: {"ticketId":"tkt_bce383122500","code":"9UEBK75M","eventId":"evt_45ecdf643a54","status":"confirmed","checkedIn":false}
E1 seats=[0]
```
SQL (`docker compose exec db psql`):
```
        id        | via_api |           buyer_email           |  status   | price_cents | checked_in
 tkt_dcc5514b66c8 | f       | aval-f04-1796896157@example.com | confirmed |       10000 | f
 tkt_7ca30de5ca10 | t       | ana@example.com                 | declined  |       10000 | f
 tkt_bce383122500 | t       | carla@example.com               | confirmed |       10000 | f
```
Interface: com `availableSeats` 0, `EventDetailPage.tsx` exibe `Ingressos esgotados` no lugar das vagas (`isSoldOut ? 'Ingressos esgotados' : ...`) e também como resposta ao `409 sold_out` (`setError('Ingressos esgotados')`). `ShowcasePage.tsx` faz o mesmo na lista. O bundle servido em `$WEB` contém a string `Ingressos esgotados` 3 vezes.

### 4 — Consulta de ingresso pelos dois canais

**Comando:** `curl -s -w ' HTTP %{http_code}' -H "X-Api-Key: $KEY" $API/api/partner/tickets/<id>`.

**Evidência:**
```
vitrine T1: {"ticketId":"tkt_dcc5514b66c8","code":"VFB9P722","eventId":"evt_45ecdf643a54","status":"confirmed","checkedIn":false} HTTP 200
API T2: {"ticketId":"tkt_7ca30de5ca10","code":"UD6KLFVD","eventId":"evt_45ecdf643a54","status":"pending","checkedIn":false} HTTP 200
inexistente: {"error":"ticket_not_found"} HTTP 404
```

**Conclusão:** a ordem `422 → 404 → 409 → 202` vale em todas as combinações testadas. A compra na API responde `202 {ticketId, code, status:"pending"}` na hora, ocupa a vaga e esgota a vitrine (`availableSeats 0` e `409 sold_out` para o participante). A recusa do `0004` saiu em cerca de 33 s e devolveu a vaga na listagem de parceiros. `T3` confirmou em cerca de 3 s. A consulta devolve exatamente `{ ticketId, code, eventId, status, checkedIn }` para o ingresso da vitrine e para o da API, e `404 ticket_not_found` para id inexistente.

---

## F04-C4: Concorrência de 30 compras simultâneas em 2 rodadas (R07) — **PASS**

**Comando** (passo 15, literal, em eventos novos com lotação 5 e R$ 10,00; E4 e E5 pedidos pelo contrato, E6 e E7 como repetição extra):
```sh
seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/partner/events/$ID/purchases" \
  -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c
```
**Evidência:**
```
E4=evt_ecf3b7d15533 publish=200
## rajada E4 (06:50:21)
   5 202
  25 409
E5=evt_51247d8bb7c8 publish=200
## rajada E5 (06:50:21)
   5 202
  25 409
E6=evt_aea77974d646 publish=200
## rajada E6 (06:50:22)
   5 202
  25 409
E7=evt_150d5b1ad8e6 publish=200
## rajada E7 (06:50:22)
   5 202
  25 409
## após 10 s (06:50:32)
    name     | capacity | tickets | confirmados | pendentes
 F04 Aval E4 |        5 |       5 |           5 |         0
 F04 Aval E5 |        5 |       5 |           5 |         0
 F04 Aval E6 |        5 |       5 |           5 |         0
 F04 Aval E7 |        5 |       5 |           5 |         0
F04 Aval E4 availableSeats= 0
F04 Aval E5 availableSeats= 0
F04 Aval E6 availableSeats= 0
F04 Aval E7 availableSeats= 0
```
Corpos de uma quinta rajada (E8), com o corpo da resposta no lugar de `-o /dev/null`:
```
  25 {"error":"sold_out"} 409
   5 {"status":"pending"} 202
```
(`ticketId` e `code` foram cortados por `sed` para agrupar.)

**Conclusão:** as duas rodadas exigidas, e as duas extras, deram exatamente 5 × `202` e 25 × `409 sold_out`. O banco tem 5 ingressos por evento, todos confirmados em até 10 s, e as vagas ocupadas nunca passaram da lotação. O painel (Confirmados 5, Vagas 0) é da F05 e não existe neste commit. Conferi o equivalente por SQL e por `availableSeats 0`.

---

## Gates

`COMPOSE_PROJECT_NAME=catraca-aval-f04 API_PORT=3131 WEB_PORT=3130 ./scripts/gates.sh` → `EXIT=0`:
```
[gates] 2/4 Validando typecheck e build da Web...      (tsc --noEmit ok)
[gates] 3/4 Validando typecheck da API...              (tsc --noEmit ok)
[gates] 4/4 Subindo db-test e executando testes automatizados da API...
 ✓ src/__tests__/f04-partner.test.ts (8 tests) 3177ms
 ✓ src/__tests__/f03-purchases.test.ts (4 tests) 2151ms
 ✓ src/__tests__/f02-events.test.ts (3 tests) 1344ms
 ✓ src/__tests__/f01-auth.test.ts (3 tests) 1725ms
 Test Files  4 passed (4)
      Tests  18 passed (18)
[gates] Todos os gates passaram.
```
A suíte da F04 cobre: chave antes do parse do corpo, listagem só de publicados, evento cancelado fora da lista e com `404`, ordem `422 → 404 → 409 → 202`, recusa devolvendo a vaga, consulta multicanal com `404 ticket_not_found` e duas rodadas de 30 compras HTTP simultâneas.

## Itens que falharam

Nenhum.

## Critérios cruzados (cross-feature) do PRD que dependem da F04

- **CF-04 (F01 → F04):** coberto e aprovado em F04-C1.
- **CF-05 (F02 → F04):** coberto e aprovado em F04-C2.
- **CF-06 (F03 → F04):** coberto e aprovado em F04-C3 (vaga ocupada pela compra da API, vitrine esgotada, recusa liberando vaga na listagem, ingresso da vitrine consultável pela API).
- **CF-09 (F03/F04 → F05):** compras da API somando no painel e o código validando no check-in. Fica para a avaliação da F05, porque painel e check-in não existem neste commit.
- **CF-12 (F04 → F06):** evento cancelado fora da listagem, `404 event_not_available` e status `cancelled`/`refunded` na consulta. A parte de listagem e `404` já funciona com o status `cancelled` posto direto no banco (ver F04-C2), mas a verificação completa fica para a avaliação da F06.

## Limpeza

`COMPOSE_PROJECT_NAME=catraca-aval-f04 ./scripts/down.sh` e `docker compose --profile test down -v --remove-orphans` com o mesmo projeto. Depois disso não sobrou container, volume nem rede com o rótulo `catraca-aval-f04`, as portas 3131 e 3130 não respondem (`000`) e as imagens `catraca-aval-f04-*` foram removidas. A worktree de avaliação foi removida (`git worktree remove --force` + `git worktree prune`).
