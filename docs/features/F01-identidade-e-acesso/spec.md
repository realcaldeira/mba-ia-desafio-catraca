# Spec — F01: Identidade e Acesso

## Objetivo
Estabelecer a fundação de infraestrutura, persistência de usuários, seed idempotente, autenticação baseada em sessão/JWT em cookie HTTP-only e middleware de chave de API para parceiros.

## Decisões Técnicas
1. **Estrutura de diretórios**:
   - `api/` (Fastify 5 + TypeScript + `pg` + `bcryptjs` + `zod` + `vitest`)
   - `web/` (React 19 + Vite + React Router DOM + TypeScript + Nginx proxy `/api`)
2. **Tabela `users`** (`api/src/db/migrations/001_users.sql`):
   - `id TEXT PRIMARY KEY` (`usr_...`)
   - `name TEXT NOT NULL`
   - `email TEXT NOT NULL UNIQUE`
   - `password_hash TEXT NOT NULL`
   - `role TEXT NOT NULL CHECK (role IN ('organizer', 'participant'))`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
3. **Seed idempotente** (`api/src/db/seed.ts`):
   - Utiliza `INSERT INTO users (...) VALUES (...) ON CONFLICT (email) DO NOTHING`.
   - Cria:
     - Organizador A: `org-a@catraca.local` / `SenhaOrgA123!` (`role = 'organizer'`)
     - Organizador B: `org-b@catraca.local` / `SenhaOrgB123!` (`role = 'organizer'`)
     - Participante: `participante@catraca.local` / `SenhaPart123!` (`role = 'participant'`)
4. **Autenticação Web/API**:
   - `POST /api/auth/register`: cria usuário com `role = 'participant'` apenas (organizador nunca se auto-cadastra), seta cookie `catraca_token` (HTTP-only, `SameSite=Lax`, assinado com `JWT_SECRET`), retorna `201 { user: { id, name, email, role } }`. E-mail duplicado retorna `409`.
   - `POST /api/auth/login`: valida email/senha, seta cookie `catraca_token`, retorna `200 { user }`. Credencial inválida retorna `401`.
   - `POST /api/auth/logout`: limpa cookie `catraca_token`, retorna `204`.
   - `GET /api/auth/me`: retorna `200 { user }` ou `401`.
5. **Autorização e Middleware**:
   - `requireAuth`: exige cookie JWT válido (401 se ausente/inválido).
   - `requireOrganizer`: exige `role === 'organizer'` (401 sem sessão, 403 se `participant`).
   - `requirePartnerApiKey`: verifica cabeçalho `X-Api-Key === config.partnerApiKey`; ausente ou diferente retorna `401 {"error":"unauthorized"}`.
6. **Healthcheck**:
   - `GET /health`: executa `SELECT 1` no PostgreSQL e retorna `200 {"status":"ok"}`.
7. **Frontend Shell**:
   - Navegação superior com links para Vitrine (`/`), `Meus ingressos` (`/my-tickets` para participante), `Área do organizador` (`/organizer` para organizador), Login (`/login`), Cadastro (`/register`) e Sair.
   - Guarda de rota `/organizer/*`: visitante ou participante vê mensagem de acesso restrito e nenhum conteúdo de organizador.
