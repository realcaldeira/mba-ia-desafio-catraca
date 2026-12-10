# Relatório de avaliação — F05: Check-in e Painel do Evento (eval-01)

- **Feature avaliada:** F05 — Check-in e Painel do Evento (`docs/features/F05-checkin-e-painel/`)
- **Data e hora da avaliação:** 2026-12-10T06:47:24-03:00
- **Commit avaliado:** `fde26407db713042d5b20388640739588eb64f03` (`fde2640`, cabeça de `feature/F05-checkin-e-painel`)
- **Ferramenta:** Claude Code (subagente avaliador com contexto novo)
- **Modelo:** Claude Opus 5.5 (claude-opus-5-5)
- **Veredito geral:** **APPROVED**

## Ambiente e método

- Worktree própria e destacada no commit avaliado; ambiente subido com
  `COMPOSE_PROJECT_NAME=catraca-aval-f05 API_PORT=3141 WEB_PORT=3140 ./scripts/up.sh` (saída: `WEB: http://localhost:3140`, `API: http://localhost:3141`).
- Todas as chamadas foram feitas pelo Nginx da web (`$WEB=http://localhost:3140/api/...`), que é o caminho que as telas usam (`fetch(path)` relativo em `web/src/lib/api.ts`), com sessão por cookie obtida em `POST /api/auth/login` com as credenciais da seed. Algumas chamadas de isolamento foram repetidas direto na API (`:3141`).
- **Simulações no banco, porque F04 e F06 ainda não existem neste commit:**
  - Compra pela API de parceiros: `INSERT INTO tickets (..., user_id, buyer_email, code, status, price_cents, ...) SELECT gen_random_uuid()::text, id, NULL, 'parceiro-<código>@example.com', '<código>', '<status>', price_cents, ... FROM events WHERE id='<evento>'`, ou seja, `user_id` nulo, `buyer_email` preenchido e `price_cents` copiado do preço vigente do evento no instante da inserção (o snapshot que o motor de F03 grava).
  - Cancelamento: `UPDATE events SET status='cancelled' WHERE id='<evento>'` e, para simular o efeito de R11, `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' WHEN 'pending' THEN 'cancelled' ELSE status END`.
- A compra da vitrine foi real (`POST /api/events/:eventId/purchases` com cartão `4000000000000001`), com espera de 6 s para o gateway simulado confirmar.
- Roteiro completo executado: `bash f05-eval.sh` (arquivo de rascunho, fora do repositório). Identificadores da rodada: `E1=evt_fd7aced6dcaf` (A), `E1B=evt_96550cec7937` (A), `E2=evt_b2a1407c83d5` (B), `E3=evt_568de3785690` (A, cancelado no banco), `C1=86N4XRU9`.

## F05-C1: Ordem das mensagens de check-in (R10, CF-09) — **PASS**

**Preparação (E1 do Organizador A, lotação 2, R$ 100,00, publicado):**

```
$ curl -b a.jar -X POST $WEB/api/events/$E1/purchases ...   (como participante, cartão ...0001)
{"ticketId":"tkt_27e7de49a841","code":"86N4XRU9","status":"pending"}  [HTTP 202]
# após 6 s
86N4XRU9|confirmed|10000|f            (code|status|price_cents|user_id IS NULL)
APIC2DEC|declined|10000|t             (ingresso da API simulado, recusado)
BORGC3XX|confirmed|2000|t             (ingresso da API simulado no E2 do Organizador B)
```

**Sequência do contrato, como Organizador A em `POST /api/organizer/events/$E1/checkin`:**

```
$ curl -b a.jar -X POST $WEB/api/organizer/events/evt_fd7aced6dcaf/checkin -d '{"code":"86N4XRU9"}'
{"allowed":true,"message":"Entrada liberada"}  [HTTP 200]
$ curl -b a.jar $WEB/api/organizer/events/evt_fd7aced6dcaf/dashboard
{"confirmed":3,"pending":0,"checkIns":1,"availableSeats":0,"revenueCents":35000,"refunded":0}  [HTTP 200]
$ ... -d '{"code":"86N4XRU9"}'
{"allowed":false,"message":"Ingresso já utilizado"}  [HTTP 200]
$ ... dashboard
{"confirmed":3,"pending":0,"checkIns":1,...}  [HTTP 200]
$ ... -d '{"code":"APIC2DEC"}'
{"allowed":false,"message":"Ingresso não confirmado"}  [HTTP 200]
$ ... -d '{"code":"ZZZZZZZZ"}'
{"allowed":false,"message":"Ingresso inválido para este evento"}  [HTTP 200]
$ ... -d '{"code":"BORGC3XX"}'          (C3, do evento do Organizador B)
{"allowed":false,"message":"Ingresso inválido para este evento"}  [HTTP 200]
$ ... dashboard
{"confirmed":3,"pending":0,"checkIns":1,"availableSeats":0,"revenueCents":35000,"refunded":0}  [HTTP 200]
```

