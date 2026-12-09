# Spec — F03: Compras, Gateway Simulado e Concorrência

## Objetivo
Implementar a emissão transacional de ingressos com reserva imediata de vaga (`pending`), garantia absoluta contra overbooking sob concorrência (R07), gateway de pagamento simulado assíncrono (R08), compra na vitrine e tela `Meus ingressos` (R06, R09).

## Decisões Técnicas
1. **Tabelas `tickets` e `payment_jobs`** (`api/src/db/migrations/003_tickets_and_jobs.sql`):
   - `tickets`: `id` (`tkt_...`), `event_id`, `user_id` (nullable para compras da API de parceiros), `buyer_email`, `code` (`UNIQUE`, 8 chars maiúsculos alfanuméricos sem ambiguidade), `status` (`pending|confirmed|declined|cancelled|refunded`), `price_cents`, `checked_in` (`BOOLEAN DEFAULT FALSE`), `checked_in_at`, `created_at`, `updated_at`.
   - `payment_jobs`: `id` (`job_...`), `ticket_id` (`UNIQUE`), `decision` (`confirmed|declined`), `process_at` (`TIMESTAMPTZ`), `processed_at` (`TIMESTAMPTZ`).
2. **Motor Transacional (`api/src/services/purchase.service.ts`)**:
   - Valida `buyerEmail` e `cardNumber` (`/^\d{16}$/`) antes da transação.
   - Dentro de transação PostgreSQL (`BEGIN`):
     1. `SELECT id, status, capacity, price_cents FROM events WHERE id = $1 FOR UPDATE` — serializa todas as compras/edições/cancelamentos do mesmo evento.
     2. Se ausente ou `status !== 'published'` -> `404 event_not_available`.
     3. `SELECT COUNT(*)::int AS occupied FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`.
     4. Se `occupied >= event.capacity` -> `409 sold_out`.
     5. Insere em `tickets` com `status = 'pending'`, `price_cents = event.price_cents` (R03) e `code` único.
     6. Determina decisão e delay do gateway simulado (R08):
        - Final `0001`: `confirmed`, `[GATEWAY_FAST_MIN_MS, GATEWAY_FAST_MAX_MS]` (padrão 2000–3500ms)
        - Final `0002`: `declined`, `[GATEWAY_FAST_MIN_MS, GATEWAY_FAST_MAX_MS]`
        - Final `0003`: `confirmed`, `[GATEWAY_SLOW_MIN_MS, GATEWAY_SLOW_MAX_MS]` (padrão 31000–36000ms)
        - Final `0004`: `declined`, `[GATEWAY_SLOW_MIN_MS, GATEWAY_SLOW_MAX_MS]`
        - Qualquer outro final de 16 dígitos: `declined`, `[GATEWAY_FAST_MIN_MS, GATEWAY_FAST_MAX_MS]`
     7. Insere em `payment_jobs` com `process_at = NOW() + make_interval(secs => delayMs / 1000.0)` na mesma transação.
     8. `COMMIT` e retorna `{ ticketId, code, status: 'pending' }`.
3. **Worker do Gateway (`api/src/services/gateway.worker.ts`)**:
   - Roda em intervalo `GATEWAY_POLL_MS` (padrão 400ms).
   - Seleciona lote pendente com `FOR UPDATE SKIP LOCKED` onde `processed_at IS NULL AND process_at <= NOW()`.
   - Para cada job, trava o evento (`FOR UPDATE`), atualiza o ticket somente se `tickets.status = 'pending' AND events.status = 'published'`, e grava `processed_at = NOW()`.
4. **Integração com F02 (`EventService`)**:
   - Atualizar cálculo de `occupiedSeats` em `EventService` para contar `pending + confirmed` de `tickets`, garantindo bloqueio real de redução de lotação abaixo das vagas ocupadas (R03) e cálculo preciso de `availableSeats` (R05).
5. **Rotas Web/Participante**:
   - `POST /api/events/:eventId/purchases` (`requireAuth`, corpo `{ cardNumber }`): usa `email` e `userId` do usuário autenticado; retorna `202` ou `409 {"error":"sold_out"}` ou `422` ou `404`.
   - `GET /api/my-tickets` (`requireAuth`): lista ingressos do participante logado com dados do evento, `status` e `code`.
6. **Frontend**:
   - `EventDetailPage.tsx`: se `availableSeats <= 0`, exibe `Ingressos esgotados`; se participante logado, formulário de cartão (16 dígitos) para compra; se a resposta da tentativa for `sold_out`, exibe `Ingressos esgotados`.
   - `MyTicketsPage.tsx` (`/my-tickets`): título `Meus ingressos`, exibe nome do evento, status traduzido (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`) e código do ingresso.
