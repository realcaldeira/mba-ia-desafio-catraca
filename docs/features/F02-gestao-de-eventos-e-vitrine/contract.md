# Contract — F02: Gestão de Eventos e Vitrine

## Pré-requisitos
- Ambiente rodando via `./scripts/up.sh` (`$WEB=http://localhost:3000`, `$API=http://localhost:3001`).
- Seed carregada (Organizador A, Organizador B, Participante).

## Itens Verificáveis

### F02-C1: Nascimento em Rascunho e Visibilidade na Vitrine (R02)
- **Ação:** Como Organizador A, criar evento E1 com data futura, lotação 2, preço R$ 100,00 sem publicar. Consultar `GET $API/api/events` e abrir `/` deslogado. Em seguida publicar E1 (`POST $API/api/organizer/events/$E1/publish`) e consultar novamente.
- **Critério de aprovação:** Antes da publicação, E1 não aparece em `GET /api/events` nem na vitrine; após publicar, aparece com `availableSeats: 2` e `priceCents: 10000`.

### F02-C2: Rejeição de Data no Passado e Valores Inválidos (R01)
- **Ação:** Tentar criar e editar evento com `startsAt` no passado (ex.: ontem), lotação `0` ou preço `0`.
- **Critério de aprovação:** API retorna `422` e a UI exibe mensagem de erro sem criar/alterar o evento.

### F02-C3: Página Própria de Gestão e Edição (R04, R03)
- **Ação:** Acessar `/organizer/events/$E1` como Organizador A, editar nome/preço/lotação (aumentando lotação para 3).
- **Critério de aprovação:** URL dedicada exibe o evento e persiste a alteração. (A validação de redução abaixo de ingressos comprados é exercitada em conjunto com F03 no item CF-03).

### F02-C4: Isolamento por Organizador e Bloqueio de Perfis (R13, CF-01)
- **Ação:** Como Organizador B, listar `/api/organizer/events` e tentar acessar `GET $API/api/organizer/events/$E1` e a página `/organizer/events/$E1`. Repetir como Participante e como Visitante (sem cookie).
- **Critério de aprovação:** A lista de Organizador B não contém E1; `GET /api/organizer/events/$E1` retorna `403` (Organizador B e Participante) ou `401` (Visitante) sem qualquer dado de E1 no payload; a página web não renderiza nome, números ou informações de E1.

## Mapeamento PRD -> Contrato

| Critério PRD | Itens do Contrato |
|---|---|
| F02-AC-1 (R01) | F02-C2 |
| F02-AC-2 (R02) | F02-C1 |
| F02-AC-3 (R03, R05) | F02-C3 (e CF-03 em F03) |
| F02-AC-4 (R04, R13) | F02-C3, F02-C4 |
| CF-01 (`F01 -> F02`) | F02-C4 |
