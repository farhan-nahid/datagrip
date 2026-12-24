---
name: skill-name-in-kebab-case
description: One-sentence repository-specific description of when this skill should be used.
---

# Skill Title

## Purpose

Why this skill exists in the DataGrip IDE repo and the outcome it drives. Keep it concrete to this codebase.

## When to Use

- Trigger 1
- Trigger 2

## Required Context

- [`../project/overview.md`](../project/overview.md) and other relevant `../project/` docs.
- Relevant `../instructions/` and `../standards/` files plus source files (with paths).
- Safety reference [`../project/database-safety.md`](../project/database-safety.md) when applicable.

> Link note: when this template is copied to `.agents/skills/<name>/SKILL.md`, prefix all relative links with one additional `../` (for example `../../project/overview.md`) and set the frontmatter `name` to the directory name.

## Project Architecture

Describe how the relevant feature actually works in this repository: entry points, stores, API routes, managers/adapters, persistence, UI components. Cite exact symbols/paths. Note known gaps/limitations that affect the workflow.

## Step-by-Step Workflow

1. Concrete first step (inspect/verify state or file).
2. Next step with expected user/agent action.
3. Validation/error-handling step.
4. Test/verification step.
5. Docs update step if behavior changes.

## Implementation Rules

- Repository-specific constraints (e.g., legacy TanStack imports, dynamic Monaco import, store persistence keys, engine branching).
- Do not invent commands/features; keep changes aligned with existing patterns.

## Security Considerations

- Credentials/passwords never persisted/logged; `sanitizeDbError` used.
- Session ownership, CSRF, body limit, Zod bounds, host policy limitations.
- Destructive actions/confirmations, EXPLAIN ANALYZE warning, transaction/cancel rules as relevant.

## Testing Requirements

- Exact commands (e.g., `npm run typecheck`, `npm run lint`, `npx vitest run tests/database-ide.test.ts`, integration with Docker fixtures, E2E prerequisites).
- Use statuses `PASS`/`FAIL`/`NOT RUN`/`BLOCKED`; never claim unexecuted passes.

## Common Mistakes

- Common pitfall specific to this repo (e.g., assuming placeholder menu works, persisting results, treating MariaDB as MySQL, assuming managed Apply drops databases).
- Another pitfall.

## Completion Checklist

- [ ] Core action completed and verified in source/runtime.
- [ ] Safety/security constraints preserved.
- [ ] Tests/checks run with recorded statuses.
- [ ] Docs updated if behavior/limits changed.

## Related Instructions

- [`../instructions/development-workflow.md`](../instructions/development-workflow.md) (replace with relevant instruction)
- [`../project/database-safety.md`](../project/database-safety.md) (replace with relevant project doc)
- [`../standards/documentation-and-links.md`](../standards/documentation-and-links.md) (replace with relevant standard)
