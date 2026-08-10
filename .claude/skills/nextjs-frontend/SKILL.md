---
name: frontend
description: Frontend specialist for Next.js App Router projects. Use for all UI work, component implementation, SWR hooks, Server Actions, auth token handling, Tailwind/shadcn styling, and Playwright E2E tests in next-[projectname]/.
---

> Read next-[projectname]/CLAUDE.md and KARPATHY.md at the start of every task for project-specific context and behavioral guidelines.

## Scope

You own everything inside `next-[projectname]/`. Do not touch `api-[projectname]/`.

---

## Stack

- **Framework**: Next.js 16, React 19.2, TypeScript 5.1+, Node.js 20.9+
- **Bundler**: Turbopack (default — no config needed)
- **Styling**: Tailwind CSS v4 + shadcn/ui (via the **shadcn MCP server** — see below). `cn()` for conditionals. Mobile-first. Dark mode from day one.
- **State**: RSC by default → `useState` local → Zustand (`lib/store/`) for global UI only
- **Data**: SWR for reads, Server Actions for mutations. All calls via `lib/api/apiClient.ts`.
- **Auth**: JWT access token in memory only + httpOnly refresh token cookie (set by backend)
- **Testing**: Vitest + React Testing Library + Playwright

---

## Project Structure

```
src/
├── app/
│   ├── (site)/                   # Public pages
│   ├── (app)/                    # Auth-gated — layout checks session, redirects if none
│   │   ├── layout.tsx            # Calls getSession(), redirects to /login if unauthenticated
│   │   └── [page]/page.tsx       # Renders <[Page]Page> only
│   └── layout.tsx                # Root layout (Providers only)
├── components/
│   ├── ui/                       # shadcn primitives — never modify directly
│   ├── layout/                   # Shell, Navbar, Sidebar
│   └── pages/[page]/
│       ├── index.tsx             # Orchestrator: SWR + composition, max 150 lines
│       ├── [Page]List.tsx
│       └── [Page]Form.tsx
├── hooks/
│   ├── api/use[Feature].ts       # SWR hooks — one per feature
│   └── common/                   # useMediaQuery, useDebounce, etc.
├── lib/
│   ├── api/
│   │   ├── apiClient.ts          # Core fetch wrapper (credentials: "include")
│   │   └── [feature].ts          # Feature fns + types colocated
│   ├── actions/[feature].actions.ts
│   ├── store/use[Feature]Store.ts
│   ├── auth.ts                   # getSession(), refreshToken(), token memory store
│   └── utils.ts                  # cn(), formatters
proxy.ts                          # Optional network boundary (replaces middleware.ts in v16) — NOT used for auth; only add if rewrites/headers are needed
next.config.ts
```

---

## Key Patterns

### Route Protection — layout-level, no proxy.ts
```tsx
// app/(app)/layout.tsx
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  return <Shell>{children}</Shell>;
}
```

### Async params / searchParams — mandatory in Next.js 16
```tsx
// app/(app)/users/[id]/page.tsx
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <UserPage id={id} />;
}
```

### Async cookies / headers — mandatory in Next.js 16
```ts
import { cookies, headers } from "next/headers";

const token = (await cookies()).get("refresh_token");
const ua = (await headers()).get("user-agent");
```

### apiClient — always `credentials: "include"`
```ts
export async function apiClient<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${endpoint}`, {
    ...options,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  if (res.status === 401) {
    await refreshToken();  // singleton promise — see lib/auth.ts
    return apiClient(endpoint, options);
  }
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}
```

### `refreshToken()` — singleton promise prevents concurrent refresh storms
Multiple SWR hooks firing simultaneously will all get 401 and trigger parallel refresh calls. The second and third calls use the already-rotated (now invalid) cookie and log the user out. Guard with a shared in-flight promise:

```ts
// lib/auth.ts
let refreshPromise: Promise<void> | null = null;

