# Plan — F01: Identidade e Acesso

## Etapas de Implementação
1. Criar `api/Dockerfile`, `api/package.json`, `api/tsconfig.json`, `api/vitest.config.ts` e configuração de ambiente (`api/src/config.ts`).
2. Criar executor de migrations (`api/src/db/migrate.ts`), pool `pg` (`api/src/db/pool.ts`), migration `001_users.sql`, `api/src/db/seed.ts` e entrypoint `api/src/db/migrate-and-seed.ts`.
3. Implementar hashing de senha, assinatura/verificação de JWT, middlewares `requireAuth`, `requireOrganizer`, `requirePartnerApiKey` e rotas `/api/auth/*` + `/health`.
4. Criar `web/Dockerfile`, `web/nginx.conf` (proxy `/api` -> `http://api:3001` e fallback SPA), `web/package.json`, `web/tsconfig.json`, `web/vite.config.ts` e `web/src/` (AuthContext, LoginPage, RegisterPage, Layout, ProtectedRoute).
5. Escrever testes automatizados em `api/src/__tests__/f01-auth.test.ts` cobrindo seed idempotente, register/login/logout, bloqueio 401/403 para organizador e `X-Api-Key`.
6. Rodar `./scripts/up.sh` e `./scripts/gates.sh` e validar tudo verde.
