# nextjs-audit

**Audit your Next.js app. Fix each issue in one click.**

An agent skill that reviews your Next.js (App Router) codebase, ranks what actually matters,
and opens a local dashboard where every issue has a **Fix** button. Each fix runs your own
coding agent in an isolated git worktree, type-checks the result, and shows you the diff.
You accept or discard it. Nothing touches your branch until you say so.

![Click Fix, review the diff, accept](docs/demo.gif)

<sub>Recorded on [`examples/demo-app`](examples/demo-app), a small app with planted issues.
Full walkthrough with screenshots: **[docs/guide.md](docs/guide.md)**.</sub>

## Why

Linters catch syntax. Scanners catch React patterns. Neither tells you that your
`deletePost` Server Action can delete anyone's posts, or that a full Prisma `User` (with
`passwordHash`) is being serialized into a Client Component.

`nextjs-audit` combines both layers:

- **Deterministic** — [React Doctor](https://github.com/millionco/react-doctor) for React
  issues: effects, memoization, re-renders, accessibility, bundle size.
- **Contextual** — your agent reviews what scanners can't see: Server Actions, Zod
  validation, DTOs and the data access layer, the Server/Client boundary, caching, security, SEO.

Then it gets out of the way: one dashboard, one click per fix, a diff you can trust.

## Install

```bash
npx skills add rsornellas/nextjs-audit
```

Or as a Claude Code plugin:

```
/plugin marketplace add rsornellas/nextjs-audit
/plugin install nextjs-audit@nextjs-audit
```

Requirements: Node 18+, git, and [Claude Code](https://claude.com/claude-code) (or another
agent CLI — see below).

## Use

In your Next.js project:

```
/nextjs-audit                # installed with npx skills add
/nextjs-audit:nextjs-audit   # installed as a Claude Code plugin
```

Or just ask: "audit this Next.js app".

The agent audits the project, writes `.audit/issues.json`, and starts the dashboard at
`http://127.0.0.1:4567` (the exact URL, with an access token, is printed in the chat).

For each issue you can:

| Action | What happens |
|---|---|
| **Fix** | Creates `.audit/worktrees/<id>` on branch `audit/<id>`, runs the agent with a focused prompt, runs `tsc` before and after (only new errors count), commits |
| **View diff** | Shows exactly what changed |
| **Accept & merge** | Merges the fix into your current branch (`--no-ff`, easy to revert) |
| **Discard** | Removes the worktree and the branch |

Fixes run in parallel. Your working tree is never edited directly.

Tested end to end (audit, real `claude -p` fixes, accept, discard) on production Next.js 16
App Router apps, including one that already had type errors, plus the demo app and a monorepo
layout (`apps/web`).

## What it checks

| Category | Examples |
|---|---|
| `actions` | Server Actions without Zod validation, auth, or ownership checks; untyped returns; leaked internal errors; missing revalidation |
| `actions` (DTO/DAL) | Full ORM models crossing into Client Components; no `server-only` data layer; no DTO mapping |
| `data` | Request waterfalls, client-side fetching of server data, N+1 queries |
| `rsc` | `"use client"` too high in the tree, server modules imported on the client |
| `cache` | Routes turned dynamic by accident, mutations without invalidation, missing `loading`/`error` |
| `security` | `NEXT_PUBLIC_` secrets, unvalidated env, `dangerouslySetInnerHTML`, middleware-only auth, missing headers |
| `seo` | Missing metadata, `metadataBase`, OG images, sitemap/robots, canonical, JSON-LD, leaked `noindex` |
| `performance` | `<img>` vs `next/image`, fonts, third-party scripts, heavy bundles, barrel files |
| `react` / `dx` | What React Doctor misses, `any` at boundaries, strict mode off, outdated `next` |

The full checklist lives in [`skills/nextjs-audit/references/checklist.md`](skills/nextjs-audit/references/checklist.md).
PRs that add well-evidenced rules are welcome.

## Configuration

| Env var | Default | |
|---|---|---|
| `AUDIT_PORT` | `4567` | Dashboard port |
| `AUDIT_AGENT_CMD` | `claude -p --permission-mode acceptEdits` | Agent used by **Fix**. Receives the prompt on stdin, runs inside the worktree |
| `AUDIT_VERIFY_CMD` | `npx tsc --noEmit` if `tsconfig.json` exists | Check run after each fix. `""` disables it |
| `AUDIT_TIMEOUT_MS` | `900000` | Max time per fix |
| `AUDIT_RD_TIMEOUT_MS` | `600000` | Max time for React Doctor |

Using another agent? Point `AUDIT_AGENT_CMD` at any CLI that reads a prompt from stdin and
edits files in the current directory.

## Security

- The server binds to `127.0.0.1` only, requires a random per-session token, and rejects
  foreign `Host` headers (DNS rebinding).
- Fixes run with edit permissions inside a throwaway worktree. Review the diff before accepting.
- `.audit/` is added to `.git/info/exclude`; your `.gitignore` is not modified.

## How it works

```
/nextjs-audit
  ├─ recon            next/react versions, router, libraries
  ├─ react-doctor     deterministic React diagnostics
  ├─ agent review     checklist → evidence-backed issues with a fixPrompt each
  ├─ .audit/issues.json
  ├─ validate         scripts/validate-issues.mjs checks the schema
  └─ dashboard ── Fix ──► git worktree ─► next typegen ─► agent ─► tsc (vs. baseline) ─► commit ─► diff ─► accept | discard
```

## License

MIT

---

### Em português

`nextjs-audit` é uma skill para agentes de código (Claude Code e outros) que audita apps
Next.js — Server Actions com Zod, DTOs, fronteira Server/Client, cache, segurança, SEO e
performance — e abre um dashboard local onde cada problema tem um botão **Fix**. A correção
roda num git worktree isolado, passa pelo `tsc` e só entra no seu branch se você aceitar o diff.
