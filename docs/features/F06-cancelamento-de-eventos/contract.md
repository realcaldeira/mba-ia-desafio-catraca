# Contract — F06: Cancelamento de Eventos

## Pré-requisitos
- Ambiente rodando via `./scripts/up.sh` (`$WEB=http://localhost:3000`, `$API=http://localhost:3001`, `$KEY=catraca-partner-key-dev-2026`).
- Evento E3 publicado (lotação 5, R$ 50,00).

## Itens Verificáveis

### F06-C1: Cancelamento Irreversível e Remoção da Vitrine/API/Edição (R11, CF-10, CF-12)
- **Ação:** Cancelar E3 pela página `/organizer/events/$E3` (ou `POST /api/organizer/events/$E3/cancel`). Consultar vitrine (`GET /api/events`), API de parceiros (`GET /api/partner/events`), tentar comprar via API (`POST /api/partner/events/$E3/purchases`) e tentar editar/republicar E3 (`PUT /api/organizer/events/$E3`, `POST .../publish`).
- **Critério de aprovação:** E3 desaparece da vitrine e de `/api/partner/events`; compra na API retorna `404 {"error":"event_not_available"}`; edição e republicação são bloqueadas na API (`409`) e na UI.

### F06-C2: Transição Rápida (<10s) e Imunidade ao Gateway Tardio (R08, R11, CF-11, CF-12)
- **Ação:** Antes do cancelamento, comprar `T5` com cartão `4000000000000003` (aprovação lenta 30–40s) e `T6` com cartão `4000000000000001` (aprovação rápida 2–5s). Esperar `T6` ficar `confirmed` e, antes de 30s da compra de `T5`, cancelar E3. Consultar `GET /api/partner/tickets/$T5` e `$T6` em até 10s, e consultar `$T5` novamente passados 45s da compra.
- **Critério de aprovação:** Em até 10s do cancelamento, `T6` está `refunded` e `T5` está `cancelled`. Passados 45s da compra de `T5`, `T5` continua `cancelled` (a aprovação tardia do gateway não muda o status).

### F06-C3: Reflexo no Check-in e Painel Pós-Cancelamento (R05, R10, R12, CF-13)
- **Ação:** No check-in de E3 cancelado, submeter o código de `T6` (`C6`) e consultar o painel de E3.
- **Critério de aprovação:** O check-in exibe `Evento cancelado` (ou a mensagem no lugar do campo) e o painel exibe `Confirmados: 0`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 0,00` e `Estornados: 1`.

## Mapeamento PRD -> Contrato

| Critério PRD | Itens do Contrato |
|---|---|
| F06-AC-1 (R11) | F06-C1 |
| F06-AC-2 (R11) | F06-C2 |
| F06-AC-3 (R08, R11) | F06-C2 |
| F06-AC-4 (R05, R10, R12) | F06-C1, F06-C3 |
| CF-10 (`F02 -> F06`) | F06-C1 |
| CF-11 (`F03 -> F06`) | F06-C2 |
| CF-12 (`F04 -> F06`) | F06-C1, F06-C2 |
| CF-13 (`F05 -> F06`) | F06-C3 |
