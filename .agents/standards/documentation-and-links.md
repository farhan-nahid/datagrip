# Standard: Documentation and Links

Rules for `.agents/` and repository documentation created/maintained in this project.

## Content Requirements

- Repository-specific, substantive content only. No empty templates, generic repetition, or invented features/commands/dependencies/routes/engines/env vars. Verify against checked-in source/config every time.
- Each document should explain purpose, scope, concrete file paths/symbols, rules, and links to related docs. Skills follow the fixed structure:
  - YAML frontmatter with `name` and `description`.
  - `Purpose`, `When to Use`, `Required Context`, `Project Architecture`, `Step-by-Step Workflow`, `Implementation Rules`, `Security Considerations`, `Testing Requirements`, `Common Mistakes`, `Completion Checklist`, `Related Instructions`.
- Each agent file has 10 sections: `Role`, `Responsibilities`, `Required Project Knowledge`, `Common Files / Modules`, `Required Skills`, `Workflow`, `Security Considerations`, `Testing Requirements`, `Things It Must Never Do`, `Expected Completion Report`.
- Precedence statement in `.agents/AGENTS.md`: user requirements > verified repository architecture/implementation > `.agents/AGENTS.md` > instructions/skills > general conventions.
- Honest status vocabulary in docs/reports: `PASS`, `FAIL`, `NOT RUN`, `BLOCKED`; distinguish current-session evidence from historical `PHASE_8_*` reports. Never claim unexecuted checks passed.
- Document known gaps/limitations accurately (live adapters only PostgreSQL + MySQL/MariaDB; string-only host policy without DNS/IP resolution; MySQL metadata narrower; ER diagram is card grid; simple CSV parser; `.xls` is HTML; unwired preferences; TanStack Query used only in two dialogs; root `README.md` is generic template).
- Safety rules must be consistent across docs: no silent destructive SQL; parameterize values and quote identifiers; preserve transaction boundaries; never leak credentials; respect session isolation; confirm cancellations; warn `EXPLAIN ANALYZE` executes; preserve engine differences.

## Links

- Use relative Markdown links; verify each target exists on disk before finishing. No dangling links or anchors to renamed files.
- `.agents/README.md` serves as directory map with links for every file; keep counts/categories accurate when adding/removing files.
- `.agents/AGENTS.md` is canonical entry point; root `AGENTS.md` may include a pointer only if task permits, preserving generated blocks `BEGIN:nextjs-agent-rules` and `BEGIN:nextjs-agent-upgrade` and not overwriting them. `CLAUDE.md` only imports `@AGENTS.md`.
- Root `README.md` remains generic boilerplate unless explicitly tasked to replace; docs should not treat it as feature truth.

## Root AGENTS Preservation

- Never remove/reformat the Next.js generated blocks in root `AGENTS.md`. If adding a pointer to `.agents/AGENTS.md`, append a short section outside the generated blocks and preserve all existing content. Note `next dev` may re-add generated blocks.
- Do not modify historical `PHASE_8_*` reports or delete test artifacts; treat them as read-only evidence unless explicitly tasked.

## Validation Procedure

1. Verify every internal Markdown link/path resolves (e.g., script extracting `](path)` targets or grep/manual check).
2. Cross-check cited files, symbols, commands/scripts, versions against source (`package.json`, configs, source files).
3. Check required counts per directory if a deliverables contract exists: root `README.md`/`AGENTS.md`/report, 13 project, 15 instructions, 9 agents, 19 skills (each with `SKILL.md`), 9 workflows, 7 standards, 5 templates.
4. Confirm no contradictions across docs and no false claims (search for "pass", "SQLite", "SSRF", "XLSX", "ER diagram" etc.).
5. `git status --short` + `git diff --stat` confirm only intended docs/files changed; no application code for docs-only task.
6. Record validation commands/statuses in the final report (`AGENT_DIRECTORY_REPORT.md` when part of deliverables).
