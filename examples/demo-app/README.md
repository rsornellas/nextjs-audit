# nextjs-audit demo app

A tiny Next.js 16 App Router app with **planted issues**, used for the screenshots and GIF in
the main README. Don't copy its code.

Planted on purpose: a Server Action with no auth or validation, a user object with
`passwordHash` sent to a Client Component, `dangerouslySetInnerHTML` on user content, a
request waterfall, a needless `"use client"`, derived state in `useEffect`, no metadata.

```bash
cd examples/demo-app
npm install
git init -q && git add -A && git commit -qm init   # Fix needs its own git repo
# then, in Claude Code:  /nextjs-audit
```
