# Relatório de Avaliação — F03: Compras, Gateway Simulado e Concorrência

- **Feature avaliada:** F03 — `docs/features/F03-compras-gateway-e-concorrencia/`
- **Data e hora da avaliação:** 2026-12-10T06:35:56-03:00
- **Commit avaliado:** `5f65f09760fde4190dcb7bc4074dcf2eeb693526` (`5f65f09`)
- **Ferramenta:** Claude Code (subagente avaliador com contexto novo)
- **Modelo:** Claude Opus 5.5 (claude-opus-5-5)
- **Veredito geral:** `APPROVED`

## Ambiente

- Worktree isolada criada a partir do commit avaliado (`git worktree add --detach ... 5f65f09760fde4190dcb7bc4074dcf2eeb693526`), removida no fim.
- Subida: `COMPOSE_PROJECT_NAME=catraca-aval-f03 API_PORT=3121 WEB_PORT=3120 ./scripts/up.sh` → `[catraca] Ambiente pronto: WEB: http://localhost:3120  API: http://localhost:3121`.
- Todas as chamadas HTTP abaixo foram feitas em `$WEB=http://localhost:3120/api/...`, ou seja, pelo proxy nginx da web, nas mesmas rotas que as telas chamam (`web/src/lib/api.ts` usa caminhos relativos `/api/...`).
- O ambiente de pé usa os tempos reais do gateway (`docker-compose.yml`: `GATEWAY_FAST_MIN/MAX_MS` 2000/3500, `GATEWAY_SLOW_MIN/MAX_MS` 31000/36000, `GATEWAY_POLL_MS` 400). As esperas foram respeitadas: 0001/0002 observados em cerca de 2,5 s e 0003/0004 em cerca de 35 s.
- Os eventos de teste foram criados pela rota do organizador (`POST /api/organizer/events` + `/publish`) com a conta Organizador A da seed. Para isso usei o script auxiliar `mkevent.sh`.

---

## F03-C1: Compra na vitrine, status pendente → confirmado e "Meus ingressos" (R06, R08, R09, CF-02) — **PASS**

**Comando** (cadastro pela rota que `/register` usa, compra pela rota que `EventDetailPage.tsx` usa, leitura pela rota que `MyTicketsPage.tsx` usa):
```sh
curl -s -c p1.jar -X POST $WEB/api/auth/register -H 'Content-Type: application/json' \
  -d '{"name":"Participante Aval C1","email":"aval-c1-1796895419@example.com","password":"SenhaAval123!"}'
curl -s -b p1.jar -w ' HTTP %{http_code} tempo=%{time_total}s\n' -X POST $WEB/api/events/evt_e9f3498579ff/purchases \
  -H 'Content-Type: application/json' -d '{"cardNumber":"4000000000000001"}'
curl -s -b p1.jar $WEB/api/my-tickets            # imediatamente e depois a cada 1 s
```
**Evidência:**
```
{"user":{"id":"usr_dd1468ad2e68",...,"role":"participant"}} HTTP 201
{"ticketId":"tkt_940f779e2cce","code":"27BTU8KE","status":"pending"} HTTP 202 tempo=0.009197s
## my-tickets imediato (06:36:59)
{"tickets":[{"ticketId":"tkt_940f779e2cce","code":"27BTU8KE","status":"pending","priceCents":10000,...,"event":{"id":"evt_e9f3498579ff","name":"F03 C1 Aval",...}}]}
## t+1s  F03 C1 Aval pending 27BTU8KE 8
## t+2s  F03 C1 Aval pending 27BTU8KE 8
## t+3s  F03 C1 Aval confirmed 27BTU8KE 8
## t+5s  F03 C1 Aval confirmed 27BTU8KE 8
```
SQL (`docker compose exec db psql`): `F03 C1 Aval | confirmed | confirmed | seg_ate_processar 2.50`.

Interface (código e bundle servido):
- `web/src/App.tsx`: rota `/my-tickets` protegida por `ProtectedRoute allowedRole="participant"`, renderizando `MyTicketsPage`; o `Layout` tem o link `Meus ingressos`.
- `MyTicketsPage.tsx` chama `GET /api/my-tickets`, exibe o título `Meus ingressos`, o nome do evento (`ticket.event.name`), o status traduzido por `translateTicketStatus` (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`) e `Código: <strong>{ticket.code}</strong>`.
- `EventDetailPage.tsx` só pede o cartão de 16 dígitos e chama `POST /api/events/${event.id}/purchases`.
- O bundle servido em `$WEB/assets/index-BQjb1KW7.js` contém `Meus ingressos`, `/api/my-tickets`, `/purchases`, `pendente`, `confirmado`, `recusado`, `cancelado` e `estornado`. As rotas `/my-tickets` e `/register` respondem `200`.

**Conclusão:** a compra responde `202` em cerca de 9 ms sem esperar o gateway e nasce `pending`. Em "Meus ingressos" aparecem o nome do evento e um código de 8 caracteres, e o status passa a `confirmed` (rótulo `confirmado`) em cerca de 2,5 s, abaixo dos 5 s exigidos.

---

## F03-C2: Ocupação de vaga pendente e liberação na recusa (R05, R06, R08) — **PASS**

**Comando (cartão `0004`, evento com lotação 1, tempos reais):**
```sh
curl -s -b p2.jar -X POST $WEB/api/events/evt_97427e25211c/purchases -d '{"cardNumber":"4000000000000004"}' ...
curl -s $WEB/api/events/evt_97427e25211c          # detalhe da vitrine
curl -s $WEB/api/events                            # lista da vitrine
curl -s -b p2.jar    -X POST .../purchases -d '{"cardNumber":"4000000000000001"}'   # nova compra, mesmo participante
curl -s -b pseed.jar -X POST .../purchases -d '{"cardNumber":"4000000000000001"}'   # nova compra, participante da seed
# polling de /api/my-tickets a cada 2 s até sair de pending
```
**Evidência:**
```
## compra 0004 em 06:37:22
{"ticketId":"tkt_5b4a995ef5e3","code":"ER593L4R","status":"pending"} HTTP 202
## vitrine detalhe (pending)
{"event":{"id":"evt_97427e25211c",...,"capacity":1,"priceCents":5000,"availableSeats":0}}
## vitrine lista (pending)
[('evt_97427e25211c', 0)]
## nova compra (0001) enquanto pending
{"error":"sold_out"} HTTP 409
## nova compra participante seed enquanto pending
{"error":"sold_out"} HTTP 409
 tkt_5b4a995ef5e3 | pending | 2026-12-10 09:37:23.643052+00 | declined | 2026-12-10 09:37:58.656052+00 | 00:00:35.013
## t+28s status=pending availableSeats=0
## t+30s status=pending availableSeats=0
## t+36s status=declined
## após recusa
{"tickets":[{"ticketId":"tkt_5b4a995ef5e3","code":"ER593L4R","status":"declined",...}]}
{"event":{"id":"evt_97427e25211c",...,"capacity":1,...,"availableSeats":1}}
```
**Variante `0002` (lotação 1):**
```
{"ticketId":"tkt_7d8ae9800f05","code":"BKF5PER4","status":"pending"} HTTP 202
pending: availableSeats=0
{"error":"sold_out"} HTTP 409
## 0002 após 6s
{"event":{"id":"evt_41f411acd2bd",...,"capacity":1,...,"availableSeats":1}}
```
**Demais finais (R08), medidos no banco:**
```
        name         |  status   | decision  | seg_ate_processar | seg_ate_status
 F03 C1 Aval (0001)  | confirmed | confirmed |              2.50 |           2.50
 F03 C2 Aval 0004    | declined  | declined  |             35.16 |          35.16
 F03 C2 Aval 0002    | declined  | declined  |              2.43 |           2.43
 F03 R08 (0003)      | confirmed | confirmed |             34.99 |          34.99
 F03 R08 (...0009)   | declined  | declined  |              3.47 |           3.47
 F03 R08 (...1234)   | declined  | declined  |              3.45 |           3.45
```
**Interface:** `EventDetailPage.tsx` usa `isSoldOut = event.availableSeats <= 0`. Nesse caso mostra `Ingressos esgotados` e esconde o formulário de compra. Se a tentativa de compra recebe `sold_out`, a página mostra `setError('Ingressos esgotados')`. `ShowcasePage.tsx` também mostra `Ingressos esgotados` quando `availableSeats` não é maior que 0. O texto está presente no bundle servido (3 ocorrências).

**Conclusão:** enquanto o ingresso está `pending`, `availableSeats` é `0`, a vitrine mostra "Ingressos esgotados" e uma nova compra recebe `409 {"error":"sold_out"}`. Na recusa, o status vira `declined` (rótulo `recusado`): com `0004` isso levou cerca de 35 s, dentro dos 30–40 s, e com `0002` cerca de 2,4 s. Em seguida, `availableSeats` volta a `1`. Os finais `0003` (aprova em cerca de 35 s) e "outros" (recusa em cerca de 3,5 s) também seguem o R08.

---

## F03-C3: Snapshot de preço e bloqueio de redução de lotação (R03, CF-03) — **PASS**

**Comando:**
```sh
mkevent.sh "F03 C3 Aval" 2 10000                     # evt_fe6f0c86bc35, lotação 2, R$ 100,00
curl -b p1.jar    -X POST $WEB/api/events/$E/purchases -d '{"cardNumber":"4000000000000001"}'
curl -b pseed.jar -X POST $WEB/api/events/$E/purchases -d '{"cardNumber":"4000000000000001"}'
curl -b orgA.jar -X PUT $WEB/api/organizer/events/$E -d '{...,"capacity":1,"priceCents":10000}'
curl -b orgA.jar -X PUT $WEB/api/organizer/events/$E -d '{...,"capacity":3,"priceCents":15000}'
curl -b p2.jar    -X POST $WEB/api/events/$E/purchases -d '{"cardNumber":"4000000000000001"}'
curl -b p2.jar    -X POST $WEB/api/events/$E/purchases -d '{"cardNumber":"4000000000000001"}'   # 4ª compra
```
**Evidência:**
```
## compra 1 (p1)   {"ticketId":"tkt_6e32e4533e1e","code":"7VB5TB43","status":"pending"} HTTP 202
## compra 2 (seed) {"ticketId":"tkt_e9a905aa8b9f","code":"JA3ZJDHU","status":"pending"} HTTP 202
## PUT lotação 1
{"error":"capacity_below_occupied"} HTTP 422
## PUT lotação 3 e preço 15000
{"event":{...,"capacity":3,"priceCents":15000,"status":"published","occupiedSeats":2,"availableSeats":1}} HTTP 200
## compra 3 (p2)   {"ticketId":"tkt_8bb7848d1dd0","code":"6N7J4YUN","status":"pending"} HTTP 202
## compra 4 (lotação cheia) {"error":"sold_out"} HTTP 409
## my-tickets
p1 7VB5TB43 confirmed 10000
pseed JA3ZJDHU confirmed 10000
p2 6N7J4YUN confirmed 15000
```
SQL:
```
 tkt_6e32e4533e1e | 7VB5TB43 | confirmed |       10000
 tkt_e9a905aa8b9f | JA3ZJDHU | confirmed |       10000
 tkt_8bb7848d1dd0 | 6N7J4YUN | confirmed |       15000
 capacity 3 | price_cents 15000
```
**Conclusão:** reduzir a lotação para 1 com 2 ingressos ainda `pending` foi rejeitado com `422`, o que mostra que pendentes contam como vaga ocupada. Aumentar para 3 e mudar o preço foi aceito com `200`. Os 2 primeiros ingressos mantêm `priceCents: 10000` e o 3º grava `15000`, conforme o CF-03.

---

## F03-C4: Controle de concorrência no motor de compra (R07) — **PASS**

**1) Teste automatizado do contrato** (`./scripts/gates.sh` → `f03-purchases.test.ts`):
```
✓ F03 - Compras, Gateway Simulado e Concorrencia > rajada de 30 compras simultaneas em lotacao 5 aprova exatamente 5 e rejeita 25 com 409 (R07)  978ms
```
O teste dispara 30 `app.inject` simultâneos em `POST /api/events/:id/purchases` e confere que há exatamente 5 respostas `202` e 25 respostas `409` (`{error:'sold_out'}`), 5 códigos distintos, `COUNT(*)` igual a 5 no banco e `availableSeats` igual a 0.

**2) Rajadas reais pela rota HTTP da vitrine** (nginx da web → API), cada uma em evento novo com lotação 5:
```sh
seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -b pseed.jar -X POST "$WEB/api/events/$E/purchases" \
  -H "Content-Type: application/json" -d '{"cardNumber":"4000000000000001"}' | sort | uniq -c
```
**Evidência:**
```
### Rajada 1  EVENT=evt_3d7de0ab837f
   5 202
  25 409
ocupadas=5 total_tickets=5 codigos_distintos=5
vitrine availableSeats=0
### Rajada 2  EVENT=evt_bfe70effbabb
   5 202
  25 409
ocupadas=5 total_tickets=5 codigos_distintos=5
vitrine availableSeats=0
### Rajada 3  EVENT=evt_e23d80c9945c
   5 202
  25 409
ocupadas=5 total_tickets=5 codigos_distintos=5
vitrine availableSeats=0
### Rajada 4 (30 participantes distintos, cada um com o próprio cookie) EVENT=evt_b8696ac9a1da
   5 202
  25 409
  25 {"error":"sold_out"}
ocupadas=5 total=5 usuarios_distintos=5
```
Cerca de 30 s depois, no banco, as 4 rajadas têm `capacity 5 | ocupadas 5 | confirmados 5`. Em todo o banco: `total 29 | codigos_distintos 29 | formato_ok t` (código com 8 caracteres `[A-Z0-9]`, único).

**Código:** `purchase.service.ts` abre `BEGIN`, roda `SELECT id, status, capacity, price_cents FROM events WHERE id = $1 FOR UPDATE`, conta `pending+confirmed`, devolve `409 sold_out` quando `occupied >= capacity`, insere o ticket e o `payment_job` e faz `COMMIT`, tudo na mesma transação. `gateway.worker.ts` usa `FOR UPDATE OF pj SKIP LOCKED` e trava o evento antes de atualizar.

**Conclusão:** no teste automatizado e em 4 rajadas reais de 30 compras simultâneas (o contrato pedia pelo menos 2), o resultado foi sempre exatamente 5 × `202` e 25 × `409 sold_out`. As vagas ocupadas nunca passaram de 5.

---

## Resultado dos gates

`COMPOSE_PROJECT_NAME=catraca-aval-f03 ./scripts/gates.sh` → **passou** (exit 0):
```
[gates] 2/4 Validando typecheck e build da Web...   > tsc -p tsconfig.json --noEmit
[gates] 3/4 Validando typecheck da API...            > tsc -p tsconfig.json --noEmit
[gates] 4/4 ... vitest run
 ✓ src/__tests__/f03-purchases.test.ts (4 tests) 2666ms
 ✓ src/__tests__/f02-events.test.ts (3 tests) 2373ms
 ✓ src/__tests__/f01-auth.test.ts (3 tests) 1901ms
 Test Files  3 passed (3)
      Tests  10 passed (10)
[gates] Todos os gates passaram.
EXIT=0
```
Os gates usam tempos curtos do gateway (`api-test`: 120–220 ms e 1200–1500 ms). Por isso, os tempos reais do R08 foram verificados à parte no ambiente de pé (seção F03-C2).

## Itens reprovados

Nenhum.

## Observações (não bloqueantes, fora do contrato)

1. `POST /api/events/:eventId/purchases` usa `requireAuth` e não exige perfil de participante. Uma chamada direta com cookie de organizador foi aceita (`{"ticketId":"tkt_fb32edbfe46d",...,"status":"pending"} HTTP 202`). A interface esconde o formulário para quem não é participante, e a spec diz `requireAuth`, então isso não reprova o item. Ainda assim, o brief (R06) fala em compra "pelo participante na vitrine". Vale considerar `requireParticipant`.
2. Outras validações conferidas: cartão com 15 dígitos → `422 {"error":"invalid_request"}`; compra sem login → `401 {"error":"unauthorized"}`; evento rascunho ou inexistente → `404 {"error":"event_not_available"}`.

## Critérios cross-feature do PRD ligados à F03

| Critério | Situação nesta avaliação |
|---|---|
| **CF-02 (`F01 → F03`)** | Coberto por F03-C1: participante novo cadastrado por `POST /api/auth/register` compra na vitrine e vê o ingresso `pendente` e depois `confirmado` em "Meus ingressos". **PASS**. |
| **CF-03 (`F02 → F03`)** | Coberto por F03-C3: o preço antigo fica nos ingressos anteriores e o novo vale para os posteriores. A redução de lotação abaixo de `pending+confirmed` é bloqueada com `422`. **PASS**. |
| F02-AC-3 (R03, R05) | Coberto por F03-C3. **PASS**. |
| CF-06 (`F03 → F04`), CF-09 (`F03 → F05`), CF-11 (`F03 → F06`) | Dependem de F04/F05/F06, que ainda não existem neste commit. Não foram avaliados aqui e ficam para os contratos dessas features. A base que eles consomem (`purchaseTicket`, `tickets` com `price_cents`/`code`/`checked_in`, e o `GatewayWorker`, que só atualiza ingresso `pending` de evento `published`) está presente e funcionou nos testes acima. |

## Limpeza

`./scripts/down.sh` com `COMPOSE_PROJECT_NAME=catraca-aval-f03`, seguido da remoção do volume `catraca-aval-f03_catraca_pgdata` e das imagens `catraca-aval-f03-*`. Depois disso não sobrou nenhum container, volume, rede ou imagem do projeto, e as portas 3120 e 3121 recusam conexão (`000`). A worktree de avaliação foi removida (`git worktree remove --force` + `git worktree prune`).
