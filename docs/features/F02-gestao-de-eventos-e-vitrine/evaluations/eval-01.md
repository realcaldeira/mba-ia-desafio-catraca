# Avaliação — F02: Gestão de Eventos e Vitrine (`F02-gestao-de-eventos-e-vitrine`)

- **Feature avaliada:** `F02-gestao-de-eventos-e-vitrine`
- **Data e hora da avaliação:** `2026-12-08T21:35:39-03:00`
- **Commit avaliado:** `121b47e4b02f0c2a48971811a5a92fb1936bc246` (`121b47e`)
- **Ferramenta:** `Antigravity CLI`
- **Modelo:** `Gemini 4 Neon (High)`
- **Veredito geral:** `REJECTED`

> **Motivo do veredito (`REJECTED`):** Durante esta avaliação, os comandos fora do sandbox necessários para exercitar o fluxo completo ao vivo contra `http://localhost:3001` e `http://localhost:3000` (tanto o script Node/Chrome CDP quanto a sequência de `curl` autenticada contra `/api/organizer/events`) falharam por **timeout de permissão (60s)** aguardando aprovação do usuário. Adicionalmente, a suíte automatizada existente (`api/src/__tests__/f02-events.test.ts` via `./scripts/gates.sh`) não cobre todos os critérios do contrato (em especial `F02-C3`, validação de `capacity: 0`/`priceCents: 0` em `F02-C2`, `priceCents: 10000` em `F02-C1` e toda a camada Web). Sem evidência executada completa, os itens não integralmente comprovados são marcados como `FAIL`.

---

## Evidências Base Executadas

### 1. Saúde inicial do ambiente (`http://localhost:3001` e `http://localhost:3000`)
- **Comandos executados:**
  ```sh
  curl -i -s http://localhost:3001/health
  curl -s -o /dev/null -w "WEB_HTTP %{http_code}\n" http://localhost:3000/
  curl -i -s http://localhost:3001/api/events
  ```
- **Evidência literal observada:**
  ```text
  HTTP/1.1 200 OK
  content-type: application/json; charset=utf-8
  content-length: 15
  Date: Wed, 09 Dec 2026 00:31:00 GMT
  Connection: keep-alive
  Keep-Alive: timeout=72

  {"status":"ok"}
  WEB_HTTP 200

  HTTP/1.1 200 OK
  content-type: application/json; charset=utf-8
  content-length: 13
  Date: Wed, 09 Dec 2026 00:32:06 GMT
  Connection: keep-alive
  Keep-Alive: timeout=72

  {"events":[]}
  ```

### 2. Execução de `./scripts/gates.sh` (build, typecheck API/Web e suíte Vitest contra `db-test`)
- **Comando executado:**
  ```sh
  ./scripts/gates.sh
  ```
- **Evidência literal observada:**
  ```text
  [gates] 2/4 Validando typecheck e build da Web...
  > catraca-web@1.0.0 typecheck
  > tsc -p tsconfig.json --noEmit

  [gates] 3/4 Validando typecheck da API...
  > catraca-api@1.0.0 typecheck
  > tsc -p tsconfig.json --noEmit

  [gates] 4/4 Subindo db-test e executando testes automatizados da API...
   ✓ src/__tests__/f02-events.test.ts (3 tests) 1358ms
     ✓ F02 - Gestao de Eventos e Vitrine > evento nasce draft fora da vitrine e aparece apos publicacao (R02)  328ms
     ✓ F02 - Gestao de Eventos e Vitrine > isola eventos entre organizadores, participante e visitante (R13, CF-01)  460ms
   ✓ src/__tests__/f01-auth.test.ts (3 tests) 1675ms
     ✓ F01 - Identidade e Acesso > seed e idempotente e permite login dos 3 usuarios  870ms

   Test Files  2 passed (2)
        Tests  6 passed (6)
  [gates] Todos os gates passaram.
  ```
  *(Nota: os 3 testes de `f02-events.test.ts` passaram; o runner omitiu uma linha de título individual no resumo por paralelismo/buffer, mantendo a contagem `3/3` e `✓ src/__tests__/f02-events.test.ts (3 tests)`.)*

