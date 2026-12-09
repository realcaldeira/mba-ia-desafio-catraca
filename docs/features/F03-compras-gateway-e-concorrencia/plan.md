# Plan — F03: Compras, Gateway Simulado e Concorrência

## Etapas de Implementação
1. Criar migration `api/src/db/migrations/003_tickets_and_jobs.sql`.
2. Atualizar `EventService` para computar `occupiedSeats` (`pending + confirmed`) a partir de `tickets`, garantindo R03 na edição e R05 na vitrine.
3. Implementar `api/src/services/gateway.ts` (regras de final de cartão 0001–0004 e demais finais) e `api/src/services/purchase.service.ts` (transação com `SELECT ... FOR UPDATE`).
4. Implementar `api/src/services/gateway.worker.ts` e iniciar/parar o worker no ciclo de vida do servidor (`api/src/server.ts`).
5. Implementar rotas `POST /api/events/:eventId/purchases` e `GET /api/my-tickets` em `api/src/routes/purchases.routes.ts`.
6. Atualizar frontend (`EventDetailPage.tsx` com compra e mensagem `Ingressos esgotados`, `MyTicketsPage.tsx` com rótulos pt-BR).
7. Escrever testes automatizados em `api/src/__tests__/f03-purchases.test.ts` (inclusive concorrência 30x no motor de compra, recusa liberando vaga, snapshot de preço, redução de lotação rejeitada, `Meus ingressos`).
8. Subir com `./scripts/up.sh` e validar `./scripts/gates.sh`.
