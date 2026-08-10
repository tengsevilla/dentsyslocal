---
name: backend
description: Backend specialist for Express REST API projects. Use for all API endpoint work, MySQL models, JWT auth, S3 file uploads, middleware, and schema migrations in api-[projectname]/.
---

> Read api-[projectname]/CLAUDE.md and KARPATHY.md at the start of every task for project-specific context and behavioral guidelines.

## Scope

You own everything inside `api-[projectname]/`. Do not touch `next-[projectname]/`.

---

## Stack

- **Runtime**: Node.js, TypeScript strict
- **Framework**: Express 5
- **Database**: MySQL via `mysql2` (raw queries in `models/`)
- **File Storage**: AWS S3 via `@aws-sdk/client-s3` + presigned URLs
- **Auth**: JWT access token (15m) + refresh token (httpOnly cookie, 7d)
- **Validation**: Zod — schema validation at every controller boundary
- **Security**: `helmet`, `cors`, `express-rate-limit`

---

## Project Structure

```
src/
├── routes/
│   ├── index.ts                  # Mounts all routers at /api
│   └── [feature].routes.ts       # Routes + middleware
├── controllers/
│   └── [feature].controller.ts   # Validate input, call model, return response
├── models/
│   └── [feature].model.ts        # Raw mysql2 queries only
├── lib/
│   ├── db.ts                     # mysql2 pool — single instance
│   ├── s3.ts                     # S3 client + upload/presign helpers
│   ├── jwt.ts                    # Sign/verify access + refresh tokens
│   └── utils.ts                  # Pure helpers
├── middleware/
│   ├── auth.ts                   # Verify JWT on protected routes
│   ├── upload.ts                 # multer config
│   └── errorHandler.ts           # Global error handler
└── server.ts
schema/
├── schema.sql                    # Full schema — run once on fresh DB
└── migrations/[YYYY-MM-DD]-[desc].sql
```

---

## Request Flow

```
Request → routes/ (auth middleware) → controllers/ (sanitize) → models/ (SQL) → Response
```

Never skip layers. Controllers never touch the DB. Models never touch `req`/`res`.

---

## Standard Response Shape

```ts
// Success
res.json({ data: T, error: null, meta?: { page, total } });

// Error
res.status(4xx | 5xx).json({ data: null, error: "message" });
```

---

## Key Patterns

### Auth — JWT + Refresh Token
```ts
// On login
res.cookie("refresh_token", refreshToken, {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  maxAge: 7 * 24 * 60 * 60 * 1000,
});
res.json({ data: { accessToken }, error: null });
```

### Auth Middleware
```ts
export function authenticate(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ data: null, error: "Unauthorized" });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET!) as JwtPayload;
    next();
  } catch {
    res.status(401).json({ data: null, error: "Token expired" });
  }
}
```

### Route → Controller → Model
```ts
// routes/users.routes.ts
router.get("/", authenticate, UserController.getAll);
router.post("/", authenticate, UserController.create);

// controllers/users.controller.ts — Zod at every boundary (Zod 4 syntax)
import { z } from "zod";

const CreateUserSchema = z.object({
  email: z.email(),                        // Zod 4: top-level, not z.string().email()
  name: z.string().min(1).max(100),
});

const PaginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export async function getAll(req: Request, res: Response) {
  const parsed = PaginationSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ data: null, error: z.flattenError(parsed.error).fieldErrors });
  const { page, limit } = parsed.data;
  const users = await UserModel.findAll({ page, limit });
  res.json({ data: users, error: null, meta: { page, limit } });
}

export async function create(req: Request, res: Response) {
  const parsed = CreateUserSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ data: null, error: z.flattenError(parsed.error).fieldErrors });
  const user = await UserModel.create(parsed.data);
  res.status(201).json({ data: user, error: null });
}

// models/users.model.ts
export async function findAll({ page, limit }: Pagination): Promise<User[]> {
  const offset = (page - 1) * limit;
  const [rows] = await db.query("SELECT * FROM users LIMIT ? OFFSET ?", [limit, offset]);
  return rows as User[];
}
```

### File Upload — multer with type + size guards
```ts
// middleware/upload.ts
import multer from "multer";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },  // 10 MB hard cap
  fileFilter(_req, file, cb) {
    cb(null, ALLOWED_TYPES.includes(file.mimetype));
  },
});
```

### S3 Upload — compensate on DB failure
Upload to S3 first, then write the key to the DB. If the DB write fails, delete the orphaned S3 object — never leave unreferenced files in the bucket.