### 3. Bloqueio de execução ao vivo (API autenticada + UI em Chrome Headless)
- **Comandos tentados com `BypassSandbox: true`:**
  1. `node /Users/lcaldeic/.gemini/antigravity-cli/brain/83d5eda9-aac3-4282-a8fe-48edc66b7d6d/scratch/verify_f02.mjs` (fluxo UI em Chrome headless + API para `F02-C1`..`F02-C4`)
  2. Pipeline `curl` contra `http://localhost:3001` e `http://localhost:3000` (login dos 3 usuários, criação/publicação/edição/isolamento e verificação HTTP do proxy Nginx)
- **Erro literal observado:**
  ```text
  Encountered error in tool execution: permission check failed for unsandboxed "...": Permission prompt for action 'command' on target '...' timed out waiting for user response after 60s; the user did not respond, which is not an explicit denial.
  ```

---

## Avaliação dos Itens do Contrato

### F02-C1: Nascimento em Rascunho e Visibilidade na Vitrine (R02) — **FAIL**

- **Critério do contrato:** Criar E1 como Organizador A (data futura, lotação 2, preço R$ 100,00) sem publicar; consultar `GET $API/api/events` e abrir `/` deslogado; publicar E1 (`POST $API/api/organizer/events/$E1/publish`); confirmar que antes não aparece na API nem na vitrine e após publicar aparece com `availableSeats: 2` e `priceCents: 10000`.
- **Evidência observada:**
  - **Validado na suíte automatizada (`./scripts/gates.sh`, `api/src/__tests__/f02-events.test.ts:43-78`):** o teste `evento nasce draft fora da vitrine e aparece apos publicacao (R02)` cria evento com `capacity: 2, priceCents: 10000`, valida `status === 'draft'`, valida `GET /api/events` retornando `[]`, publica via `POST /api/organizer/events/${created.id}/publish` (`200`, `status: 'published'`), e valida `GET /api/events` retornando 1 item com `availableSeats: 2` (sem asserção explícita de `priceCents: 10000` no teste).
  - **Não executado ao vivo / lacuna de evidência:** a execução ao vivo contra `http://localhost:3001` e a abertura da vitrine `/` deslogado em `http://localhost:3000` não puderam ser concluídas por timeout de permissão (60s) nas execuções fora do sandbox.
- **Conclusão:** `FAIL` por ausência de evidência executada na interface Web (`/`) e de execução ao vivo no ambiente rodando (`$API` / `$WEB`), além da não verificação executada de `priceCents: 10000` em `GET /api/events`.

---

### F02-C2: Rejeição de Data no Passado e Valores Inválidos (R01) — **FAIL**

- **Critério do contrato:** Tentar criar e editar evento com `startsAt` no passado, lotação `0` ou preço `0`; API retorna `422` e a UI exibe mensagem de erro sem criar/alterar o evento.
- **Evidência observada:**
  - **Validado parcialmente na suíte automatizada (`./scripts/gates.sh`, `api/src/__tests__/f02-events.test.ts:80-124`):** valida `422` ao criar (`POST /api/organizer/events`) e editar (`PUT /api/organizer/events/${eventId}`) com `startsAt` no passado (`pastIso(1)`).
  - **Não executado / lacuna de evidência:** `f02-events.test.ts` não exercita `capacity: 0` nem `priceCents: 0` (nem na criação, nem na edição), e os comandos ao vivo para testar API (`422`) e UI (`/organizer` e `/organizer/events/$E1`) sofreram timeout de permissão (60s).
- **Conclusão:** `FAIL` por ausência de evidência executada para `capacity: 0`, `priceCents: 0` e exibição de mensagens de erro na UI sem criar/alterar o evento.

---

### F02-C3: Página Própria de Gestão e Edição (R04, R03) — **FAIL**

