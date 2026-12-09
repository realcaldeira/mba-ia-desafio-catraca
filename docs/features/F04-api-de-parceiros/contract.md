# Contract — F04: API de Parceiros

## Pré-requisitos
- Ambiente rodando via `./scripts/up.sh` (`$API=http://localhost:3001`, `$KEY=catraca-partner-key-dev-2026`).
- Evento publicado criado para testes e evento em rascunho para comparação.

## Itens Verificáveis

### F04-C1: Autenticação `X-Api-Key` nas 3 Rotas (CF-04)
- **Ação:** Chamar `GET /api/partner/events`, `POST /api/partner/events/$E1/purchases` e `GET /api/partner/tickets/tkt_inexistente` sem `X-Api-Key` e com `X-Api-Key: invalida`.
- **Critério de aprovação:** Todas as 6 requisições respondem `401` com `{"error":"unauthorized"}`.

### F04-C2: Listagem Somente de Publicados e Visibilidade Pós-Publicação (R02, R05, CF-05)
- **Ação:** Criar evento em rascunho, chamar `GET /api/partner/events`; depois publicar e chamar novamente.
- **Critério de aprovação:** Rascunho não aparece na lista e responde `404 {"error":"event_not_available"}` na compra; após publicar, aparece com `{ id, name, startsAt, priceCents, availableSeats }`.

### F04-C3: Ordem de Validação na Compra e Consulta Multi-Canal (R06, R08, CF-06)
- **Ação:**
  1. Enviar `POST /api/partner/events/$E1/purchases` com `{"cardNumber":"123"}` (e também sem `buyerEmail`).
  2. Enviar para evento inexistente/rascunho.
  3. Esgotar vagas do evento e enviar nova compra.
  4. Consultar `GET /api/partner/tickets/:ticketId` tanto para ingresso comprado pela API quanto para ingresso comprado pela vitrine.
- **Critério de aprovação:**
  1. `422 {"error":"invalid_request"}`
  2. `404 {"error":"event_not_available"}`
  3. `409 {"error":"sold_out"}` (e vitrine mostra `Ingressos esgotados` enquanto pendente; após recusa de `0004`, `availableSeats` volta em `GET /api/partner/events`)
  4. `200` com `{ ticketId, code, eventId, status, checkedIn }` para ambos os canais; ticket inexistente retorna `404 {"error":"ticket_not_found"}`.

### F04-C4: Concorrência de 30 Compras Simultâneas em 2 Rodadas (R07)
- **Ação:** Para dois eventos novos com lotação 5 (E4 e E5), disparar `seq 30 | xargs -P 30 ... curl ... POST /api/partner/events/$ID/purchases`.
- **Critério de aprovação:** Cada rodada produz exatamente 5 respostas `202` e 25 respostas `409`.

## Mapeamento PRD -> Contrato

| Critério PRD | Itens do Contrato |
|---|---|
| F04-AC-1 (R02, R05) | F04-C2 |
| F04-AC-2 (R06, R07) | F04-C2, F04-C3 |
| F04-AC-3 (R07) | F04-C4 |
| F04-AC-4 (R09) | F04-C3 |
| CF-04 (`F01 -> F04`) | F04-C1 |
| CF-05 (`F02 -> F04`) | F04-C2 |
| CF-06 (`F03 -> F04`) | F04-C3 |