Estado no banco depois da sequência (`code|status|checked_in|checked_in_at IS NOT NULL`):

```
86N4XRU9|confirmed|t|t
APIC2DEC|declined|f|f
APIT3OK1|confirmed|f|f
APIT4OK2|confirmed|f|f
BORGC3XX|confirmed|f|f
```

**Precedência completa das 5 regras (verificações adicionais):**

| Caso | Regras em jogo | Resposta obtida |
|---|---|---|
| E1B: ingresso da API `pending` (`APIPEND1`) | 3 | `Ingresso não confirmado` |
| E1B: `"  apiokc10 "` (minúsculas e espaços, ingresso confirmado) | 5 | `Entrada liberada` |
| E1B: ingresso `declined` com `checked_in = true` forçado (`DECCHKIN`) | 3 antes de 4 | `Ingresso não confirmado` |
| E3 cancelado: `ZZZZZZZZ` | 1 antes de 2 | `Ingresso inválido para este evento` |
| E3 cancelado: `86N4XRU9` (código válido de E1) | 1 antes de 2 | `Ingresso inválido para este evento` |
| E3 cancelado: `E3CONF01` confirmado, sem check-in | 2 antes de 5 | `Evento cancelado` |
| E3 cancelado: `E3PEND01` pendente | 2 antes de 3 | `Evento cancelado` |
| E3 cancelado: `E3USED01` confirmado com check-in | 2 antes de 4 | `Evento cancelado` |
| E3 cancelado: `E3DECL01` recusado | 2 antes de 3 | `Evento cancelado` |
| E3 cancelado, após simular R11 (`E3CONF01` = `refunded`) | 2 | `Evento cancelado` |

Nenhuma tentativa em E3 cancelado alterou `checked_in` (`E3CONF01|confirmed|f`, `E3PEND01|pending|f`, `E3USED01|confirmed|t`).

**Código:** `api/src/services/checkin.service.ts` trava a linha do evento (`SELECT ... FROM events WHERE id = $1 FOR UPDATE`), busca o ingresso só dentro do evento (`WHERE event_id = $1 AND UPPER(code) = UPPER(TRIM($2)) FOR UPDATE`) e aplica `!ticket` → `cancelled` → `status !== 'confirmed'` → `checked_in` → `UPDATE ... SET checked_in = TRUE`. A tela `web/src/components/EventCheckinForm.tsx` chama `POST /api/organizer/events/${eventId}/checkin` com `{ code }`, mostra `result.message` sem transformação e recarrega o painel (`onCheckedIn={loadDashboard}`); o formulário fica fora do bloco `event.status !== 'cancelled'` em `OrganizerEventManagePage.tsx`, então continua disponível em evento cancelado e mostra `Evento cancelado`. O bundle servido em `$WEB/assets/index-CDKzSbvQ.js` contém `Check-in de ingressos` e `/checkin`.

**Conclusão:** as 5 mensagens são exatamente as de R10, na ordem de R10, e `Check-ins` passa a 1 só na primeira tentativa de C1. Ingressos com `user_id` nulo (API) validam no check-in como os da vitrine.

## F05-C2: Painel consolidado e preço gravado em cada compra (R03, R12, CF-08, CF-09) — **PASS**

**Montagem exata do contrato em E1:** 1 confirmado da vitrine a R$ 100,00 (`86N4XRU9`), 1 confirmado da API a R$ 100,00 (`APIT3OK1`), 1 recusado da API (`APIC2DEC`); depois, edição pela rota da tela:

```
$ curl -b a.jar -X PUT $WEB/api/organizer/events/$E1 ... "capacity":1,"priceCents":10000
{"error":"capacity_below_occupied"}  [HTTP 422]
$ curl -b a.jar -X PUT $WEB/api/organizer/events/$E1 ... "capacity":3,"priceCents":15000
PUT preço 15000 lotação 3 -> 200
3|15000                                  (events.capacity|events.price_cents)
APIT4OK2|confirmed|15000|t               (ingresso da API depois da mudança de preço)
```

Ingressos de E1 (`code|status|price_cents|user_id IS NULL|checked_in`):

```
86N4XRU9|confirmed|10000|f|f
APIC2DEC|declined|10000|t|f
APIT3OK1|confirmed|10000|t|f
APIT4OK2|confirmed|15000|t|f
```

Painel antes e depois do check-in de C1:

```
$ curl -b a.jar $WEB/api/organizer/events/evt_fd7aced6dcaf/dashboard
{"confirmed":3,"pending":0,"checkIns":0,"availableSeats":0,"revenueCents":35000,"refunded":0}  [HTTP 200]
# após "Entrada liberada" de 86N4XRU9
{"confirmed":3,"pending":0,"checkIns":1,"availableSeats":0,"revenueCents":35000,"refunded":0}  [HTTP 200]
```

