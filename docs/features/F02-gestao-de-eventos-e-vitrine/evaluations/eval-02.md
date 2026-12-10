# Avaliação — F02: Gestão de Eventos e Vitrine (`F02-gestao-de-eventos-e-vitrine`)

- **Feature avaliada:** `F02-gestao-de-eventos-e-vitrine`
- **Data e hora da avaliação:** `2026-12-10T06:35:56-03:00`
- **Commit avaliado:** `bc797376a61c51ef027d49477bfa0dd7c5d7ae93` (`bc79737`)
- **Ferramenta:** `Claude Code (subagente avaliador com contexto novo)`
- **Modelo:** `Claude Opus 5.5 (claude-opus-5-5)`
- **Veredito geral:** `APPROVED`

> Avaliação independente do contrato inteiro (`contract.md`, itens F02-C1 a F02-C4). O relatório anterior (`eval-01`, REJECTED) não foi usado como roteiro; todos os itens foram exercitados de novo, ao vivo, contra o ambiente em execução.

---

## Ambiente

- Worktree própria criada com `git worktree add --detach .../wt-aval/F02-bc79737 bc797376a61c51ef027d49477bfa0dd7c5d7ae93`.
- Subida pelo harness do commit:
  ```sh
  COMPOSE_PROJECT_NAME=catraca-aval-f02 API_PORT=3111 WEB_PORT=3110 ./scripts/up.sh
  ```
  ```text
  [catraca] Criando .env local com segredos gerados nesta maquina...
  [catraca] Subindo servicos (db, api, web)...
  [catraca] Aguardando API em http://localhost:3111/health...
  [catraca] Executando migrations e seed idempotente...
  [catraca] Aguardando Web em http://localhost:3110...
  [catraca] Ambiente pronto:
  EXIT=0
  ```
  Nesta avaliação: `$API=http://localhost:3111`, `$WEB=http://localhost:3110` (o proxy Nginx da web encaminha `/api/` para a API, então as chamadas via `$WEB/api/...` são exatamente as rotas que as telas usam).
- Login das 3 contas da seed (cookies guardados em arquivos separados):
  ```sh
  curl -s -c ck-a.txt -X POST $API/api/auth/login -H 'Content-Type: application/json' --data-binary @login-a.json
  ```
  ```text
  == login a (org-a@catraca.local)
  {"user":{"id":"usr_org_a","name":"Organizador A","email":"org-a@catraca.local","role":"organizer"}} HTTP 200
  == login b (org-b@catraca.local)
  {"user":{"id":"usr_org_b","name":"Organizador B","email":"org-b@catraca.local","role":"organizer"}} HTTP 200
  == login p (participante@catraca.local)
  {"user":{"id":"usr_part_seed","name":"Participante Seed","email":"participante@catraca.local","role":"participant"}} HTTP 200
  ```

---

## F02-C1: Nascimento em Rascunho e Visibilidade na Vitrine (R02) — **PASS**

