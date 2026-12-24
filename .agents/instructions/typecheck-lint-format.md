# Typecheck, Lint, and Format

Reference: [`../standards/typescript-react.md`](../standards/typescript-react.md), [`../project/tech-stack.md`](../project/tech-stack.md).

## Tooling Facts

- `tsconfig.json`: `strict: true`, `noEmit: true`, `target: ES2017`, `module: esnext`, `moduleResolution: "bundler"`, `isolatedModules: true`, `jsx: "react-jsx"`, `incremental: true`, `allowJs: true`, `skipLibCheck: true`, path alias `@/*` → `./*`, includes `**/*.ts`, `**/*.tsx`, `**/*.mts`, `.next/types`, `.next/dev/types`, `next-env.d.ts`; excludes `node_modules`.
- `eslint.config.mjs`: flat config using `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript`; ignores `.next/**`, `out/**`, `build/**`, `next-env.d.ts` (see file for full list). Installed ESLint `^10`.
- `.prettierrc`: no semicolons, double quotes, print width 80, trailing commas as configured, `prettier-plugin-tailwindcss` with `tailwindStylesheet: "app/globals.css"` and `tailwindFunctions` `["cn", "cva"]`. `.prettierignore` excludes build/deps.
- React Compiler lint is active via Next config. Known warning: `form.watch` in `components/connections/connection-dialog.tsx` (~line 194) reports React Compiler incompatible-library warning. Treat warnings as existing unless your change introduces them; do not "fix" by rewriting the connection form without a task.

## Commands

- `npm run typecheck` — required for TypeScript changes. It passes clean in the verified repo state.
- `npm run lint` — required for code changes. Verified 0 errors and 1 warning (the `form.watch` warning) in the snapshot state.
- `npm run format` — runs Prettier on all `**/*.{ts,tsx}`; avoid running repo-wide if it would reformat untouched files. Prefer formatting only touched files with `npx prettier --write <paths>`.

## Rules

- Do not relax `strict`, add `@ts-ignore`/`any` to bypass errors, or disable ESLint rules to hide problems. If a rule blocks valid Next 16 code, fix the code or document a narrow, justified exception.
- Use `@/` imports for repo modules; follow existing quote/semicolon style (Prettier no-semicolons).
- Keep `"use client"` on components using hooks/browser APIs; never move client-only code into server routes.
- Do not edit generated `.next` files; do not launch `next dev` just to regenerate root `AGENTS.md` blocks (they are already present and must be preserved).
- `next-env.d.ts` and `.next` are generated; avoid manual edits.

## Verification Loop

1. Run `npm run typecheck`.
2. Run `npm run lint`.
3. Run relevant tests (`npx vitest run ...`).
4. If build-affecting or E2E-affecting: `npm run build`.
5. Report each status precisely (`PASS`/`FAIL`/`NOT RUN`/`BLOCKED`) with any warnings noted.

## Related

- [`testing.md`](./testing.md)
- [`../standards/typescript-react.md`](../standards/typescript-react.md)
- [`../project/build-and-runtime.md`](../project/build-and-runtime.md)
