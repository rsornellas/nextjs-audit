# Next.js audit checklist (App Router)

A guide, not a form to fill in. An item becomes an issue only with evidence in the code.
React Doctor already covers plain React (hooks, memoization, JSX a11y) — don't duplicate it.

Categories (use these values for `category`): `actions`, `data`, `rsc`, `cache`,
`security`, `seo`, `performance`, `react`, `dx`.

Check the installed Next.js version before recommending version-specific APIs.

---

## actions — Server Actions, Zod and DTOs

Every Server Action is a public POST endpoint. Treat it like an API route.

**Input validation**
- Every action validates its input on the server with a schema (Zod or equivalent) before
  using it. TypeScript types are not validation: `FormData` and arguments come from the client
  with no guarantees.
- Use `safeParse` and return structured field errors instead of a throwing `parse`.
- Schemas live in a shared place (e.g. `lib/validations/` or next to the feature) and are
  reused by the client form when there's client-side validation — one source of truth.
- `z.coerce` / transforms for `FormData` input (everything arrives as a string).
- Explicit bounds: `.max()` on strings, `.int().positive()` on ids, `z.enum` for enums.
  Without them the action accepts arbitrarily large payloads.
- Ids coming from the client (`postId`, `userId`) are validated AND checked against the
  signed-in user (see authorization).

**Authentication and authorization**
- Every action that reads or changes a user's data checks the session INSIDE the action.
  Middleware or a check in the layout/page does not protect the action: it can be called directly.
- Per-resource authorization: may this user touch THIS record? (`where: { id, ownerId }`).
- Centralized checks (e.g. `requireUser()`, `can(user, "post:update", post)`) instead of
  hand-written copies.

**Return values and errors**
- Stable, typed return shape, e.g.
  `{ ok: true, data } | { ok: false, error: string, fieldErrors?: Record<string, string[]> }`.
- Never leak internal errors (stack traces, Prisma/SQL errors) to the client.
- Wired to `useActionState` / `useFormStatus` for pending state and errors.
- After a mutation: the right `revalidatePath` / `revalidateTag` (or the version's equivalent),
  or a `redirect`. A mutation without revalidation means stale UI.

**Organization**
- Actions in files with `"use server"` at the top (e.g. one `actions.ts` per feature), not
  inline actions scattered through large components.
- Thin actions: validate → authorize → call the data layer → revalidate. Business rules and
  database access don't live inside the action.

**DTOs and the data access layer (DAL)**
- Data access is centralized in a layer (`lib/data/`, `server/`, `dal/`) marked with
  `import "server-only"`, so it can't be imported into a Client Component by accident.
- The DAL returns DTOs: objects with only the fields the UI needs, never the full ORM model.
  E.g. `toUserDTO(user)` returns `{ id, name, avatarUrl }` and drops `passwordHash`, `email`,
  tokens, internal flags.
- Props passed from a Server Component to a Client Component are DTOs. Passing a whole Prisma
  object as a prop serializes EVERY field into the HTML/RSC payload — a leak.
- The DAL performs authorization close to the data (defense in depth).
- Explicit DTO types (`type PostDTO = ...` or `z.infer` of an output schema), not
  `Awaited<ReturnType<typeof prisma.post.findMany>>` crossing the boundary.
- Optional, where supported: React taint APIs (`experimental_taintObjectReference`,
  `experimental_taintUniqueValue`) for objects and secrets that must never reach the client.

**A well-written issue**
> `critical` · actions · `app/posts/actions.ts:12` — `deletePost(id)` checks neither the
> session nor post ownership. Anyone can call the action with any id and delete other people's
> posts. Fix: validate `id` with Zod, call `requireUser()`, delete with
> `where: { id, authorId: user.id }`, return a typed `{ ok }`, and `revalidatePath("/posts")`.

---

## data — Data fetching

- Request waterfalls: independent sequential `await`s in Server Components → `Promise.all`, or
  sibling components with their own `Suspense`.
- Client-side fetching (`useEffect` + `fetch`) of data a Server Component could provide.
- The same query called from several components without `React.cache` / dedupe.
- Route Handlers (`app/api/...`) used only so the app's own frontend can fetch data — usually
  the Server Component can read it directly.
- N+1 ORM queries inside render loops.

## rsc — Server/Client boundary

- `"use client"` too high in the tree (layout, whole page) because of one button or small
  piece of state → extract the interactive part into a leaf component.
- Client Components importing heavy or server-only modules (ORM, SDKs with secrets, `fs`).
- Non-serializable or oversized props crossing the boundary.
- Context providers wrapping the whole app without need.
- Missing `server-only` / `client-only` on sensitive modules.

## cache — Caching and rendering

- Routes that should be static becoming dynamic by accident (`cookies()`, `headers()`,
  `searchParams` read in the root layout, a global `no-store`).
- Caching strategy that doesn't match the installed version's defaults (fetch caching changed
  across major versions; newer versions add `"use cache"` / Cache Components). Check first.
- Mutations without matching invalidation (see actions).
- Missing `generateStaticParams` on dynamic routes with a known set of pages.
- Missing `loading.tsx` / `Suspense` on slow routes; missing `error.tsx` and `not-found.tsx`.

## security — Security

- Secrets with a `NEXT_PUBLIC_` prefix or read in Client Components.
- Environment variables not validated at startup (e.g. a Zod schema for `process.env`).
- `dangerouslySetInnerHTML` with unsanitized content.
- Middleware as the only authentication barrier.
- Route Handlers without auth/validation (same rules as actions).
- Missing security headers (CSP, HSTS, X-Content-Type-Options) in `next.config` or middleware.
- `images.remotePatterns` allowing any host (`**`).
- Next/React version with a known vulnerability — check the advisories for the installed
  version before claiming it.

## seo — SEO

- Indexable pages without `metadata` / `generateMetadata` (title, description).
- Missing `metadataBase` in the root layout (relative OG URLs break).
- Open Graph / Twitter without an image; no `opengraph-image`.
- Missing or stale `app/sitemap.ts` and `app/robots.ts`.
- `robots: { index: false }` or `noindex` leaking into production.
- Missing canonical on pages with query params or duplicate content.
- Missing JSON-LD where it fits (product, article, organization, FAQ), or JSON-LD injected
  only on the client.
- Main content rendered only on the client.
- Broken heading hierarchy (several `h1`s, skipped levels) on key pages.

## performance — Performance

- `<img>` instead of `next/image`; above-the-fold images without `priority`; no `sizes`.
- Fonts not using `next/font`.
- Third-party scripts without `next/script` and a suitable strategy.
- Heavy libraries in the initial bundle that could use `next/dynamic`.
- Barrel files (`index.ts` re-exporting everything) pulling in unneeded code.
- Whole libraries imported for one function (lodash, icon packs, date libraries).

## react — React (only what React Doctor missed)

- Derived state stored in `useState` and synced with `useEffect`.
- Hand-rolled controlled forms where `action` + `useActionState` would do.
- Unneeded `useMemo` / `useCallback` (with React Compiler on, almost always unneeded), or
  missing ones where there's a proven cost.

## dx — Maintainability and consistency

- Inconsistent folder structure across features.
- `any` at boundaries (actions, DAL, page props).
- Lint or TypeScript `strict` disabled.
- Badly outdated dependencies (especially `next` and `react`).
