# Spec — F06: Cancelamento de Eventos

## Objetivo
Implementar o cancelamento irreversível de eventos publicados (R11), integrando vitrine, edição, compras, gateway assíncrono, API de parceiros, check-in e painel.

## Decisões Técnicas
1. **Serviço transacional (`api/src/services/cancel.service.ts`)**:
   - Abre transação e adquire `SELECT id, organizer_id, status FROM events WHERE id = $1 FOR UPDATE`.
   - Valida ownership (R13 -> `403` se não for dono).
   - Se `status !== 'published'` (`draft` ou já `cancelled`) -> `409 {"error":"event_cannot_be_cancelled"}`.
   - Executa em sequência atômica na mesma transação:
     1. `UPDATE events SET status = 'cancelled', updated_at = NOW() WHERE id = $1`
     2. `UPDATE tickets SET status = 'refunded', updated_at = NOW() WHERE event_id = $1 AND status = 'confirmed'`
     3. `UPDATE tickets SET status = 'cancelled', updated_at = NOW() WHERE event_id = $1 AND status = 'pending'`
   - `COMMIT` (latência de poucos milissegundos, muito abaixo do limite de 10s).
2. **Garantia contra resposta tardia do gateway (R11)**:
   - O `GatewayWorker` (F03) adquire `FOR UPDATE` no evento e executa `UPDATE tickets SET status = $decision WHERE id = $ticketId AND status = 'pending' AND EXISTS (SELECT 1 FROM events e WHERE e.id = tickets.event_id AND e.status = 'published')`.
   - Mesmo que um job `0003` (aprovado após 30–40s) rode depois do cancelamento, o evento está `cancelled` e o ticket está `cancelled`, logo o status nunca muda.
3. **Bloqueios em cascata**:
   - Vitrine (`GET /api/events`) e API de parceiros (`GET /api/partner/events`) só listam `published` -> evento cancelado some imediatamente.
   - Compras (`POST /api/events/:eventId/purchases` e `POST /api/partner/events/:eventId/purchases`) exigem `status === 'published'` -> retornam `404 {"error":"event_not_available"}`.
   - Edição (`PUT /api/organizer/events/:eventId`) e publicação (`POST .../publish`) rejeitam `status === 'cancelled'` (`409`).
   - Check-in (`CheckinService`): como a regra 2 de R10 vem antes do status do ingresso confirmado/não confirmado, qualquer ingresso válido deste evento retorna `Evento cancelado` (e na UI exibe também o aviso de evento cancelado).
   - Painel (`DashboardService`): `availableSeats` retorna `0` (R05), `confirmed` = 0, `pending` = 0, `revenueCents` = 0 (`R$ 0,00`) e `refunded` conta os estornados.
4. **Rota e Frontend**:
   - `POST /api/organizer/events/:eventId/cancel` (`requireOrganizer`).
   - `OrganizerEventManagePage.tsx`: exibe botão `Cancelar evento` com confirmação quando `status === 'published'`; quando `status === 'cancelled'`, oculta/desabilita completamente o formulário de edição e botão de publicar, e mantém o check-in mostrando `Evento cancelado`.