**Comandos e evidência (API):**
```sh
# FUT = mês seguinte
curl -s -b ck-a.txt -X POST $API/api/organizer/events -H 'Content-Type: application/json' \
  -d '{"name":"E1 Aval F02","startsAt":"2027-01-10T09:36:36.107Z","location":"Bar do Teste","capacity":2,"priceCents":10000}'
```
```text
{"event":{"id":"evt_4f5ff53c4c66","name":"E1 Aval F02","startsAt":"2027-01-10T09:36:36.107Z","location":"Bar do Teste","capacity":2,"priceCents":10000,"status":"draft","occupiedSeats":0,"availableSeats":2}}
HTTP 201
```
Antes de publicar (deslogado):
```text
== GET /api/events (deslogado, API)
{"events":[]}
HTTP 200
== GET /api/events via WEB proxy (deslogado)
{"events":[]}
HTTP 200
== GET /api/events/$E1 (deslogado)
{"error":"event_not_found"}
HTTP 404
```
Banco:
```sh
docker compose exec -T db psql -U catraca -d catraca -c "SELECT id,name,status,capacity,price_cents,organizer_id FROM events WHERE id='evt_4f5ff53c4c66';"
```
```text
 evt_4f5ff53c4c66 | E1 Aval F02 | draft  |        2 |       10000 | usr_org_a
```
Publicação e consulta depois:
```sh
curl -s -b ck-a.txt -X POST $API/api/organizer/events/evt_4f5ff53c4c66/publish
curl -s $API/api/events ; curl -s $WEB/api/events ; curl -s $WEB/api/events/evt_4f5ff53c4c66
```
```text
{"event":{"id":"evt_4f5ff53c4c66",...,"status":"published","occupiedSeats":0,"availableSeats":2}}
HTTP 200
== GET /api/events (deslogado)
{"events":[{"id":"evt_4f5ff53c4c66","name":"E1 Aval F02","startsAt":"2027-01-10T09:36:36.107Z","location":"Bar do Teste","capacity":2,"priceCents":10000,"availableSeats":2}]}
HTTP 200
== GET /api/events via WEB
(mesmo payload) HTTP 200
== GET /api/events/$E1 via WEB
{"event":{"id":"evt_4f5ff53c4c66",...,"priceCents":10000,"availableSeats":2}}
HTTP 200
== SQL depois
 evt_4f5ff53c4c66 | published
```

**Interface (código + bundle servido):**
- `GET $WEB/` deslogado → `HTTP 200`, `text/html` com `<script type="module" ... src="/assets/index-fEV8NiQv.js">`.
- `web/src/pages/ShowcasePage.tsx:20` chama `apiRequest('/api/events')` (sem exigir login); lista vazia renderiza `Nenhum evento publicado no momento.` (`:32`); cada evento mostra nome, data, local, `Preço: {formatBrl(priceCents)}` (`:41`) e `Vagas disponíveis: N` (`:44`). Como a fonte é exatamente `GET /api/events`, antes da publicação a vitrine não mostra E1 e depois mostra `E1 Aval F02`, `R$ 100,00`, `Vagas disponíveis: 2`.
- `formatBrl(10000)` → `R$ 100,00` (`web/src/lib/api.ts`). As strings `Nenhum evento publicado no momento.` e `Ingressos esgotados` estão no bundle servido (contagem `grep -F` no `index-fEV8NiQv.js`: 1 e 2).
- Backend: `api/src/services/event.service.ts:271` (`WHERE status = 'published'`) e `:283` (detalhe público só `published`).

**Conclusão:** antes da publicação E1 está `draft` e não aparece em `GET /api/events` (nem via proxy da web); após publicar aparece com `availableSeats: 2` e `priceCents: 10000`. PASS.

---

## F02-C2: Rejeição de Data no Passado e Valores Inválidos (R01) — **PASS**

**Criação (rota usada pela web, via `$WEB/api/...`):**
```sh
# PAST = ontem (2026-12-09T09:37:00.739Z)
curl -s -b ck-a.txt -X POST $WEB/api/organizer/events -H 'Content-Type: application/json' -d '{"name":"Invalido <tag>","startsAt":"<data>","location":"X","capacity":<cap>,"priceCents":<preço>}'
```
```text
count antes: 1
== CREATE past (via WEB proxy)
{"error":"starts_at_must_be_future"} HTTP 422
== CREATE cap0 (via WEB proxy)
{"error":"invalid_capacity"} HTTP 422
== CREATE price0 (via WEB proxy)
{"error":"invalid_price"} HTTP 422
== CREATE capneg (via WEB proxy)
{"error":"invalid_capacity"} HTTP 422
== CREATE pricefrac (via WEB proxy)
{"error":"invalid_request"} HTTP 422
count depois: 1
SELECT count(*) FROM events WHERE name LIKE 'Invalido%'  ->  0
== empty name / location
{"error":"invalid_request"} HTTP 422
{"error":"invalid_request"} HTTP 422
```

