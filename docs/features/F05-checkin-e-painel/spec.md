# Spec — F05: Check-in e Painel do Evento

## Objetivo
Implementar o fluxo de check-in com a ordem estrita de mensagens de R10 e o painel financeiro/operacional consolidado (vitrine + API) de R12 na página de gestão do evento, protegidos por R13.

## Decisões Técnicas
1. **Check-in (`api/src/services/checkin.service.ts`)**:
   - Executa em transação com `SELECT id, organizer_id, status FROM events WHERE id = $1 FOR UPDATE`.
   - Valida `event.organizer_id === organizerId` (se não existe ou não é dono -> `403` sem vazar dados, R13).
   - Busca ingresso por `UPPER(TRIM(code))` dentro do evento (`WHERE event_id = $1 AND UPPER(code) = UPPER($2)`).
   - Aplica exatamente a lista de R10:
     1. Ingresso não encontrado para este evento -> `{ allowed: false, message: 'Ingresso inválido para este evento' }` (HTTP 200 ou 400? Melhor HTTP `200` com `{ allowed: false, message }` ou `422`? Usar HTTP `200` `{ allowed: boolean, message: string }` evita que o frontend trate como erro de rede e facilita exibição direta da mensagem exata; ainda assim, status/ownership inválidos retornam `403`).
     2. `event.status === 'cancelled'` -> `{ allowed: false, message: 'Evento cancelado' }`
     3. `ticket.status !== 'confirmed'` -> `{ allowed: false, message: 'Ingresso não confirmado' }`
     4. `ticket.checked_in === true` -> `{ allowed: false, message: 'Ingresso já utilizado' }`
     5. Caso contrário: `UPDATE tickets SET checked_in = TRUE, checked_in_at = NOW(), updated_at = NOW() WHERE id = $1`, retorna `{ allowed: true, message: 'Entrada liberada' }`.
2. **Painel (`api/src/services/dashboard.service.ts`)**:
   - Valida `event.organizer_id === organizerId` (R13).
   - Agrega diretamente em `tickets WHERE event_id = $1`:
     - `confirmed`: `COUNT(*) FILTER (WHERE status = 'confirmed')` (inclui `checked_in = true`)
     - `pending`: `COUNT(*) FILTER (WHERE status = 'pending')`
     - `checkIns`: `COUNT(*) FILTER (WHERE status = 'confirmed' AND checked_in = true)`
     - `refunded`: `COUNT(*) FILTER (WHERE status = 'refunded')`
     - `revenueCents`: `COALESCE(SUM(price_cents) FILTER (WHERE status = 'confirmed'), 0)`
     - `availableSeats`: `event.status === 'cancelled' ? 0 : Math.max(0, event.capacity - (confirmed + pending))` (R05)
3. **Rotas (`api/src/routes/checkin-dashboard.routes.ts`)**:
   - `GET /api/organizer/events/:eventId/dashboard` (`requireOrganizer`)
   - `POST /api/organizer/events/:eventId/checkin` (`requireOrganizer`, body `{ code }`)
4. **Frontend**:
   - `web/src/components/EventDashboardPanel.tsx`: exibe os 6 indicadores com rótulos exatos `Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita` (formatado `R$ X,XX`) e `Estornados`.
   - `web/src/components/EventCheckinForm.tsx`: campo para digitar o código do ingresso + botão validar + exibição clara da mensagem retornada por R10. Após check-in, recarrega automaticamente os números do painel.
   - Integrar ambos em `web/src/pages/OrganizerEventManagePage.tsx` (mantendo o formulário de check-in disponível mesmo em evento cancelado para que a checagem exiba `Evento cancelado`).
