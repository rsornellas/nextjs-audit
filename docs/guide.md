# nextjs-audit guide

A walkthrough of one full run, from the audit to a merged fix. The screenshots were taken on
[`examples/demo-app`](../examples/demo-app), a small Next.js 16 app with planted issues, so you
can reproduce every step.

## 1. Install

```bash
npx skills add rsornellas/nextjs-audit
```

or, as a Claude Code plugin:

```
/plugin marketplace add rsornellas/nextjs-audit
/plugin install nextjs-audit@nextjs-audit
```

Requirements: Node 18+, git, and an agent CLI (Claude Code by default).

## 2. Run the audit

In the root of your Next.js app:

```
/nextjs-audit                # installed with npx skills add
/nextjs-audit:nextjs-audit   # installed as a plugin
```

Or just ask: "audit this Next.js app". The agent:

1. checks the project (Next and React versions, router, libraries, git);
2. runs [React Doctor](https://github.com/millionco/react-doctor) and writes
   `.audit/react-doctor.txt` and `.audit/react-doctor.json`;
3. reviews the code against [`references/checklist.md`](../skills/nextjs-audit/references/checklist.md)
   (Server Actions, Zod, DTOs, Server/Client boundary, caching, security, SEO, performance);
4. writes `.audit/issues.json` and checks it with `scripts/validate-issues.mjs`;
5. starts the dashboard and prints its URL, which includes an access token.

Time and cost depend on the codebase. In our tests with Claude Code, apps from 20 to a few
hundred files took 2–7 minutes; each fix took 1–3 minutes.

## 3. Read the report

![Dashboard overview](images/01-overview.png)

The header shows the score, the count per severity, and a short summary. Filter by severity or
category, search by text or file, and hide what's already done.

Click an issue to see where it is, why it matters, and the proposed fix:

![Issue detail](images/02-issue.png)

## 4. Fix

Click **Fix**. The server:

1. creates a git worktree at `.audit/worktrees/<id>` on a new branch `audit/<id>`;
2. links your `node_modules` and runs `next typegen` (worktrees don't have gitignored files
   such as `next-env.d.ts`);
3. runs the type check once **before** the fix, to record errors the project already has;
4. runs the agent with the issue's `fixPrompt`;
5. runs the type check again. Only **new** errors count as a failure;
6. commits on the `audit/<id>` branch.

The log streams while the agent works:

![Fix running](images/03-fixing.png)

You can start several fixes at once; each one has its own worktree.

## 5. Review the diff

When the status turns **ready**, click **View diff**:

![Diff of the fix](images/04-diff.png)

The check line tells you what happened:

| Message | Meaning |
|---|---|
| `✓ … passed` | The type check passes. |
| `✓ … no new errors (the project already had some)` | Errors exist, but all of them were there before the fix. |
| `✗ … failed — N new error(s)` | The fix introduced errors. Read the log before accepting. |

## 6. Accept or discard

- **Accept & merge** merges `audit/<id>` into your current branch with `--no-ff`, so one
  `git revert -m 1 <merge>` undoes it. If your working tree has conflicting changes, the
  merge is refused and nothing changes.
- **Discard** deletes the worktree and the branch.

![After accepting](images/05-accepted.png)

The dashboard also works on a phone-sized screen:

<img src="images/06-mobile.png" width="320" alt="Mobile layout">

## Configuration

| Variable | Default | What it does |
|---|---|---|
| `AUDIT_PORT` | `4567` | Dashboard port |
| `AUDIT_AGENT_CMD` | `claude -p --permission-mode acceptEdits` | Agent used by Fix. Gets the prompt on stdin, runs inside the worktree |
| `AUDIT_VERIFY_CMD` | `npx tsc --noEmit` if `tsconfig.json` exists | Check run before and after each fix. `""` disables it |
| `AUDIT_TIMEOUT_MS` | `900000` | Max time per agent run |
| `AUDIT_RD_TIMEOUT_MS` | `600000` | Max time for React Doctor |

Other agents: any CLI that reads a prompt from stdin and edits files in the current directory
works. Check your CLI's docs for its non-interactive mode and how it reads stdin.

Stricter verification: `AUDIT_VERIFY_CMD="npx tsc --noEmit && npm test"`.

## Monorepos

Run the audit in the app's folder (for example `apps/web`). The server finds the git root,
creates the worktree for the whole repo, and runs the agent and the check inside
`apps/web` of the worktree. Both the app's and the root's `node_modules` are linked.

## Troubleshooting

**Every fix fails the type check.** Your project probably fails `tsc` on a clean checkout.
Since the check now compares against a baseline, this only happens when the fix adds errors.
If `next typegen` isn't available (Next older than 15.5), set `AUDIT_VERIFY_CMD` to a command
that works on a fresh clone, or `""`.

**"Agent exited with code 1".** Open **Log**. Common causes: the agent CLI isn't logged in,
or your usage limit was reached. Click **Retry fix** when it's sorted out.

**"The agent finished without changing any file".** The issue may already be fixed, or the
`fixPrompt` was too vague. Re-run the audit to refresh it.

**React Doctor failed.** The audit continues with the agent review only and says so in the
summary. Check `.audit/react-doctor.txt` (usually no network, or the project doesn't install).

**The agent installed a package.** Some fixes need one (for example `server-only`). The
install happens inside the worktree, which gets its own `node_modules`; your checkout isn't
touched until you accept, and then you run your package manager as usual.

## Security model

- The server listens on `127.0.0.1` only, needs the per-session token on every request, and
  rejects other `Host` headers (DNS rebinding).
- Fixes never touch your working tree until you accept.
- `.audit/` and `node_modules` are added to `.git/info/exclude`; your `.gitignore` isn't edited.
- The agent runs with edit permissions inside the worktree. Review each diff before accepting.