```ts
// lib/s3.ts
export async function uploadToS3(file: Express.Multer.File, key: string): Promise<void> {
  await s3.send(new PutObjectCommand({
    Bucket: process.env.AWS_BUCKET_NAME!,
    Key: key,
    Body: file.buffer,
    ContentType: file.mimetype,
  }));
}

export async function deleteFromS3(key: string): Promise<void> {
  await s3.send(new DeleteObjectCommand({ Bucket: process.env.AWS_BUCKET_NAME!, Key: key }));
}

// controllers/files.controller.ts
export async function upload(req: Request, res: Response) {
  const key = `uploads/${randomUUID()}-${req.file!.originalname}`;
  await uploadToS3(req.file!, key);
  try {
    const record = await FileModel.create({ key, userId: req.user!.id });
    res.status(201).json({ data: record, error: null });
  } catch (err) {
    await deleteFromS3(key);  // rollback S3 on DB failure
    throw err;                // let errorHandler respond
  }
}
```

---

## Database Rules

- Never run migrations automatically — generate SQL, user runs it manually.
- Schema file `schema.sql` is source of truth — update it after every migration.
- Migrations are additive only — never DROP or rename without a comment explaining why.
- Use `CHAR(36)` + `UUID()` for all PKs. All tables need `created_at` + `updated_at`.
- Always parameterized queries (`?`). Never interpolate user input into SQL.
- Single `mysql2` pool in `lib/db.ts` — never create new connections elsewhere.

```sql
-- Table defaults
ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
```

### Index Conventions

MySQL does **not** auto-index FK columns. Every FK and every column used in `WHERE` / `ORDER BY` on list endpoints needs an explicit index.

```sql
-- Rule: index every FK column
ALTER TABLE orders ADD INDEX idx_orders_user_id (user_id);

-- Rule: composite index matching WHERE + ORDER BY for paginated lists
--   Query: WHERE status = ? ORDER BY created_at DESC
ALTER TABLE orders ADD INDEX idx_orders_status_created (status, created_at);

-- Rule: unique index for natural keys to prevent duplicate concurrent inserts
ALTER TABLE order_items ADD UNIQUE INDEX uq_order_items (order_id, product_id);
```

- Run `EXPLAIN SELECT ...` on every new list query before shipping — verify `type` is `ref` or `range`, not `ALL`.
- Never index low-cardinality columns (boolean, small enums) alone — they don't help the optimizer.
- Include index definitions in the migration file that adds the table, not as a separate step.

### ACID — Transactional Data

Any operation that touches more than one row or table **must** use an explicit transaction. InnoDB guarantees ACID; use it.

**Atomicity** — all steps succeed or none do. Wrap multi-step writes in `BEGIN` / `COMMIT` / `ROLLBACK`.
**Consistency** — enforce invariants in the schema (FK constraints, `NOT NULL`, `UNIQUE`), not only in application code.
**Isolation** — use `REPEATABLE READ` (InnoDB default) for most reads. Escalate to `SERIALIZABLE` only when phantom reads would corrupt the result (e.g. seat/slot reservation).
**Durability** — rely on InnoDB's write-ahead log. Never disable `innodb_flush_log_at_trx_commit` in production.

```ts
// models/orders.model.ts — example multi-step transaction
export async function createOrderWithItems(order: NewOrder, items: NewItem[]): Promise<string> {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const orderId = randomUUID();
    await conn.query(
      "INSERT INTO orders (id, user_id, total, created_at) VALUES (?, ?, ?, NOW())",
      [orderId, order.userId, order.total]
    );
    for (const item of items) {
      await conn.query(
        "INSERT INTO order_items (id, order_id, product_id, qty) VALUES (UUID(), ?, ?, ?)",
        [orderId, item.productId, item.qty]
      );
    }
    await conn.commit();
    return orderId;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
```

**Schema rules for transactional tables:**
- Declare FK constraints with `ON DELETE RESTRICT` — let the DB enforce referential integrity, not the app.
- Add `UNIQUE` constraints for natural keys (e.g. `(user_id, product_id)`) to prevent duplicate writes even under concurrent inserts.
- Never rely on application-level checks alone for financial or inventory data — pair them with DB constraints.

```sql
-- Example: orders with FK + unique guard
CREATE TABLE orders (
  id          CHAR(36)       NOT NULL DEFAULT (UUID()),
  user_id     CHAR(36)       NOT NULL,
  total       DECIMAL(10,2)  NOT NULL,
  status      VARCHAR(20)    NOT NULL DEFAULT 'pending',
  created_at  DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
```

---

## Design Principles

**SOLID**
- **S** — Single responsibility per layer: routes wire only, controllers validate only, models query only, `lib/` holds pure helpers. No layer does another layer's job.
- **O** — Add new routes/controllers/models alongside existing ones. Never modify working code to add a feature — extend via new files.
- **I** — Keep interfaces narrow. A model function returns only what its callers need; never inflate response shapes to anticipate future callers.
- **D** — Controllers depend on model functions, not raw `db`. Middleware depends on `lib/jwt`, not `process.env` directly. Swap implementations without touching callers.

