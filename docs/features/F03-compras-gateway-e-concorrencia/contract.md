# Contract — F03: Compras, Gateway Simulado e Concorrência

## Pré-requisitos
- Ambiente rodando via `./scripts/up.sh` (`$WEB=http://localhost:3000`, `$API=http://localhost:3001`).
- Pelo menos um evento publicado disponível para testes.

## Itens Verificáveis

### F03-C1: Compra na Vitrine, Status Pendente -> Confirmado e "Meus ingressos" (R06, R08, R09, CF-02)
- **Ação:** Cadastrar novo participante pela UI `/register`, comprar ingresso na vitrine com cartão `4000000000000001`, acessar `/my-tickets` imediatamente e novamente após 5 segundos.
- **Critério de aprovação:** A compra retorna imediatamente; inicialmente em `Meus ingressos` aparece `pendente` com nome do evento e código de 8 chars; em até 5s (após recarregar) aparece `confirmado`.

### F03-C2: Ocupação de Vaga Pendente e Liberação na Recusa (R05, R06, R08)
- **Ação:** Em evento com lotação 1, realizar compra com cartão `4000000000000004` (ou `4000000000000002`). Enquanto `pending`, verificar vitrine e tentar nova compra. Aguardar o processamento da recusa (`>40s` para `0004`, `>5s` para `0002`) e verificar vitrine novamente.
- **Critério de aprovação:** Enquanto `pending`, `availableSeats` é `0`, a vitrine exibe `Ingressos esgotados` e nova compra é recusada (`409 sold_out`). Após recusa, status vira `recusado` (`declined`) e `availableSeats` volta para `1`.

### F03-C3: Snapshot de Preço e Bloqueio de Redução de Lotação (R03, CF-03)
- **Ação:** Comprar 2 ingressos de um evento de lotação 2 a R$ 100,00. Tentar editar lotação para 1 (como Organizador). Em seguida aumentar lotação para 3, alterar preço para R$ 150,00 e comprar o 3º ingresso.
- **Critério de aprovação:** Reduzir lotação para 1 é rejeitado (`422`); aumentar para 3 e mudar preço é aceito; os 2 primeiros ingressos mantêm `priceCents: 10000` e o 3º grava `priceCents: 15000`.

### F03-C4: Controle de Concorrência no Motor de Compra (R07)
- **Ação:** Executar teste de carga concorrente no motor de compras (`f03-purchases.test.ts` em `gates.sh`) com 30 chamadas simultâneas para evento de lotação 5.
- **Critério de aprovação:** Exatamente 5 ingressos criados (`202`) e 25 rejeitados (`409 sold_out`), nunca ultrapassando 5 vagas ocupadas no banco.

## Mapeamento PRD -> Contrato

| Critério PRD | Itens do Contrato |
|---|---|
| F03-AC-1 (R06, R09) | F03-C1 |
| F03-AC-2 (R08) | F03-C1, F03-C2 |
| F03-AC-3 (R05, R07) | F03-C2, F03-C4 |
| F03-AC-4 (R03) | F03-C3 |
| F02-AC-3 (R03, R05) | F03-C3 |
| CF-02 (`F01 -> F03`) | F03-C1 |
| CF-03 (`F02 -> F03`) | F03-C3 |
