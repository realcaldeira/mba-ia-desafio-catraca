# Spec — F02: Gestão de Eventos e Vitrine

## Objetivo
Implementar o ciclo de criação, edição, publicação, vitrine pública e página individual de gestão do evento com isolamento estrito por organizador (R01, R02, R03, R04, R05, R13).

## Decisões Técnicas
1. **Tabela `events`** (`api/src/db/migrations/002_events.sql`):
   - `id TEXT PRIMARY KEY` (`evt_...`)
   - `organizer_id TEXT NOT NULL REFERENCES users(id)`
   - `name TEXT NOT NULL`
   - `starts_at TIMESTAMPTZ NOT NULL`
   - `location TEXT NOT NULL`
   - `capacity INTEGER NOT NULL CHECK (capacity >= 1)`
   - `price_cents INTEGER NOT NULL CHECK (price_cents > 0)`
   - `status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled'))`
   - `created_at`, `updated_at`
2. **Cálculo de vagas ocupadas (R05)**:
   - Função compartilhada que contabiliza ingressos `pending` e `confirmed` na tabela `tickets` (quando existente; antes da F03, consulta segura ou tabela criada junto/verificada). Para manter fronteira limpa entre F02 e F03, a tabela `tickets` ou um helper `getOccupiedSeatsCount(client, eventId)` retorna `0` caso ainda não haja ingressos, e passa a contar `pending + confirmed` com F03. Melhor ainda: criar `002_events.sql` agora e na F03 atualizar o helper para consultar `tickets` (ou criar `tickets` na F03 mantendo `EventService` chamando `countOccupiedSeats`).
3. **Validações (R01, R02, R03)**:
   - Criação (`POST /api/organizer/events`): nasce sempre `draft`; valida `name`, `location` não vazios, `startsAt > NOW()`, `capacity` inteiro `>= 1`, `priceCents` inteiro `> 0`.
   - Edição (`PUT /api/organizer/events/:eventId`): trava linha com `SELECT ... FOR UPDATE`; verifica `organizer_id === req.user.id` (se diferente, `403` sem vazar dados); rejeita se `status === 'cancelled'` (`409`); valida `startsAt > NOW()`, `capacity >= 1`, `priceCents > 0`; valida `capacity >= occupiedSeats` (R03 — se menor, `422`).
   - Publicação (`POST /api/organizer/events/:eventId/publish`): verifica ownership, rejeita se `cancelled`, muda `draft -> published`.
4. **Isolamento de acesso (R13)**:
   - `GET /api/organizer/events` filtra `WHERE organizer_id = $1`.
   - `GET /api/organizer/events/:eventId` verifica `organizer_id === req.user.id`; se não pertencer ao organizador logado, retorna `403 {"error":"forbidden"}` (sem qualquer campo do evento!).
5. **Vitrine Pública (R02)**:
   - `GET /api/events` e `GET /api/events/:eventId` retornam exclusivamente eventos com `status = 'published'`.
6. **Frontend**:
   - `/` (Vitrine pública): lista eventos publicados com nome, data/hora, local, preço formatado em R$ e vagas disponíveis.
   - `/events/:eventId`: página do evento na vitrine.
   - `/organizer`: lista apenas os eventos do organizador logado e formulário de criação (preço em reais convertido para `priceCents`, ex.: `100.00` -> `10000`).
   - `/organizer/events/:eventId`: página de gestão própria do evento (R04), com dados básicos, edição e botão Publicar quando `draft`. Quando acessada por outro organizador, participante ou visitante, exibe erro de acesso negado sem renderizar nenhum dado do evento.