- **Critério do contrato:** Acessar `/organizer/events/$E1` como Organizador A, editar nome/preço/lotação (aumentando lotação para 3); URL dedicada exibe o evento e persiste a alteração.
- **Evidência observada:**
  - **Suíte automatizada (`api/src/__tests__/f02-events.test.ts`):** não possui nenhum caso de teste para edição bem-sucedida (`PUT /api/organizer/events/:eventId` com atualização de nome, preço e lotação para 3) nem para consulta `GET /api/organizer/events/:eventId` como Organizador A após edição.
  - **Ambiente ao vivo (`$WEB` / `$API`):** verificação em navegador headless e via `curl` em `/organizer/events/$E1` não pôde ser executada por timeout de permissão (60s).
- **Conclusão:** `FAIL` por ausência total de evidência executada (nem em testes automatizados, nem ao vivo no ambiente rodando).

---

### F02-C4: Isolamento por Organizador e Bloqueio de Perfis (R13, CF-01) — **FAIL**

- **Critério do contrato:** Como Organizador B, listar `/api/organizer/events` e tentar acessar `GET $API/api/organizer/events/$E1` e `/organizer/events/$E1`; repetir como Participante e Visitante (sem cookie); lista de Organizador B não contém E1; `GET /api/organizer/events/$E1` retorna `403` (Organizador B e Participante) ou `401` (Visitante) sem dados de E1; página web não renderiza nome, números ou informações de E1.
- **Evidência observada:**
  - **Validado na API via suíte automatizada (`./scripts/gates.sh`, `api/src/__tests__/f02-events.test.ts:126-177`):** o teste `isola eventos entre organizadores, participante e visitante (R13, CF-01)` comprova na API que:
    - `GET /api/organizer/events` com cookie de Organizador B retorna `200` e `events` com tamanho `0`;
    - `GET /api/organizer/events/${eventId}` retorna `403` para Organizador B (sem conter `'Show Secreto A'` no corpo), `403` para Participante e `401` para Visitante sem cookie.
  - **Não executado ao vivo / lacuna de evidência:** o acesso à página web `/organizer/events/$E1` como Organizador B, Participante e Visitante em `http://localhost:3000` (e a chamada direta contra `http://localhost:3001`) não puderam ser executados por timeout de permissão (60s).
- **Conclusão:** `FAIL` por ausência de evidência executada da proteção na página web `/organizer/events/$E1` para Organizador B, Participante e Visitante no ambiente rodando.

---

## Mapeamento PRD -> Contrato

| Critério PRD | Itens do Contrato | Status | Resumo da Evidência |
|---|---|---|---|
| `F02-AC-1 (R01)` | `F02-C2` | **FAIL** | `f02-events.test.ts` validou `422` apenas para `startsAt` no passado; `capacity: 0`, `priceCents: 0` e UI com mensagem de erro não tiveram execução concluída (timeout de permissão ao vivo). |
| `F02-AC-2 (R02)` | `F02-C1` | **FAIL** | `f02-events.test.ts` validou ciclo `draft` -> `published` e `availableSeats: 2` na API; `priceCents: 10000` e vitrine Web `/` deslogada ao vivo não tiveram execução concluída. |
| `F02-AC-3 (R03, R05)` | `F02-C3` (e `CF-03` em F03) | **FAIL** | Edição bem-sucedida de nome/preço/lotação (para 3) e persistência não são cobertas por `f02-events.test.ts` e falharam ao executar ao vivo por timeout de permissão. |
| `F02-AC-4 (R04, R13)` | `F02-C3`, `F02-C4` | **FAIL** | Isolamento na API (`200 []`, `403`, `401`) validado em `f02-events.test.ts`; página dedicada `/organizer/events/$E1` e bloqueio no frontend Web ao vivo não foram executados por timeout de permissão. |
| `CF-01 (F01 -> F02)` | `F02-C4` | **FAIL** | Parte de API validada em `f02-events.test.ts`; parte de UI/sessão real no navegador em `/organizer/events/$E1` não executada por timeout de permissão. |