**Edição de E1 (já publicado):**
```sh
curl -s -b ck-a.txt -X PUT $WEB/api/organizer/events/evt_4f5ff53c4c66 -H 'Content-Type: application/json' -d '{"name":"Editado <tag>",...}'
```
```text
== EDIT E1 past (via WEB proxy)
{"error":"starts_at_must_be_future"} HTTP 422
== EDIT E1 cap0 (via WEB proxy)
{"error":"invalid_capacity"} HTTP 422
== EDIT E1 price0 (via WEB proxy)
{"error":"invalid_price"} HTTP 422
== E1 no banco após edições inválidas
evt_4f5ff53c4c66|E1 Aval F02|2027-01-10 09:36:36.107+00|Bar do Teste|2|10000|published
```

**Interface (código):**
- Criação (`web/src/pages/OrganizerEventsPage.tsx`): `starts_at_must_be_future` → `A data de início deve estar no futuro.` (`:75`); demais 422 (preço 0, lotação inválida) → `Verifique os dados informados (nome, data futura, local, lotação >= 1 e preço > 0).` (`:77`), exibidos em `.alert-error`; a lista só é recarregada no sucesso. Preço digitado `0,00`/`0` é convertido para `priceCents: 0` (verificado executando `parseBrlInputToCents`: `"0,00" -> 0`, `"100,00" -> 10000`, `"125,50" -> 12550`) e cai no 422 `invalid_price`. Lotação `0` é barrada antes do envio pela validação nativa do campo (`type="number" min={1} step={1}`, `:126`), que exibe a mensagem do navegador; se ignorada, a API devolve 422 e a mensagem genérica aparece.
- Edição (`web/src/pages/OrganizerEventManagePage.tsx`): `starts_at_must_be_future` → `A data de início deve estar no futuro.` (`:118`); outros erros (preço 0, lotação 0) → `Não foi possível salvar as alterações.` (`:123`); `setEvent`/`syncForm` só rodam no sucesso, então os dados exibidos não mudam. Lotação com `min={1}` (`:188`).
- As mensagens estão no bundle servido (`A data de início deve estar no futuro.`: 2 ocorrências; `Verifique os dados informados`: 1; `Não foi possível salvar as alterações.`: 1).

**Conclusão:** data de ontem, lotação 0 e preço 0 geram `422` na criação e na edição; nenhum evento é criado e E1 permanece inalterado no banco; a UI tem mensagem de erro para cada caso. PASS.

---

## F02-C3: Página Própria de Gestão e Edição (R04, R03) — **PASS**

**Comandos e evidência:**
```sh
curl -s -b ck-a.txt $WEB/organizer/events/evt_4f5ff53c4c66 -o page.html -w 'HTTP %{http_code} content-type=%{content_type}\n'
curl -s -b ck-a.txt $WEB/api/organizer/events/evt_4f5ff53c4c66
curl -s -b ck-a.txt -X PUT $WEB/api/organizer/events/evt_4f5ff53c4c66 -H 'Content-Type: application/json' \
  -d '{"name":"E1 Aval F02 Editado","startsAt":"2027-01-10T09:36:36.107Z","location":"Bar do Teste","capacity":3,"priceCents":12550}'
curl -s -b ck-a.txt $WEB/api/organizer/events/evt_4f5ff53c4c66
```
```text
HTTP 200 content-type=text/html
<script type="module" crossorigin src="/assets/index-fEV8NiQv.js">
== C3 GET detalhe antes (A)
{"event":{"id":"evt_4f5ff53c4c66","name":"E1 Aval F02",...,"capacity":2,"priceCents":10000,"status":"published","occupiedSeats":0,"availableSeats":2}}
HTTP 200
== C3 PUT edicao (A): nome/preco/lotacao 3
{"event":{"id":"evt_4f5ff53c4c66","name":"E1 Aval F02 Editado",...,"capacity":3,"priceCents":12550,"status":"published","occupiedSeats":0,"availableSeats":3}}
HTTP 200
== C3 GET detalhe depois (A)
{"event":{"id":"evt_4f5ff53c4c66","name":"E1 Aval F02 Editado",...,"capacity":3,"priceCents":12550,...,"availableSeats":3}}
HTTP 200
== SQL
evt_4f5ff53c4c66|E1 Aval F02 Editado|3|12550|published|t     (updated_at > created_at)
== vitrine após edição
{"events":[{"id":"evt_4f5ff53c4c66","name":"E1 Aval F02 Editado",...,"capacity":3,"priceCents":12550,"availableSeats":3}]}
```

