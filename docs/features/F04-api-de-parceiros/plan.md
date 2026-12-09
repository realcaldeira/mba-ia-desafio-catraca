# Plan — F04: API de Parceiros

## Etapas de Implementação
1. Criar `api/src/routes/partner.routes.ts` com validação Zod/Fastify na ordem 401 -> 422 -> 404 -> 409 -> 202.
2. Registrar `partnerRoutes` em `api/src/app.ts`.
3. Escrever `api/src/__tests__/f04-partner.test.ts` cobrindo:
   - `401 unauthorized` sem chave e com chave errada nas 3 rotas;
   - listagem apenas de `published` (`draft` fora);
   - ordem de erros 422, 404, 409;
   - consulta de ingresso comprado pela vitrine e pela API (`GET /api/partner/tickets/:ticketId`);
   - 2 rodadas independentes de 30 compras simultâneas (lotação 5 -> 5x `202` e 25x `409`).
4. Validar com `npm run typecheck` e `npm test` (e `./scripts/gates.sh` após integração).
