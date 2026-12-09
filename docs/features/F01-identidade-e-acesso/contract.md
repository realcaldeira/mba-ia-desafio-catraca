# Contract — F01: Identidade e Acesso

## Pré-requisitos
- Ambiente rodando via `./scripts/up.sh` (`$WEB=http://localhost:3000`, `$API=http://localhost:3001`).
- Ou suíte automatizada via `./scripts/gates.sh`.

## Itens Verificáveis

### F01-C1: Subida, Healthcheck e Seed Idempotente
- **Ação:** Executar `docker-compose exec -T api node dist/db/migrate-and-seed.js` duas vezes seguidas e consultar `GET $API/health`.
- **Critério de aprovação:** Ambas as execuções retornam exit code 0 sem erros e `GET $API/health` retorna `200 {"status":"ok"}`.

### F01-C2: Login com os 3 usuários da seed
- **Ação:** Enviar `POST $API/api/auth/login` para `org-a@catraca.local` (`SenhaOrgA123!`), `org-b@catraca.local` (`SenhaOrgB123!`) e `participante@catraca.local` (`SenhaPart123!`).
- **Critério de aprovação:** Todos retornam `200`, cookie `catraca_token` HTTP-only e respectivos `role` (`organizer`, `organizer`, `participant`).

### F01-C3: Cadastro de participante e restrição de perfil
- **Ação:** Cadastrar novo participante via `POST $API/api/auth/register` com `{ name, email, password }`; em seguida verificar `GET $API/api/auth/me` com o cookie retornado e confirmar que uma rota protegida por `requireOrganizer` retorna `403` para participante e `401` sem cookie.
- **Critério de aprovação:** Cadastro retorna `201` com `role: "participant"`; sem autenticação retorna `401`; participante em rota de organizador retorna `403`.

### F01-C4: Chave de Parceiro (`X-Api-Key`)
- **Ação:** Exercitar middleware `requirePartnerApiKey` (via rota protegida ou teste de unidade/integração em `f01-auth.test.ts`) sem cabeçalho e com cabeçalho inválido.
- **Critério de aprovação:** Ambas as chamadas retornam `401` com corpo exato `{"error":"unauthorized"}`.

### F01-C5: Shell Web e Fluxo de Login/Registro
- **Ação:** Acessar `http://localhost:3000`, verificar rotas `/login`, `/register` e tentativa de acessar `/organizer` deslogado ou como participante.
- **Critério de aprovação:** Telas renderizam e rota `/organizer` bloqueia acesso para não-organizadores.

## Mapeamento PRD -> Contrato

| Critério PRD | Itens do Contrato |
|---|---|
| F01-AC-1 | F01-C1, F01-C2 |
| F01-AC-2 | F01-C2, F01-C3, F01-C5 |
| F01-AC-3 (R13) | F01-C3, F01-C5 |
| F01-AC-4 | F01-C4 |