**Interface (código):**
- Rota dedicada `/organizer/events/:eventId` (`web/src/App.tsx:31`), protegida por `ProtectedRoute allowedRole="organizer"`; a string da rota está no bundle servido.
- `OrganizerEventManagePage.tsx` carrega `GET /api/organizer/events/${eventId}`, mostra nome, status, ID, data, local, lotação e `Preço vigente`; o formulário de edição envia `PUT /api/organizer/events/${eventId}` (`:102`) e, no sucesso, atualiza o card e mostra `Alterações salvas.`; botão `Publicar evento` só quando `draft` chama `POST .../publish` (`:76`).
- Edição usa `SELECT ... FOR UPDATE` (`api/src/services/event.service.ts:176`) e checa `capacity >= occupiedSeats`.

**Conclusão:** a URL dedicada responde e a tela consome a rota de detalhe do dono; nome, preço e lotação (2 → 3) foram alterados e persistidos (API, banco e vitrine). A parte de R03 com ingressos reais fica para CF-03, como o próprio contrato define. PASS.

---

## F02-C4: Isolamento por Organizador e Bloqueio de Perfis (R13, CF-01) — **PASS**

**Comandos e evidência (rotas da web via `$WEB/api` e API direta):**
```text
== [b] GET /api/organizer/events
{"events":[]}
HTTP 200
== [b] GET /api/organizer/events/$E1
{"error":"forbidden"}
HTTP 403
== [b] PUT
{"error":"forbidden"}
HTTP 403
== [b] POST publish
{"error":"forbidden"}
HTTP 403
== [p] GET /api/organizer/events
{"error":"forbidden"}
HTTP 403
== [p] GET /api/organizer/events/$E1
{"error":"forbidden"}
HTTP 403
== [p] PUT
{"error":"forbidden"}
HTTP 403
== [p] POST publish
{"error":"forbidden"}
HTTP 403
== [visitante] GET /api/organizer/events
{"error":"unauthorized"}
HTTP 401
== [visitante] GET /api/organizer/events/$E1 (API direta)
{"error":"unauthorized"}
HTTP 401
== [visitante] PUT
{"error":"unauthorized"}
HTTP 401
== [visitante] publish
{"error":"unauthorized"}
HTTP 401
== [b] direto API GET detalhe
{"error":"forbidden"}
HTTP 403
== [A] lista
{"events":[{"id":"evt_4f5ff53c4c66","name":"E1 Aval F02 Editado",...}]}
HTTP 200
```
Nenhum payload de erro contém campo de E1. Após as tentativas de B, participante e visitante, o banco continua com `evt_4f5ff53c4c66|E1 Aval F02 Editado|3|12550|published`.

HTML de `/organizer/events/$E1` (shell da SPA) para visitante, B e participante: `HTTP 200` e `grep -c "E1 Aval"` = `0` nos três casos.

**Interface (código):**
- Visitante e participante: `ProtectedRoute` (`web/src/components/ProtectedRoute.tsx:19`) renderiza `Acesso restrito` / `Você não tem permissão para acessar esta área.` antes de montar a página; nenhuma chamada ao detalhe é feita.
- Organizador B: a página chama `GET /api/organizer/events/$E1`, recebe 403, cai no `catch` → `setAccessDenied(true)` (`OrganizerEventManagePage.tsx:49`) e renderiza só `Evento indisponível` / `Você não tem permissão para visualizar ou gerenciar este evento.` (`:64`), sem nome, números ou dados de E1 (o objeto `event` fica `null`).
- Lista `/organizer` usa `GET /api/organizer/events` (`OrganizerEventsPage.tsx:35`), que filtra `WHERE organizer_id = $1`; B recebeu lista vazia.
- Backend: checagem de dono em detalhe, edição e publicação (`event.service.ts:161`, `:184`, `:243`).

