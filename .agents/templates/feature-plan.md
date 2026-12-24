# Feature Plan Template

Copy into the task/PR description and fill in for work in this repository. Keep repository facts accurate; link project docs per [`../AGENTS.md`](../AGENTS.md).

## Request

- **User goal:**
- **Explicit constraints / non-goals:**
- **Definition of done:**

## Precedence Check

- Conflicts between user requirements, verified repo architecture, `.agents/AGENTS.md`, and instructions?
- [ ] None identified / [ ] Escalate: ...

## Current Behavior Observed in Source

| Area | Files inspected | Current behavior / gap |
| --- | --- | --- |
| Route/API | `app/api/db/...` | |
| Manager/adapter | `lib/database/...` | |
| Store/persistence | `stores/...` | |
| UI/components | `components/...` | |
| Tests | `tests/...` | |

## Proposed Change by Layer

| Layer | Files | Change | Rules/Skills to follow |
| --- | --- | --- | --- |
| Types/DTOs | `types/database.ts`, `lib/database/adapters/database-adapter.ts` | | [`../project/data-model.md`](../project/data-model.md) |
| Server/API | `app/api/db/**`, `lib/database/**` | | [`../standards/api-security.md`](../standards/api-security.md), [`../skills/modify-database-api/SKILL.md`](../skills/modify-database-api/SKILL.md) |
| Client state | `stores/**` | | [`../standards/state-persistence.md`](../standards/state-persistence.md) |
| UI | `components/**`, `constants/**` | | [`../standards/ui-ux-and-accessibility.md`](../standards/ui-ux-and-accessibility.md) |
| Tests/docs | `tests/**`, `.agents/**` | | [`../standards/testing-evidence.md`](../standards/testing-evidence.md) |

## Safety / Security Impact

- Destructive SQL or mutations? Confirmations/guards needed?
- Parameterization/quoting approach:
- Transaction/session/ownership impact:
- Credential/persistence impact:
- Engine differences (PostgreSQL vs MySQL/MariaDB): 
- Known gaps affected:

## Verification Plan

| Check | Command | Required? | Prerequisite |
| --- | --- | --- | --- |
| Typecheck | `npm run typecheck` | yes | deps |
| Lint | `npm run lint` | yes | deps (known `form.watch` warning) |
| Unit | `npx vitest run tests/database-ide.test.ts` | if logic changed | deps |
| Integration | `npx vitest run tests/integration/db-integration.test.ts` | if DB layer changed | Docker fixtures |
| Build | `npm run build` | if UI/Next changed | deps |
| E2E | `npm run test:e2e` | if flow changed | PG fixture, built app, Bun path |

## Risks and Rollback

- Risks:
- Rollback/mitigation:
- Documentation updates required:
