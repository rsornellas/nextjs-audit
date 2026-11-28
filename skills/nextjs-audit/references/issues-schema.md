# `.audit/issues.json` format

```json
{
  "version": 1,
  "project": {
    "name": "my-app",
    "next": "15.3.0",
    "react": "19.1.0",
    "router": "app",
    "typescript": true,
    "packageManager": "pnpm"
  },
  "generatedAt": "2026-11-27T20:00:00.000Z",
  "summary": "Two to four short paragraphs: overall state, biggest risks, what's good. No score: the dashboard computes it.",
  "issues": [
    {
      "id": "actions-no-auth-app-posts-actions-ts",
      "title": "deletePost checks neither the session nor post ownership",
      "severity": "critical",
      "category": "actions",
      "source": "claude",
      "files": [{ "path": "app/posts/actions.ts", "line": 12 }],
      "description": "What's wrong, in 1–3 sentences.",
      "impact": "Why it matters: any user can delete anyone's posts.",
      "suggestion": "The fix in 1–3 sentences or a short snippet.",
      "fixPrompt": "Full instructions for another agent to apply the fix (see below).",
      "effort": "S",
      "status": "open"
    }
  ]
}
```

## Fields

| Field | Values |
|---|---|
| `severity` | `critical` · `high` · `medium` · `low` |
| `category` | `actions` · `data` · `rsc` · `cache` · `security` · `seo` · `performance` · `react` · `dx` |
| `source` | `claude` · `react-doctor` |
| `effort` | `S` (minutes) · `M` (up to ~1h) · `L` (more) |
| `status` | `open` · `fixing` · `ready` · `failed` · `accepted` · `discarded` · `resolved` |

- `id`: stable across audits, `[a-z0-9-]` only, up to 80 characters. It becomes a branch name.
- `files`: at least one entry; `line` is optional.
- Array order: by severity, then by impact.
- After creation the server owns `status` and adds a `fix` object
  (`branch`, `base`, `commit`, `stat`, `summary`, `error`, and `verify`:
  `{ cmd, ok, preexisting, newErrors, output }`). Preserve both when re-auditing.

## Writing the `fixPrompt`

It runs with `claude -p` (or another agent) in a clean worktree, without this context.
It must contain:

1. The problem and where it is (files and lines).
2. The expected fix, following the project's patterns (e.g. "use `requireUser()` from
   `lib/auth.ts`", "follow the schema in `lib/validations/post.ts`").
3. Limits: touch only the files needed, don't refactor anything else, don't change behavior
   outside the scope, don't add dependencies unless required.
4. How to know it's done (e.g. "`tsc` passes", "the action returns `{ ok: false }` with no session").