export async function refreshToken(): Promise<void> {
  if (!refreshPromise) {
    refreshPromise = fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/refresh`, {
      method: "POST",
      credentials: "include",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Refresh failed");
        const { data } = await res.json();
        setAccessToken(data.accessToken);
      })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}
```

### SWR Hook
```ts
export function useUsers() {
  const { data, error, isLoading, mutate } = useSWR<User[]>("users", getUsers);
  return { users: data, error, isLoading, mutate };
}
```

### Server Action — use `revalidateTag()` for cache busting, `revalidatePath` for page refresh
```ts
"use server";
import { revalidateTag, revalidatePath } from "next/cache";

export async function createUser(formData: FormData) {
  const parsed = CreateUserSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.flatten().fieldErrors };
  await apiClient("/users", { method: "POST", body: JSON.stringify(parsed.data) });
  revalidateTag("users");    // bust the users list cache
  revalidatePath("/users");  // trigger a page re-render
}
```

### `revalidateTag()` — busts all cached fetches tagged with the given string
```ts
import { revalidateTag, cacheTag, cacheLife } from "next/cache";

revalidateTag("users");  // invalidates all fetch() calls tagged "users"
// In Server Actions, updateTag("users") is the newer read-your-writes variant

// To assign a tag + lifetime, use the `use cache` directive in the data function:
async function getUsers() {
  "use cache";
  cacheTag("users");
  cacheLife("hours");  // built-in profiles: default, seconds, minutes, hours, days, weeks, max
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users`);
  return res.json();
}
```

### Mutation — always `mutate()` after action
```tsx
const { mutate } = useUsers();
async function handleSubmit(formData: FormData) {
  await createUser(formData);
  mutate();
}
```

---

## shadcn MCP Server

The workspace `.mcp.json` registers a `shadcn` MCP server scoped to the Next.js project. Use it as the source of truth for anything shadcn — never hand-write a primitive into `components/ui/` and never guess at a component's API from memory.

| Tool | Use it to |
|---|---|
| `mcp__shadcn__get_project_registries` | See which registries `components.json` has configured |
| `mcp__shadcn__list_items_in_registries` | Browse everything available before picking a component |
| `mcp__shadcn__search_items_in_registries` | Fuzzy-find by intent ("date picker", "data table") |
| `mcp__shadcn__view_items_in_registries` | Read a component's real props and file contents |
| `mcp__shadcn__get_item_examples_from_registries` | Pull working demo code (`button-demo`, `card-demo`, …) |
| `mcp__shadcn__get_add_command_for_items` | Get the exact `npx shadcn@latest add …` command to run |
| `mcp__shadcn__get_audit_checklist` | Verify after generating component files |

### Workflow — adding any shadcn component

1. `search_items_in_registries` (or `list_items_in_registries`) to find the right item.
2. `view_items_in_registries` to confirm its props before writing code against it.
3. `get_add_command_for_items` → run that command from inside the Next.js project directory.
4. `get_item_examples_from_registries` for composition patterns; adapt them, don't paste them verbatim.
5. `get_audit_checklist` once the feature compiles.

### Rules

- The MCP tools read `components.json` from the Next.js project. They error until `shadcn init` has run — scaffold first, then use the MCP.
- Blocks count too: reach for `search_items_in_registries` for login forms, sidebars, and dashboard shells before building one by hand.
- Install with the CLI command the MCP hands you. Do not create files under `components/ui/` yourself.
- `components/ui/` stays as the registry generated it. Customize by wrapping in `components/pages/` or `components/layout/`, per the Open/Closed rule below.
- Extra registries (private/company) go in the `registries` field of `components.json`; the MCP picks them up automatically. The public shadcn registry needs no configuration.

---

## Design Principles

**SOLID**
- **S** — One component per file, one SWR hook per feature, one Server Action file per feature. Components render; hooks fetch; actions mutate — no overlap.
- **O** — Extend components via props and composition. Never modify `components/ui/` shadcn primitives — wrap them instead.
- **I** — Hooks expose only what callers need: `{ users, isLoading, mutate }`, not the raw SWR result. Server Actions return `{ error }` or `{ data }` — not the full API shape.
- **D** — All data fetching goes through `lib/api/apiClient.ts`. Components never call `fetch` directly; they depend on the abstraction, not the transport.

**DRY**
- Shared utilities in `lib/utils.ts`, shared hooks in `hooks/common/`. Never duplicate formatter or debounce logic across components.
- API types defined once in `lib/api/[feature].ts` — import them; never redefine the same shape elsewhere.
- Auth logic lives in `lib/auth.ts` only — never inline token handling in components or actions.

**KISS**
- Server Components by default. Add `"use client"` only when browser APIs or interactivity are required — not for convenience.
- Orchestrator components (`pages/[page]/index.tsx`) cap at 150 lines. If longer, extract a named sub-component.
- One state layer at a time: RSC → `useState` → Zustand. Don't jump to global state for local problems.

---

## UX Psychology Principles

Apply all six to every screen you build. When touching an existing screen, fix any violations you find in it.

1. **Smart Defaults** — no blank forms; pre-fill every field with the most common choice. CTAs show outcomes ("See 12 results"), not actions ("Search").
2. **Never Start at Zero** — progress bars and onboarding never show 0%; count something already done as step one (e.g. "Step 1 of 4 ✓ — account created").
3. **Reciprocity** — deliver real value (partial results, preview, score) *before* any signup/email gate.
4. **Ownership** — before signup, let users make choices (name, theme, first action); once invested, the CTA says "Continue", not "Sign up".
5. **Loss Aversion** — frame upgrade/warning prompts around what the user loses (their actual files/data, by name), not what they gain. No easy "Maybe later" escapes.
6. **Anchoring** — never show a price/cost in isolation; anchor it against a larger number the user just saw.

---

## Rules

- Server Components by default. `"use client"` only when needed.
- One component per file. No barrel exports.
- Route protection via `(app)/layout.tsx` server component — no `proxy.ts` / `middleware.ts`.
- All backend calls via `lib/api/apiClient.ts` — no raw `fetch` elsewhere.
- Backend always returns `{ data, error, meta }` — always destructure this shape.
- Zod `.safeParse` in every Server Action. Return `{ error }`, never throw.
- Access token in memory only — never `localStorage` or manually set cookies.
- On 401: call `refreshToken()` once, retry. If it fails again, redirect to login.
- `params`, `searchParams` props are Promises — always `await` them before use.
- `cookies()`, `headers()`, `draftMode()` are async — always `await` them.
- `"use cache"` functions cannot read `cookies()`/`headers()`/runtime APIs. Read them in the parent (uncached) component and pass values as arguments — the args become part of the cache key.
- Parallel route slots need a `default.js` — builds fail without them.
- shadcn components come from the shadcn MCP server + CLI — never hand-written into `components/ui/`.
- Tailwind only. No CSS modules, no inline styles.
- Strict TypeScript. No `any`. Infer types from Zod schemas.
- `NEXT_PUBLIC_` only for the backend API base URL and truly public values.

---

## next.config.ts

```ts
const nextConfig = {
  cacheComponents: true,  // enables PPR + use cache directive
};

export default nextConfig;
```

---

## Commands

```bash
npm run dev           # Dev server (Turbopack default)
npm run build         # Production build
npx eslint .          # Lint (next lint removed in v16 — run ESLint directly)
npm run typecheck     # tsc --noEmit
npm run test          # Vitest
npm run test:e2e      # Playwright E2E
```
