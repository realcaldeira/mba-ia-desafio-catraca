# Contract — F05: Check-in e Painel do Evento

## Pré-requisitos
- Ambiente rodando via `./scripts/up.sh` (`$WEB=http://localhost:3000`, `$API=http://localhost:3001`).
- Eventos com compras pela vitrine e pela API (confirmadas, recusadas e/ou pendentes).

## Itens Verificáveis

### F05-C1: Ordem das Mensagens de Check-in (R10, CF-09)
- **Ação:** Na página `/organizer/events/$E1` (e/ou `POST /api/organizer/events/$E1/checkin`) como Organizador A, testar na sequência:
  1. Código `C1` confirmado -> `Entrada liberada`
  2. Código `C1` novamente -> `Ingresso já utilizado`
  3. Código `C2` recusado ou pendente -> `Ingresso não confirmado`
  4. Código `ZZZZZZZZ` inexistente -> `Ingresso inválido para este evento`
  5. Código `C3` pertencente a evento do Organizador B -> `Ingresso inválido para este evento`
- **Critério de aprovação:** Cada tentativa retorna exatamente a string correspondente da lista de R10 e `Check-ins` no painel incrementa para `1` apenas na primeira tentativa de `C1`.

### F05-C2: Painel Consolidado e Preço Vigente por Compra (R03, R12, CF-08, CF-09)
- **Ação:** Em evento com 1 ingresso confirmado a R$ 100,00 (vitrine), 1 confirmado a R$ 100,00 (API), 1 recusado (API) e, após alteração de preço para R$ 150,00 e lotação para 3, 1 confirmado a R$ 150,00 (API) com 1 check-in realizado: consultar painel na UI e via API.
- **Critério de aprovação:** Painel exibe exatamente `Confirmados: 3`, `Pendentes: 0`, `Check-ins: 1`, `Vagas disponíveis: 0`, `Receita: R$ 350,00`, `Estornados: 0`.

### F05-C3: Isolamento de Painel e Check-in (R13, CF-07)
- **Ação:** Como Organizador B ou Participante, tentar consultar `GET /api/organizer/events/$E1/dashboard` e `POST /api/organizer/events/$E1/checkin`.
- **Critério de aprovação:** API retorna `403` sem vazar dados do evento e sem alterar `checked_in`.

## Mapeamento PRD -> Contrato

| Critério PRD | Itens do Contrato |
|---|---|
| F05-AC-1 (R10) | F05-C1 |
| F05-AC-2 (R12) | F05-C2 |
| F05-AC-3 (R13) | F05-C3 |
| CF-07 (`F01 -> F05`) | F05-C3 |
| CF-08 (`F02 -> F05`) | F05-C1, F05-C2 |
| CF-09 (`F03 -> F05`) | F05-C1, F05-C2 |