A receita é 10000 + 10000 + 15000 = 35000, e não 3 × 15000 = 45000; o recusado não entra. O painel soma `price_cents` de cada ingresso confirmado (`SUM(price_cents) FILTER (WHERE status = 'confirmed')` em `api/src/services/dashboard.service.ts`), e não o preço atual do evento.

**Os 6 números na tela:** `web/src/components/EventDashboardPanel.tsx` exibe `Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita` (via `formatBrl`) e `Estornados`, alimentado por `GET /api/organizer/events/${eventId}/dashboard` em `OrganizerEventManagePage.tsx` (no carregamento, depois de publicar, de salvar e de cada check-in). A função `formatBrl`, executada com os mesmos valores:

```
$ node -e '... formatBrl(35000), formatBrl(0)'
R$ 350,00 | R$ 0,00
```

O rótulo e o valor saem como `<strong>Receita:</strong> <span>R$ 350,00</span>`, ou seja, `Confirmados: 3`, `Pendentes: 0`, `Check-ins: 1`, `Vagas disponíveis: 0`, `Receita: R$ 350,00`, `Estornados: 0`. O bundle servido contém `Painel do evento`, `Vagas disponíveis`, `Estornados`, `Receita` e `/dashboard`.

**Verificações adicionais dos números:**

```
# E1B (lotação 5): 1 pendente, 1 confirmado com check-in, 1 recusado
{"confirmed":1,"pending":1,"checkIns":1,"availableSeats":3,"revenueCents":3000,"refunded":0}
# E3 publicado (lotação 5): 2 confirmados (1 com check-in), 1 pendente, 1 recusado
{"confirmed":2,"pending":1,"checkIns":1,"availableSeats":2,"revenueCents":10000,"refunded":0}
# E3 depois de status='cancelled' no banco: vagas zeradas (R05)
{"confirmed":2,"pending":1,"checkIns":1,"availableSeats":0,"revenueCents":10000,"refunded":0}
# E3 depois de simular R11 (confirmed->refunded, pending->cancelled)
{"confirmed":0,"pending":0,"checkIns":0,"availableSeats":0,"revenueCents":0,"refunded":2}
```

Pendentes ocupam vaga (5 − 1 − 1 = 3), recusado não ocupa, estornado não conta como receita nem como confirmado, e `Check-ins` só conta confirmados com check-in (`E3USED01` estornado deixou de contar).

**Conclusão:** os 6 números batem exatamente com o critério do contrato (`3 / 0 / 1 / 0 / R$ 350,00 / 0`), somando vitrine e API e usando o preço gravado em cada compra confirmada.

## F05-C3: Isolamento de painel e check-in (R13, CF-07) — **PASS**

Alvo: E1 do Organizador A, usando no check-in o ingresso confirmado `APIT3OK1`, ainda sem check-in (`antes: APIT3OK1:false`).

```
-- Organizador B --
$ curl -b b.jar $WEB/api/organizer/events/evt_fd7aced6dcaf/dashboard
{"error":"forbidden"}  [HTTP 403]
$ curl -b b.jar -X POST $WEB/api/organizer/events/evt_fd7aced6dcaf/checkin -d '{"code":"APIT3OK1"}'
{"error":"forbidden"}  [HTTP 403]
-- Participante --
$ curl -b p.jar .../dashboard
{"error":"forbidden"}  [HTTP 403]
$ curl -b p.jar -X POST .../checkin -d '{"code":"APIT3OK1"}'
{"error":"forbidden"}  [HTTP 403]
-- Visitante (sem cookie) --
$ curl .../dashboard
{"error":"unauthorized"}  [HTTP 401]
$ curl -X POST .../checkin -d '{"code":"APIT3OK1"}'
{"error":"unauthorized"}  [HTTP 401]
-- Organizador A no E2 do Organizador B --
$ curl -b a.jar $WEB/api/organizer/events/evt_b2a1407c83d5/dashboard
{"error":"forbidden"}  [HTTP 403]
$ curl -b a.jar -X POST $WEB/api/organizer/events/evt_b2a1407c83d5/checkin -d '{"code":"BORGC3XX"}'
{"error":"forbidden"}  [HTTP 403]
-- Direto na API (:3141) --
$ curl -b b.jar $API/api/organizer/events/evt_fd7aced6dcaf/dashboard
{"error":"forbidden"}  [HTTP 403]
$ curl -X POST $API/api/organizer/events/evt_fd7aced6dcaf/checkin -d '{"code":"APIT3OK1"}'
{"error":"unauthorized"}  [HTTP 401]
```

