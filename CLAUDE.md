# nextjs-audit — project context

Open source agent skill (Claude Code first, any agent CLI supported) that audits Next.js App
Router projects and opens a local dashboard where each issue has a one-click **Fix**.

## Decisions already made
- Name: `nextjs-audit` (chosen for search/SEO; tagline carries the "fix" promise).
- Language: English for everything public; short PT section at the end of the README.
- Scope: Next.js only (App Router focus). Differentiator vs React Doctor / next-doctor /
  SEO scanners: they stop at the report, this one fixes.
- Two audit layers: React Doctor (deterministic) + agent review via `references/checklist.md`
  (Server Actions + Zod + DTO/DAL, data, rsc, cache, security, seo, performance, react, dx).
- Fix flow: git worktree `.audit/worktrees/<id>` on branch `audit/<id>` → agent
  (`AUDIT_AGENT_CMD`, default `claude -p --permission-mode acceptEdits`, prompt on stdin) →
  verify (`AUDIT_VERIFY_CMD`, default `npx tsc --noEmit`) → commit → diff → accept (merge
  `--no-ff`) or discard.
- Server: zero deps, binds 127.0.0.1, per-session token, Host check; `.audit/` and
  `/node_modules` added to `.git/info/exclude` (never touches `.gitignore`).

## Layout
- `skills/nextjs-audit/SKILL.md` — audit procedure
- `skills/nextjs-audit/references/checklist.md` — rules
- `skills/nextjs-audit/references/issues-schema.md` — `.audit/issues.json` format
- `skills/nextjs-audit/scripts/server.mjs` — dashboard server + fix runner
- `skills/nextjs-audit/scripts/run-react-doctor.mjs` — React Doctor wrapper
- `skills/nextjs-audit/assets/dashboard.html` — UI (vanilla JS)
- `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` — plugin manifests

## Status
Tested with a fake agent on a sample repo: fix, diff, accept, discard, merge refused on a dirty
tree, concurrent fix guard, token/host checks, mobile layout.

NOT yet tested:
- Real `claude -p` runs (check flags/permission mode work non-interactively; edits may need
  extra `--allowedTools`).
- Real React Doctor output (`npx -y react-doctor@latest . --verbose`).
- (done) `.claude-plugin/*.json` verified with `claude plugin validate .` (only icon warning).

## TODO before publishing
1. ~~Replace placeholders~~ done.
2. Run the full skill on a real Next.js project and fix whatever breaks.
3. Record a ~15s GIF of clicking Fix → diff → Accept; replace `docs/dashboard.png` in the README.
4. `git init`, create the public GitHub repo, add topics:
   nextjs, nextjs-audit, claude-code, agent-skills, code-review, server-actions, zod, seo-audit.
