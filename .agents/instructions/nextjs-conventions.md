# Next.js Conventions

This repository uses **Next.js 16.5.1 App Router with React 19.3.1**. The root `AGENTS.md` explicitly warns this version has breaking changes from older training data. Before writing Next-specific code, read the relevant docs under `node_modules/next/dist/docs/`. This file summarizes what the codebase itself does and must not be treated as a substitute for version-specific docs.

## Structure in This Repo

- `app/layout.tsx`: root layout, `next/font/google` (`Inter`, `JetBrains_Mono`) with CSS variables, metadata (`title: "DataGrip — Database IDE"`), `<html lang="en" suppressHydrationWarning className={cn("dark antialiased", ...)}>`, providers and `Toaster`.
- `app/page.tsx`: renders `<AppShell />` (client component).
- `app/api/db/**/route.ts`: route handlers exporting `POST`/`DELETE`. They use `NextResponse.json`, `cookies()` from `next/headers` (awaited), and Node drivers (`pg`, `mysql2`). Do not set `runtime = "edge"`; these routes need Node.
- `next.config.ts`: empty `NextConfig` (`{}`). Do not add config unless the task requires it; verify options against v16 docs.
- `components/`, `stores/`, `lib/`, `constants/`, `types/`: imported with `@/` alias.

## Server vs Client Boundaries

- Add `"use client"` to any module using hooks, browser APIs, Zustand stores, event handlers, or `localStorage`. Most UI files already have it.
- Server route handlers are not client components; never import stores or browser localStorage there. Keep DB access in `lib/database/*` and call it from routes.
- `@monaco-editor/react` is loaded via `next/dynamic` with `ssr: false` in `components/sql-editor/editor.tsx`. Preserve this to avoid SSR/worker failures.
- Server-only connection state uses `globalThis` maps (`__datagripDbStore`, `__datagripExecStore`) so dev hot reload keeps pools. Do not move these to module-level variables that get reset on reload.
- `cookies()` in this Next version is async; `getOrCreateSessionId` awaits it. Follow existing patterns (`const jar = await cookies()`).
- Route handlers read `Request` and return `NextResponse`; error responses use `NextResponse.json(body, { status })`.

## Root `AGENTS.md` and Generated Blocks

Root `../AGENTS.md` contains two auto-added blocks from Next.js tooling:

- `BEGIN:nextjs-agent-rules` — reminder to read `node_modules/next/dist/docs/` before writing code, and note that `next dev` re-adds the block.
- `BEGIN:nextjs-agent-upgrade` — upgrade reminders workflow note.

These are generated/expected in the repo. Do not remove, replace, or reformat them. If root `AGENTS.md` needs a pointer to `.agents/AGENTS.md`, update only the non-generated portion and keep both blocks intact. `CLAUDE.md` currently just contains `@AGENTS.md`.

## Caching / Data Fetching Notes

- App is largely client-rendered: server components are layout/page wrappers; API route handlers are dynamic (use `cookies()`/request). Do not assume Next caching semantics apply to browser `fetch("/api/db/...")` calls. There is no `next/cache` usage or revalidation logic observed.
- TanStack Query provider (`staleTime: 30_000`, `refetchOnWindowFocus: false`) is client-side only and used in two dialogs. Avoid mixing server-side caching assumptions into route handlers.
- Fonts and CSS: Tailwind v4 via `@tailwindcss/postcss`; no `tailwind.config.*`. Use `app/globals.css` and theme vars.

## Verification

- Next changes: `npm run typecheck`, `npm run lint`, `npm run build` ideally. E2E needs built app + PG fixture (`playwright.config.ts` hardcodes `/home/farhan/.bun/bin/bun`). Do not claim checks you did not run.
- Do not launch `next dev` just to test a doc-only change; it may rewrite root `AGENTS.md` blocks (preserve them if it does).

## Related

- [`../project/architecture.md`](../project/architecture.md)
- [`../project/build-and-runtime.md`](../project/build-and-runtime.md)
- [`../project/tech-stack.md`](../project/tech-stack.md)
- [`../project/ui-architecture.md`](../project/ui-architecture.md)
