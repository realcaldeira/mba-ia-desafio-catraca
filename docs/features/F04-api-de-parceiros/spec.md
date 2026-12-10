# Spec — F04: API de Parceiros

## Objetivo
Expor o contrato HTTP fixo para sistemas parceiros autenticados por `X-Api-Key`, consumindo eventos publicados (F02) e o motor transacional de compras/tickets (F03).

## Decisões Técnicas
1. **Escopo encapsulado (`api/src/routes/partner.routes.ts`)**:
   - Plugin Fastify registrado no `api/src/app.ts`.
   - Hook `onRequest: requirePartnerApiKey` em todas as 3 rotas, respondendo `401 {"error":"unauthorized"}` quando `X-Api-Key` está ausente ou incorreto. Como roda antes do parse do corpo, requisição sem chave ou com chave errada recebe `401` mesmo com JSON malformado.
   - `setErrorHandler` próprio no escopo do plugin para garantir que JSON malformado ou erros de validação retornem exatamente `422 {"error":"invalid_request"}`.
2. **Rotas**:
   - `GET /api/partner/events`:
     - Retorna `200` com array de `{ id, name, startsAt, priceCents, availableSeats }`.
     - Filtra somente `status = 'published'` (nunca `draft` nem `cancelled`), ordenado por `starts_at ASC`.
   - `POST /api/partner/events/:eventId/purchases`:
     - Ordem estrita de verificação após `X-Api-Key`:
       1. Corpo inválido (campo faltando, `buyerEmail` mal formado, `cardNumber` sem exatamente 16 dígitos numéricos) -> `422 {"error":"invalid_request"}`.
       2. Evento inexistente, em `draft` ou `cancelled` -> `404 {"error":"event_not_available"}`.
       3. Sem vaga disponível (`occupied >= capacity`) -> `409 {"error":"sold_out"}`.
       4. Sucesso -> delega a `PurchaseService.purchaseTicket` e responde `202 { ticketId, code, status: "pending" }`.
   - `GET /api/partner/tickets/:ticketId`:
     - Busca ingresso em `tickets` independente do canal (`user_id` nulo ou preenchido).
     - Se não existir -> `404 {"error":"ticket_not_found"}`.
     - Se existir -> `200 { ticketId, code, eventId, status, checkedIn }`.
3. **Provas de Concorrência (R07)**:
   - Teste automatizado executando 2 rodadas independentes com 30 compras simultâneas via HTTP contra evento de lotação 5, comprovando exatamente 5 respostas `202` e 25 `409`.