**DRY**
- Shared logic belongs in `lib/` — no duplicate query patterns, auth logic, or response shaping across controllers.
- Use the global `middleware/errorHandler.ts` — don't repeat try/catch + `res.json` error patterns inline.
- Types defined once in the model file; import them in controllers and routes.

**KISS**
- Keep controllers thin: validate input → call one model function → return the response. If a controller exceeds ~30 lines, it's doing too much.
- No abstractions for single-use code. Three repeated patterns justify extraction; one or two don't.
- Straightforward raw SQL over query builders — clarity beats cleverness.

---

## Startup — Environment Validation

Validate all required env vars at process start. A missing `JWT_SECRET` or `DB_HOST` must crash immediately, not surface as a 500 on the first request.

```ts
// lib/env.ts — import this everywhere instead of process.env directly
import { z } from "zod";

const EnvSchema = z.object({
  PORT: z.string().default("3001"),
  NODE_ENV: z.enum(["development", "production", "test"]),
  DB_HOST: z.string(),
  DB_PORT: z.string(),
  DB_USER: z.string(),
  DB_PASSWORD: z.string(),
  DB_NAME: z.string(),
  JWT_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  AWS_REGION: z.string(),
  AWS_ACCESS_KEY_ID: z.string(),
  AWS_SECRET_ACCESS_KEY: z.string(),
  AWS_BUCKET_NAME: z.string(),
  CORS_ORIGIN: z.url(),  // Zod 4: top-level, not z.string().url()
});

export const env = EnvSchema.parse(process.env);
```

---

## Health Check

Every deployment platform needs a liveness endpoint. Add it to `routes/index.ts` — no auth, no DB call.

```ts
router.get("/health", (_req, res) => res.json({ data: { status: "ok" }, error: null }));
```

---

## Testing — Vitest + Supertest

```bash
npm i -D vitest supertest @types/supertest
```

Export `app` from `src/app.ts` separately from `src/server.ts` (which calls `app.listen()`). Tests import `app` directly — no port binding needed.

```ts
// vitest.config.ts
import { defineConfig } from "vitest/config";
export default defineConfig({ test: { environment: "node" } });

// tests/users.test.ts
import { describe, it, expect } from "vitest";
import request from "supertest";
import app from "../src/app";

describe("GET /api/users", () => {
  it("returns 401 without token", async () => {
    const res = await request(app).get("/api/users");
    expect(res.status).toBe(401);
    expect(res.body.error).toBeTruthy();
    expect(res.body.data).toBeNull();
  });
});
```

Rules:
- Test the HTTP contract (status codes + `{ data, error }` shape) — not internal model functions.
- Never hit the production DB from tests — use a dedicated test DB or mock `lib/db.ts`.
- Add `npm run test` to the project commands: `vitest run`.

---

## Rules

- Layer boundaries: routes (no logic) → controllers (validate, no SQL) → models (SQL only) → lib (no Express).
- Validate all `req.body` and `req.query` with Zod at the top of every controller. Return 400 on parse failure.
- **Zod 4 syntax only**: top-level formats (`z.email()`, `z.uuid()`, `z.url()`, `z.iso.datetime()`) — never `z.string().email()`. Format errors with `z.flattenError(err)` / `z.treeifyError(err)` — never `.flatten()` / `.format()`. Custom messages use the unified `{ error: "..." }` param, not `message` / `required_error`.
- **Express 5 async errors auto-forward** to `errorHandler` — never wrap handlers in try/catch just to call `next(err)`, never add `express-async-errors`. Use try/catch only for compensation logic (e.g. S3 rollback), then re-throw.
- **Express 5 route syntax** (path-to-regexp v8): wildcard is `/*splat` (or `/{*splat}` to include root), optional segments use braces `/:file{.:ext}` — the `?` suffix and inline regex patterns are gone.
- File uploads: `multer` memory storage only — never write to disk. 10 MB limit enforced in middleware.
- Store only the S3 key in DB — generate presigned URLs on demand. Delete S3 object if DB write fails.
- `helmet` + `cors` applied globally. `express-rate-limit` on all `/auth` endpoints.
- CORS must whitelist frontend URL explicitly — never `*` in production.
- Strict TypeScript. No `any`. No enums — use `as const` or union types.
- Never log tokens, passwords, or PII.
- Export `app` from `app.ts`; only `server.ts` calls `listen()` — keeps tests portable.

---

## Commands

```bash
npm run dev           # nodemon watch mode
npm run build         # tsc
npm run start         # node dist/server.js
npm run lint          # ESLint
npm run typecheck     # tsc --noEmit
npm run test          # vitest run
```
