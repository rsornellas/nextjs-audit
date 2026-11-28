---
name: nextjs-audit
description: Audit a Next.js (App Router) project and open a local dashboard of prioritized issues, where each "Fix" runs a coding agent in an isolated git worktree and shows the diff to accept or discard. Use when the user asks for an audit, health check, review, or improvement points for a Next.js app, or types /nextjs-audit.
---

# Next.js Audit

Audit the Next.js project in the current directory, write the findings to
`.audit/issues.json`, and start a local dashboard where the user fixes each issue in one click.

The audit has two layers:

1. **Deterministic** — React Doctor finds React problems (effects, memoization, re-renders,
   accessibility, bundle). Fast, reproducible, no tokens spent.
2. **Contextual (you)** — what a scanner can't see: App Router architecture, the
   Server/Client boundary, caching, Server Actions, Zod validation, DTOs, security, SEO.
   You also deduplicate and prioritize everything.

Only analyze. Do not edit code during the audit: fixes happen through the dashboard.

`${CLAUDE_SKILL_DIR}` below is the directory containing this `SKILL.md`. If your agent does not
substitute it, use that directory's absolute path instead.

## Step 1 — Recon

- Confirm it is Next.js: `next` in `package.json` and a `next.config.*`. If not, stop and say so.
- Note: Next and React versions, App Router (`app/`) or Pages Router (`pages/`), TypeScript,
  package manager, relevant libraries (zod, auth.js, prisma, drizzle, tanstack-query, next-intl).
- Check it is a git repository. If not, warn that the "Fix" button won't work
  (it relies on `git worktree`).

## Step 2 — Deterministic layer

```bash
node ${CLAUDE_SKILL_DIR}/scripts/run-react-doctor.mjs
```

It writes `.audit/react-doctor.txt` (diagnostics grouped by rule: severity, count, title,
fix hint, up to 15 file:line locations) and the full report in `.audit/react-doctor.json`.
Read the `.txt`; open the `.json` only for a specific rule's remaining locations. Treat each diagnostic as a
hypothesis: read the code, drop false positives, group repeats of the same rule into one issue,
and turn the rest into issues (`source: "react-doctor"`). If the script exits non-zero
(no network, broken project), note it in `summary` and continue with the contextual layer only.

## Step 3 — Contextual layer

Read `references/checklist.md` and walk every category against the actual code.
On large projects, split by category and run subagents in parallel, each returning issues in
the schema format.

An issue makes the report only if it:
- Has concrete evidence: a file and, when possible, a line. No "maybe somewhere".
- Explains the real impact (security, users, performance, SEO, maintenance).
- Has a specific fix and a self-contained `fixPrompt` (see the schema).
- Doesn't duplicate a React Doctor finding. If both report the same thing, keep one.
- Groups a repeated pattern: ONE issue listing all affected files in `files`, not one per file.

Severity:
- `critical` — data or secret leaks, a Server Action that mutates data without auth or
  validation, XSS, accidental `noindex` in production.
- `high` — likely bug, request waterfall on an important route, a large Client Component that
  doesn't need to be one, missing metadata on indexable pages.
- `medium` — measurable performance or DX impact, inconsistent patterns.
- `low` — hygiene and suggestions.

Be honest: if a category is in good shape, don't invent issues to fill it.

## Step 4 — Write `.audit/issues.json`

Follow `references/issues-schema.md` exactly. Validate before moving on, and fix every problem
it reports:

```bash
node ${CLAUDE_SKILL_DIR}/scripts/validate-issues.mjs
```

## Step 5 — Start the dashboard

```bash
node ${CLAUDE_SKILL_DIR}/scripts/server.mjs
```

Run it in the background. The server prints a URL with an access token — give it to the user.
It listens on `127.0.0.1` only. Default port 4567 (`AUDIT_PORT` changes it).

In the dashboard, each "Fix":
1. creates a worktree at `.audit/worktrees/<id>` on a branch `audit/<id>`;
2. runs the agent (`claude -p` by default, `AUDIT_AGENT_CMD` overrides) with the issue's
   `fixPrompt` inside the worktree;
3. runs verification (`AUDIT_VERIFY_CMD`, default `npx tsc --noEmit` when a tsconfig exists)
   before and after the agent, so only errors the fix introduced count;
4. commits and shows the diff;
5. the user **Accepts** (merge into the current branch) or **Discards** (removes worktree and branch).

## Step 6 — Wrap up in chat

End with: the score (100 minus 15 per critical, 7 per high, 3 per medium, 1 per low; floor 0, the same number the dashboard shows), count per severity, the top 3 issues in one line each, and the
dashboard URL. Don't repeat the full list — it's in the dashboard.

## Re-auditing

If `.audit/issues.json` already exists, keep `status` and `fix` for issues that still exist
(same `id`) and mark the ones that are gone as `resolved`. Use stable ids derived from
category + file + rule (e.g. `actions-no-zod-app-posts-actions-ts`).
