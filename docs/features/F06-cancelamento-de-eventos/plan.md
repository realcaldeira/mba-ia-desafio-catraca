# Plan — F06: Cancelamento de Eventos

## Etapas de Implementação
1. Implementar `api/src/services/cancel.service.ts` e `api/src/routes/cancel.routes.ts` e registrar em `api/src/app.ts`.
2. Atualizar `web/src/pages/OrganizerEventManagePage.tsx` para suportar o cancelamento irreversível (botão `Cancelar evento`, ocultação de edição/publicação em evento cancelado e exibição clara de `Evento cancelado`).
3. Escrever `api/src/__tests__/f06-cancel.test.ts` testando todo o cenário cross-feature: evento com ingresso `confirmed` + ingresso `pending` (cartão lento `0003`), cancelamento antes da resposta do gateway, verificação em <10s de `refunded`/`cancelled`, verificação pós-resposta do gateway (status inalterados), saída da vitrine/API, `404 event_not_available`, check-in `Evento cancelado`, bloqueio de edição e painel zerado + estornados.
4. Subir com `./scripts/up.sh` e validar `./scripts/gates.sh`.
