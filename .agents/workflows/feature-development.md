# Workflow: Feature Development

End-to-end playbook for adding or changing a feature in the DataGrip IDE. Use [`feature-plan.md`](../templates/feature-plan.md) to capture the plan and [`test-report.md`](../templates/test-report.md) for evidence.

## 1. Intake and Scope

- Restate the requested behavior and constraints; identify files likely touched and explicit non-goals.
- Apply precedence: user requirements > verified repo architecture > [`.agents/AGENTS.md`](../AGENTS.md) > instructions/skills > conventions.
- Read [`../project/overview.md`](../project/overview.md), [`../project/architecture.md`](../project/architecture.md), [`../project/directory-map.md`](../project/directory-map.md), [`../project/known-gaps.md`](../project/known-gaps.md).
- Check whether the feature already exists partially or as a placeholder (`toast.info`, template text); do not claim it exists or duplicate it.

## 2. Layer Analysis

Use the routing table in [`../AGENTS.md`](../AGENTS.md). Typical cross-layer feature touches:

| Layer | Files | Rules |
| --- | --- | --- |
| Types | `types/database.ts`, `lib/database/adapters/database-adapter.ts` | Keep DTOs/domain types aligned |
| Server | `lib/database/*`, `app/api/db/**/route.ts` | CSRF, session, Zod bounds, sanitize, safe SQL/transactions |
| Adapter | `lib/database/adapters/*-adapter.ts` | Engine-specific quoting/params; test PG vs MySQL/MariaDB |
| State | `stores/*.ts` | Persistence stripping, version/migrate, fetch error handling |
| UI | `components/**`, `constants/**` | Existing primitives, accessibility, test selectors, confirmations |

Read the relevant `instructions/` and `standards/` docs before editing. For Next.js-specific code, check `node_modules/next/dist/docs/` (v16).

## 3. Plan and Safety Assessment

- List behavior changes, API contract changes, persistence changes, and destructive/risky interactions.
- Identify session/ownership/transaction/credential impact; decide confirmations needed.
- Decide test plan per [`../project/testing-strategy.md`](../project/testing-strategy.md): typecheck, lint, unit, integration (Docker fixtures), build, E2E.
- Note whether any known gap will be closed or remain.

## 4. Implement

- Make minimal, consistent changes; reuse existing stores/actions/APIs/skills.
- Keep documentation and `.agents/` files updated when behavior/limits change.
- Do not add dependencies/scripts/env vars without explicit need and approval; check source for what already exists.

## 5. Verify

Run checks appropriate to touched layers; record exact statuses `PASS`, `FAIL`, `NOT RUN`, `BLOCKED`. For DB changes, integration tests require `docker-compose.test.yml` services; for UI flows, E2E requires built app + PostgreSQL fixture and the machine-specific Playwright webServer command. Never cite historical `PHASE_8_*` reports as current runs.

## 6. Report and Handoff

Use [`../templates/pull-request-template.md`](../templates/pull-request-template.md): summary, files, behavior changes, explicit non-changes, safety/security impact, command evidence, remaining risks/gaps, next steps.

## Related

- [`database-feature-delivery.md`](./database-feature-delivery.md)
- [`bug-fix.md`](./bug-fix.md)
- [`../instructions/development-workflow.md`](../instructions/development-workflow.md)
- [`../agents/tech-lead.md`](../agents/tech-lead.md)