Depois das tentativas:

```
APIT3OK1|f|          (code|checked_in|checked_in_at)
BORGC3XX|f|
$ curl -b a.jar $WEB/api/organizer/events/evt_fd7aced6dcaf/dashboard
{"confirmed":3,"pending":0,"checkIns":1,"availableSeats":0,"revenueCents":35000,"refunded":0}  [HTTP 200]
```

As respostas negadas têm só `{"error":...}`, sem número, nome ou status do evento, e nenhuma alterou `checked_in`. Na interface, `/organizer/events/:eventId` fica atrás de `ProtectedRoute allowedRole="organizer"` (`web/src/App.tsx`) e, se `GET /api/organizer/events/:eventId` falhar (outro dono), a página cai em `accessDenied` antes de renderizar painel e check-in.

**Conclusão:** outro organizador e participante recebem 403 e visitante recebe 401, nas duas rotas, sem vazar dados e sem alterar o check-in.

## Observações (não reprovam)

1. Para evento inexistente, as duas rotas respondem `404 {"error":"event_not_found"}`, mas o `spec.md` dizia "se não existe ou não é dono -> 403". Não vaza dados de evento de outro organizador, porque evento de outro dono responde 403 e a resposta não traz conteúdo. O contrato não cobre esse caso.
2. O check-in responde HTTP 200 com `{ allowed, message }` mesmo quando nega a entrada. Essa foi uma decisão documentada no spec, e a tela exibe `message` literalmente.
3. `scripts/down.sh` roda `down --remove-orphans` sem `-v`, então o volume `catraca_pgdata` fica. Removi o volume desta avaliação à mão. Isso não afeta o contrato da F05.

## Gates

```
$ COMPOSE_PROJECT_NAME=catraca-aval-f05 API_PORT=3141 WEB_PORT=3140 ./scripts/gates.sh
[gates] 2/4 Validando typecheck e build da Web...      (tsc --noEmit sem erros)
[gates] 3/4 Validando typecheck da API...              (tsc --noEmit sem erros)
[gates] 4/4 ... executando testes automatizados da API...
 ✓ src/__tests__/f05-checkin-dashboard.test.ts (5 tests)
   ✓ F05-C1: aplica as mensagens de R10 na sequencia do contrato e conta um unico check-in
   ✓ R10: em evento cancelado, codigo invalido vem antes de Evento cancelado, que vem antes de nao confirmado e ja utilizado
   ✓ F05-C2: consolida vitrine e API com precos mistos de R$ 100 e R$ 150 (R03, R12)
   ✓ R05, R12: painel conta pendentes e estornados e zera vagas em evento cancelado
   ✓ F05-C3: isola painel e check-in por organizador, participante e visitante (R13)
 Test Files  4 passed (4)
      Tests  15 passed (15)
[gates] Todos os gates passaram.
EXIT=0
```

## Itens que falharam

Nenhum.

## Critérios cruzados do PRD que dependem desta feature

| Critério | Situação nesta avaliação |
|---|---|
| CF-07 (`F01 -> F05`) | Verificado: o Organizador B recebe 403 no painel e no check-in do E1 (F05-C3). |
| CF-08 (`F02 -> F05`) | Verificado: a página `/organizer/events/:eventId` renderiza painel e check-in, o painel recarrega depois de salvar a edição, a mudança de lotação e de status reflete em `Vagas disponíveis` e o formulário continua disponível em evento cancelado (código e chamadas). |
| CF-09 (`F03 -> F05`) | Verificado com a compra real da vitrine e ingressos da API simulados no banco: somam igualmente no painel com o preço de cada compra, o código de F03 valida no check-in e o código de evento de outro organizador dá `Ingresso inválido para este evento`. A verificação com ingressos criados pela rota real de F04 fica para depois da integração de F04. |
| CF-13 (`F05 -> F06`) | Pré-verificado com cancelamento e estornos simulados no banco: check-in → `Evento cancelado` e painel `0 / 0 / 0 / 0 / R$ 0,00 / Estornados 2`. Precisa ser confirmado com o cancelamento real de F06. |
| F06-AC-4 (R05, R10, R12) | Mesma pré-verificação de CF-13. Depende de F06. |

## Limpeza

`./scripts/down.sh` com `COMPOSE_PROJECT_NAME=catraca-aval-f05` derrubou os containers e a rede. Depois removi à mão o volume `catraca-aval-f05_catraca_pgdata` e as imagens `catraca-aval-f05-*`. Conferi o resultado: `docker ps -a`, `docker volume ls` e `docker network ls` filtrados por `catraca-aval-f05` voltaram vazios, e as portas 3140 e 3141 não respondem (`curl` → `000`). A worktree de avaliação foi removida com `git worktree remove --force` e `git worktree prune`.
