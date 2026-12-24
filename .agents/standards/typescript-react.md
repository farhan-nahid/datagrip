# Standard: TypeScript and React

Enforceable coding standard for this repository. Tooling: `tsconfig.json`, `eslint.config.mjs`, `.prettierrc`, `components.json`.

## TypeScript

- `strict: true`; do not disable or add `@ts-ignore`/`@ts-expect-error` without a narrow documented reason. No `any` unless interacting with untyped data at a boundary and immediately narrowed.
- Path alias `@/*` → `./*` for repo imports; avoid long relative chains.
- Use shared types from `types/database.ts` and adapter DTOs from `lib/database/adapters/database-adapter.ts`; don't duplicate shapes or invent fields not in the API response.
- Keep `CellValue = string | number | boolean | null` boundaries consistent in grid/import/export code.
- Prefer explicit unions/literal types already established (`DatabaseEngine`, `SslMode`, `DatabaseObjectRef`, etc.) and narrow engine checks explicitly.
- `noEmit`/bundler module resolution with Next plugin; don't add build config changes without need.

## React and Next.js 16

- Next.js `16.5.1` App Router; consult `node_modules/next/dist/docs/` before writing Next-specific APIs. Do not assume older Next patterns.
- Client components need `"use client"`; route handlers/server code must not import client stores/localStorage.
- Keep `cookies()` awaited (`getOrCreateSessionId` pattern).
- Monaco (`@monaco-editor/react`) must stay dynamically imported with `ssr: false`.
- Provider/component structure: `app/layout.tsx` → providers → `Toaster`; `app/page.tsx` → `AppShell`. Don't duplicate providers.
- Hooks: respect existing patterns; ensure effects clean up (keydown listeners, abort controllers, timers) and dependency arrays include referenced values (see `AppShell` keydown effect).
- React Compiler lint is active; the known `form.watch` warning in `connection-dialog.tsx` is pre-existing. Avoid introducing new warnings.

## Formatting and Lint

- `.prettierrc`: no semicolons, double quotes, width 80, Tailwind class sorting via `prettier-plugin-tailwindcss` (`tailwindStylesheet: app/globals.css`, functions `cn`, `cva`). Use Prettier; don't hand-format inconsistently.
- ESLint flat config from `eslint-config-next/core-web-vitals` + `/typescript`; fix errors. Run `npm run lint` and `npm run typecheck`.
- Tailwind v4 utility classes; `cn` from `@/lib/utils` (re-export of `cn` package).

## Component / UI Conventions

- Use `components/ui/*` shadcn `base-mira`/`@base-ui/react` wrappers; no new UI kit.
- `lucide-react` icons in feature UI; `@tabler/icons-react` only in existing UI primitives. Don't mix arbitrarily.
- `react-hook-form`/`zodResolver` only currently in `connection-dialog.tsx`; `@tanstack/react-query` `useQuery` only in `manage-databases-dialog.tsx`/`explorer-dialogs.tsx`; `@tanstack/react-table/legacy` in `data-grid.tsx`. Don't introduce new library patterns without checking project architecture.
- Keep accessible names/ids/tooltips; icon-only buttons require `aria-label`. Preserve E2E selectors documented in [`../project/ui-architecture.md`](../project/ui-architecture.md).
- Do not persist secrets/results; follow [`state-persistence.md`](./state-persistence.md).
- UI toasts via `sonner`; tooltips via `components/ui/tooltip`; error feedback must be visible and sanitized.

## Imports and Structure

- Keep file responsibility aligned with [`../project/directory-map.md`](../project/directory-map.md); avoid dumping helpers into components when `lib/` or `constants/` is intended.
- Do not edit generated files (`.next`, `next-env.d.ts`, `components/ui` only if behavior broken) or remove root `AGENTS.md` generated blocks.

## Verification

- `npm run typecheck` (`tsc --noEmit`) and `npm run lint` required for TS changes; unit tests for logic per [`testing-evidence.md`](./testing-evidence.md). Report exact results.
