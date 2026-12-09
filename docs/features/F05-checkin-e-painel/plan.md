# Plan — F05: Check-in e Painel do Evento

## Etapas de Implementação
1. Implementar `api/src/services/checkin.service.ts` e `api/src/services/dashboard.service.ts`.
2. Implementar `api/src/routes/checkin-dashboard.routes.ts` e registrar em `api/src/app.ts`.
3. Implementar `web/src/components/EventDashboardPanel.tsx` e `web/src/components/EventCheckinForm.tsx` e integrá-los em `web/src/pages/OrganizerEventManagePage.tsx`.
4. Escrever `api/src/__tests__/f05-checkin-dashboard.test.ts` cobrindo todas as 5 situações de R10, consolidação multi-canal e preços mistos de R12, e isolamento R13.
5. Validar com `npm run typecheck` e `npm test` (e `./scripts/gates.sh` após integração).