**Conclusão:** lista de B sem E1; detalhe responde 403 para B e participante e 401 para visitante, sem dados; a tela não tem como renderizar dados de E1 para esses perfis. PASS.

---

## Gates

```sh
COMPOSE_PROJECT_NAME=catraca-aval-f02 API_PORT=3111 WEB_PORT=3110 ./scripts/gates.sh
```
```text
[gates] 2/4 Validando typecheck e build da Web...
> catraca-web@1.0.0 typecheck
> tsc -p tsconfig.json --noEmit
[gates] 3/4 Validando typecheck da API...
> catraca-api@1.0.0 typecheck
> tsc -p tsconfig.json --noEmit
[gates] 4/4 Subindo db-test e executando testes automatizados da API...
 ✓ src/__tests__/f02-events.test.ts (3 tests) 1277ms
   ✓ F02 - Gestao de Eventos e Vitrine > evento nasce draft fora da vitrine e aparece apos publicacao (R02)  306ms
   ✓ F02 - Gestao de Eventos e Vitrine > isola eventos entre organizadores, participante e visitante (R13, CF-01)  425ms
 ✓ src/__tests__/f01-auth.test.ts (3 tests) 1609ms
   ✓ F01 - Identidade e Acesso > seed e idempotente e permite login dos 3 usuarios  862ms
 Test Files  2 passed (2)
      Tests  6 passed (6)
[gates] Todos os gates passaram.
EXIT=0
```
(O vitest lista individualmente só os testes acima do limite de lentidão; a contagem `3 tests` da F02 e `6 passed` confirma que o terceiro teste, `rejeita data no passado na criacao e edicao e valida lotacao/preco (R01, R03)`, também passou.)

---

## Itens que falharam

Nenhum.

## Observações (não bloqueiam o contrato)

1. `countOccupiedSeats` (`api/src/services/seat-counter.ts:7`) ainda devolve `0` fixo, porque a tabela `tickets` só chega na F03. A regra "lotação não pode ficar abaixo de `pending + confirmed`" (R03/R05) só fica de fato verificável em CF-03; a F03 precisa trocar esse stub pela contagem real dentro da mesma transação com `FOR UPDATE`.
2. Na edição, erros de preço/lotação inválidos mostram a mensagem genérica `Não foi possível salvar as alterações.`; funciona, mas uma mensagem específica seria mais clara.
3. Lotação `0` na UI é barrada pela validação nativa do navegador (`min={1}`), não por mensagem da aplicação.
4. Para outro organizador, evento inexistente dá `404` e evento alheio dá `403`; isso revela que o ID existe, mas não expõe dados, e o contrato pede exatamente 403.

## Critérios cruzados do PRD que dependem desta feature

- **CF-01 (`F01 -> F02`):** coberto por F02-C4 — PASS nesta avaliação.
- **CF-03 (`F02 -> F03`):** preço novo só para compras posteriores e bloqueio de redução de lotação abaixo de `pending + confirmed` — depende da F03 (stub de assentos acima).
- **CF-05 (`F02 -> F04`):** `draft` fora de `GET /api/partner/events` e `404 event_not_available` — depende da F04.
- **CF-08 (`F02 -> F05`):** a página `/organizer/events/:eventId` deve receber painel e check-in — depende da F05.
- **CF-10 (`F02 -> F06`):** cancelamento tira o evento da vitrine e bloqueia edição e republicação (a API já devolve `409 event_cancelled` em edição/publicação de evento `cancelled`) — depende da F06.

## Limpeza

- `COMPOSE_PROJECT_NAME=catraca-aval-f02 ./scripts/down.sh` e `docker compose --profile test down -v --remove-orphans`: containers, rede `catraca-aval-f02_default` e volume `catraca-aval-f02_catraca_pgdata` removidos; imagens `catraca-aval-f02-*` removidas.
- `curl` depois: `API 000`, `WEB 000` (portas 3111/3110 sem resposta).
- Worktree removida com `git worktree remove --force` e `git worktree prune`.
