# Workflow: Documentation Update

How to update `.agents/` and repository docs accurately after code changes or during documentation tasks.

## 1. Determine Sources of Truth

- Code/configs are authoritative: `app/`, `components/`, `stores/`, `lib/`, `types/`, `constants/`, `tests/`, `package.json`, `tsconfig.json`, `vitest.config.ts`, `playwright.config.ts`, `docker-compose.test.yml`, `components.json`.
- Root `README.md` is generic Next.js/shadcn boilerplate and not a product guide; `PHASE_8_*_REPORT.md` are historical evidence; root `AGENTS.md` has generated Next.js blocks to preserve.
- Existing `.agents/` docs can drift — verify claims against source before editing or repeating.

## 2. Find All Affected Docs

- Grep `.agents/` for changed symbols/routes/labels/commands/versions.
- Update related: `project/` facts, `instructions/` rules, `skills/` workflows, `agents/` role sections if responsibilities/tools change, `workflows/` playbooks, `standards/` if enforceable rules change, `templates/` if report formats change, `README.md` index links if files added/renamed, `AGENT_DIRECTORY_REPORT.md` inventory/validation when appropriate.

## 3. Edit Guidelines

- Write substantive, repository-specific content; no empty templates or generic filler.
- Maintain fixed structures: skills require frontmatter (`name`, `description`) + Purpose, When to Use, Required Context, Project Architecture, Step-by-Step Workflow, Implementation Rules, Security Considerations, Testing Requirements, Common Mistakes, Completion Checklist, Related Instructions; agent files require 10 sections (Role, Responsibilities, Required Project Knowledge, Common Files/Modules, Required Skills, Workflow, Security Considerations, Testing Requirements, Things It Must Never Do, Expected Completion Report).
- Use relative Markdown links and verify targets exist; avoid broken links/anchors.
- State safety rules consistently across docs; record commands only if in `package.json`/config; use exact versions from `package.json`.
- Keep known gaps honest (no SQLite/MSSQL/MongoDB adapters, string-only host policy, MySQL metadata limits, ER card grid, unwired preferences, CSV parser limits, XLS is HTML `.xls`).
- Never claim tests passed without observed current output; use `PASS`/`FAIL`/`NOT RUN`/`BLOCKED`.

## 4. Verify

- Check all created/modified links resolve (relative path check script or manual grep).
- Confirm no contradictions across `.agents/` docs and source.
- For docs-only tasks: `git status --short` / `git diff --stat` to confirm no app code touched. Root `AGENTS.md` may only be updated in non-generated portion if task permits, preserving both `BEGIN:nextjs-agent-rules` and `BEGIN:nextjs-agent-upgrade` blocks; otherwise avoid editing it.
- If validation commands were run (link checker, typecheck, etc.), record exact statuses in `AGENT_DIRECTORY_REPORT.md` and final report. Do not claim unrun checks.

## 5. Report

Summarize files created/updated, validation performed/statuses, incomplete docs or unresolved gaps, and confirm scope compliance (e.g., no application code changed). Use [`../templates/test-report.md`](../templates/test-report.md) if evidence table helpful.

## Related

- [`../standards/documentation-and-links.md`](../standards/documentation-and-links.md)
- [`../agents/documentation-maintainer.md`](../agents/documentation-maintainer.md)
- [`../project/known-gaps.md`](../project/known-gaps.md)
- [`../instructions/development-workflow.md`](../instructions/development-workflow.md)
