# Histórico de commits reescrito em 2026-12-09

O histórico da `main` foi reescrito uma única vez, antes de qualquer PR de feature. Motivos:
- tirar de todos os commits a senha local do Postgres e o segredo de JWT, que estavam escritos no `docker-compose.yml` e no `api/src/config.ts`;
- padronizar o e-mail de autor.

## O que mudou em cada commit

Só estas partes mudaram; código, testes e documentos ficaram iguais:
- **Segredos locais:** a senha do banco e o segredo de JWT passam a vir de um `.env` local. Esse arquivo é gerado por `scripts/ensure-env.sh` e não vai para o git.
- **Scripts:** `up.sh`, `gates.sh` e `down.sh` chamam esse gerador.
- **`config.ts`:** exige `DATABASE_URL` e `JWT_SECRET` em vez de usar valores padrão.
- **`AGENTS.md`:** ganhou uma linha sobre o `.env` local.
- **Datas e mensagens** dos commits foram mantidas.

## Correspondência entre hashes

Os relatórios de avaliação gravados antes da reescrita citam os hashes antigos e não foram alterados. Esta tabela mostra o commit atual que corresponde a cada um:

| Hash antigo | Hash atual | Commit |
|---|---|---|
| `7e22966` | `73df804` | chore: bootstrap project harness, PRD and feature specifications |
| `945177b` | `e7806e1` | feat(F01): implement identity, auth, seed and web shell |
| `229c1c7` | `f6342d0` | docs(F01): record independent evaluation report and mark completed |
| `121b47e` | `2a3aafb` | feat(F02): implement event management, organizer isolation and showcase |
| `bb04a88` | `3149fd2` | chore(harness): make host ports configurable for parallel worktrees |
| `8386401` | `1a895f2` | docs(F02): record independent evaluation report eval-01 (rejected) |
| `2b15e68` | `bc79737` | fix(F02): cover invalid capacity and price, showcase price and successful edit in tests |
| `70096ee` | `5f65f09` | feat(F03): implement purchases, simulated gateway worker, R07 concurrency guard and my tickets |

- `docs/features/F01-identidade-e-acesso/evaluations/eval-01.md` avaliou `945177b`, que corresponde a `e7806e1`.
- `docs/features/F02-gestao-de-eventos-e-vitrine/evaluations/eval-01.md` avaliou `121b47e`, que corresponde a `2a3aafb`.

As avaliações seguintes citam os hashes atuais.
