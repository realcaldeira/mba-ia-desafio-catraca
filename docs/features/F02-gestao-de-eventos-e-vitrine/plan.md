# Plan — F02: Gestão de Eventos e Vitrine

## Etapas de Implementação
1. Criar migration `api/src/db/migrations/002_events.sql`.
2. Implementar `api/src/services/event.service.ts` com criação, listagem do organizador, detalhe com check de ownership, edição (R01, R03), publicação (R02) e listagem pública da vitrine.
3. Implementar `api/src/routes/events.routes.ts` (públicas `/api/events*` e organizador `/api/organizer/events*`) e registrar no `api/src/app.ts`.
4. Implementar páginas Web: `ShowcasePage.tsx` (`/`), `EventDetailPage.tsx` (`/events/:eventId`), `OrganizerEventsPage.tsx` (`/organizer`), `OrganizerEventManagePage.tsx` (`/organizer/events/:eventId`).
5. Escrever testes automatizados em `api/src/__tests__/f02-events.test.ts` cobrindo R01, R02, R04, R13 e `CF-01`.
6. Subir com `./scripts/up.sh` e validar `./scripts/gates.sh`.
