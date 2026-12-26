# Part B: Database, Sign-up and Login Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the service a database in which one customer can never reach another's data, and let people sign up with an invite code and log in with LINE.

**Architecture:** One Postgres schema in TypeScript (`src/db/schema.ts`) with SQL migrations kept in Git. Rules that must never break live in the database itself: exact money, no duplicates, no references across businesses. All queries run inside `withScope(...)`, a transaction that tells Postgres who is asking, and Row Level Security filters every table by that. LINE only proves who someone is; our own signed cookie keeps them logged in.

**Tech Stack:** Postgres (Supabase, Singapore), Drizzle ORM 0.45, drizzle-kit 0.31, postgres.js 4.3, PGlite 0.6 for tests and local work, jose 6.3, @line/liff 2.32, Next.js 16.5, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-24-receipt-line-design.md` (sections 3, 11, 14, 15, 16, 17, 20)

## Global Constraints

- Money: `numeric(16,2)` in the database, integer satang in code, never a fractional number.
- Dates of bills are plain dates in the Common Era. Moments in time are `timestamptz`.
- Every table that holds customer data carries `business_id`. References between such tables include `business_id`, so a row can never point into another business.
- A user's request never uses a database login that can skip Row Level Security. That login (`DATABASE_ADMIN_URL`) is for migrations only and is never set on Vercel.
- Never trust a LINE user ID sent by a browser. Only an ID token checked with LINE counts.
- Phase 1: one person has one business, and the only role is `owner`.
- Secrets live in `.env.local`, Vercel settings or GitHub secrets. The owner enters them. Never print them.
- Logs carry no names, tax IDs or bill content.
- Read `node_modules/next/dist/docs/` before writing Next.js code: `middleware` is now `proxy`, and with Cache Components `cookies()` must be read inside `<Suspense>`.
- Applied migrations are never edited. A change is a new migration.
- PGlite is Postgres 19 and Supabase can be older: use nothing newer than Postgres 15.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. **One message with two items** (`กาแฟ 65 + แท็กซี่ 200`) must give two entries, and the same message delivered twice must still give two, not four. Pinned in Task 1.
2. **A misread total of 13 digits** must be stored and flagged, not crash the job and lose the bill. Pinned in Task 1.
3. **A forgotten scope**: a query outside `withScope` must return nothing, not everything. Pinned in Task 2.
4. **Double tap on "sign up"**: one business and one used code, with no error for the customer. Pinned in Task 4.
5. **An expired LINE token** (LIFF page left open overnight): log in again by itself, no dead end. Pinned in Task 3.

## File Structure

| File | Responsibility |
|---|---|
| `src/db/schema.ts` | All tables, enums, constraints and indexes |
| `src/db/satang.ts` | Column type: `numeric(16,2)` ↔ integer satang |
| `src/db/migrations/` | Generated SQL, in order, never edited after use |
| `drizzle.config.ts` | Settings for generating and applying migrations |
| `scripts/db/dev.ts` | Local database for development, no Docker and no account |
| `tests/helpers/db.ts` | A fresh in-memory database per test file, and small row builders |
| `src/db/client.ts` | The one connection of the running app |
| `src/db/scope.ts` | `withScope`: transaction, role and "who is asking" |
| `src/auth/line.ts` | Talks to LINE: authorize address, code exchange, token check |
| `src/auth/session.ts` | Our own signed cookie |
| `src/auth/actor.ts` | From the cookie to a checked user and business |
| `src/app/api/auth/…` | Login, callback, LIFF and logout routes |
| `src/accounts/sign-up.ts`, `invites.ts`, `default-categories.ts` | Creating an account and using a code |
| `src/app/(auth)/…` | Login, sign-up and waiting-list pages |
| `.github/workflows/ci.yml` | Tests, then migration, then deployment |

---

### Task 1: Tables (B1)

**Files:**
- Create: `src/db/schema.ts`, `src/db/satang.ts`, `src/db/migrations/`, `drizzle.config.ts`, `scripts/db/dev.ts`, `tests/helpers/db.ts`
- Modify: `package.json`, `.env.example`
- Test: `src/db/schema.test.ts`

**Interfaces:**
- Consumes: `Satang`, `formatBaht` from `@/lib/money`; `RawBillSchema` from `@/bill/types`; `CheckedBill`, `Direction`, `BillStatus`, `Doubt` from `@/bill/check-bill`
- Produces: one export per table (`users`, `userIdentities`, `invites`, `businesses`, `memberships`, `categories`, `files`, `transactions`, `channelMessages`, `inboundEvents`, `aiUsage`, `auditLog`, `consents`); `satang(name?)`; `createTestDb(): Promise<TestDb>`; scripts `db:generate`, `db:migrate`, `db:dev`

**Tables.** `id` is `uuid` with `gen_random_uuid()` and `created_at` is `timestamptz default now()` unless stated. "→ x cascade" means the row goes when x goes.

| Table | Columns | Rules |
|---|---|---|
| `users` | `name`, `status` (active, suspended) | |
| `user_identities` | `user_id` → users cascade, `channel`, `external_id` | key (`channel`, `external_id`); channel is not `web` |
| `businesses` | `name`, `type`, `vat_registered`, `tax_id`, `monthly_quota` default 100, `status` | tax ID is 13 digits or null; quota ≥ 0 |
| `memberships` | `business_id` → cascade, `user_id` → cascade, `role` (owner) | key (business, user); `user_id` unique (phase 1) |
| `invites` | `code`, `name`, `contact`, `user_id` → cascade, `business_id` → set null, `used_at` | `code`, `user_id`, `business_id` each unique; used only with a code, tied to a business only when used. No code = waiting list, code without `used_at` = open |
| `categories` | `business_id` → cascade, `direction`, `name`, `position` | (business, direction, name) unique |
| `files` | `business_id` → cascade, `storage_path`, `sha256`, `media_type`, `size_bytes` | path unique; index (business, sha256) |
| `transactions` | every field of `CheckedBill` under the same name, with `category_id` for `category`; `kind` null when typed by hand; `paid` default true; `file_id`; `source_channel`, `source_message_id`, `source_item` default 0; `created_by` → users set null; `updated_at`; `deleted_at` | `business_id` → cascade; (business, direction, category) → categories; (business, file) → files; (business, channel, message, item) unique; status is `incomplete` exactly when `total` is null |
| `channel_messages` | `channel`, `external_id`, `business_id`, `transaction_id` | key (channel, external ID); (business, transaction) → transactions cascade |
| `inbound_events` | `channel`, `external_id`, `business_id` null → cascade, `payload` null, `status` (pending, done, failed), `attempts`, `locked_until`, `last_error`, `finished_at` | (channel, external ID) unique; index on pending by age |
| `ai_usage` | `business_id` → set null, `model`, `input_tokens`, `output_tokens`, `cost_usd`, `ms`, `outcome` | cost stays after a customer leaves, without saying whose it was |
| `audit_log` | `business_id` → cascade, `user_id` → set null, `transaction_id`, `action`, `changes` | (business, transaction) → transactions cascade, so old values go with the bill |
| `consents` | `user_id` → cascade, `document` (privacy, terms), `version`, `accepted_at` | key (user, document, version) |

Indexes for reading: transactions by (business, `doc_date`), by (business, `slip_ref`), and by `deleted_at` where set.

- [x] **Step 1: Test helper and failing tests.** `createTestDb()` starts PGlite in memory and applies `src/db/migrations`. Tests in `src/db/schema.test.ts`:

| Test | Asserts |
|---|---|
| a new database has all tables | the 13 names, read from `information_schema` |
| the migrations match the schema | generating a migration now gives no statements |
| money is exact | 128450 is `1284.50` in SQL; `Number.MAX_SAFE_INTEGER` and −5 come back unchanged; 0.5 satang throws |
| a checked bill fits | `checkBill` output for every readable sample bill comes back equal |
| one message, two items | items 0 and 1 are stored, item 0 again is refused; the same message ID in another business is fine |
| nothing points into another business | category, file, card and audit row of business B are refused in business A |
| a category fits its direction | an income category on an expense is refused |
| no total means incomplete | `saved` without a total and `incomplete` with one are refused |
| one LINE account, one person | a second user with the same LINE ID is refused, and so is channel `web` |
| one person, one business | a second membership is refused |
| one code, one business | the same code twice, and a business on two codes, are refused; a used row needs a code |
| one event once | the same event ID twice is refused |
| deleting an entry or a person | an entry deleted for good takes its card and history along; a deleted person leaves the bills they entered |
| deleting a business leaves nothing behind | every table with `business_id` is empty for it; `ai_usage` keeps the cost; the invite stays used |
| customer tables carry the business | only `users`, `user_identities` and `consents` have no `business_id` |

- [x] **Step 2: Run** `npx vitest run src/db`. Expected: FAIL, `@/db/schema` does not exist.
- [x] **Step 3: Write `satang.ts` and `schema.ts`**, then `npm run db:generate -- --name=tables`. Read the SQL.
- [x] **Step 4: Run** `npx vitest run src/db`. Expected: PASS.
- [x] **Step 5: One command for a new database.** `npm run db:dev` creates or updates a database in `private/dev-db` and serves it on `127.0.0.1:54329`. `npm run db:migrate` does the same for the database in `DATABASE_ADMIN_URL`. Prove both: start `db:dev` on an empty folder, connect with postgres.js and count 13 tables; run `db:migrate` against an empty served database, then again. Expected: the second run changes nothing.
- [x] **Step 6: Run** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Commit `feat: add the database tables`.

### Task 2: Two walls between customers (B2)

**Files:**
- Create: `src/db/client.ts`, `src/db/scope.ts`, `scripts/db/serve.ts`, a custom migration for the role and helper functions
- Modify: `src/db/schema.ts` (policies), `tests/helpers/db.ts`
- Test: `src/db/scope.test.ts`, `src/db/client.test.ts` (over real connections)

**Interfaces:**
- Produces: `withScope<T>(db: Db, scope: Scope, run: (tx: Tx) => Promise<T>): Promise<T>`; `type Scope = { userId: string } | { businessId: string }`, widened by later tasks; `getDb(): Db`

**Decisions:**
- Role `app`: may read and write rows, owns nothing, cannot skip RLS. The migration creates it without a password; Task 5 gives it one.
- `withScope` opens a transaction, runs `set local role app`, and sets `app.user_id` or `app.business_id` with `set_config(…, true)`. Both end with the transaction, which is what Supabase's transaction pooler needs.
- For a user, policies ask the database which businesses they belong to (`private.allowed_business_ids()`, `security definer`, empty `search_path`, called as `(select …)` for speed). A bug in our code that passes the wrong business ID still finds nothing. Background jobs have no user and name one business.
- No policy means no access: `anon` and `authenticated`, the roles behind Supabase's public API, get none, and their grants are revoked.
- Later parts widen `Scope` one case at a time, each with its own policies: the event queue in C2 (events only), the service owner in E3 (never `transactions`, `files`, `channel_messages` or `audit_log`).

- [x] **Step 1: Failing tests**, run over every table read from the catalog, so a table added later without a policy fails: RLS is on; as user A, reading, changing, deleting and inserting rows of business B has no effect or is refused; a `{ businessId }` scope sees only that business; without a scope the role `app` sees nothing; settings are gone after the transaction, also after an error; `anon` has no grants.
- [x] **Step 2: Run** `npx vitest run src/db`. Expected: FAIL.
- [x] **Step 3: Policies, migration, `withScope`, `getDb`.** `getDb` uses `DATABASE_URL` with `prepare: false`, and in development falls back to the address of `db:dev`.
- [x] **Step 4: Run** all checks. Commit `feat: keep every customer's data apart in the database`.

### Task 3: Login with LINE (B3)

**Files:**
- Create: `src/auth/line.ts`, `src/auth/session.ts`, `src/auth/actor.ts`, `src/app/api/auth/line/route.ts`, `src/app/api/auth/line/callback/route.ts`, `src/app/api/auth/liff/route.ts`, `src/app/api/auth/logout/route.ts`, `src/app/(auth)/login/page.tsx`, `src/app/(auth)/line/page.tsx`
- Test: beside each file in `src/auth/`, and one per route

**Interfaces:**
- Consumes: `withScope`
- Produces: `verifyLineToken(idToken, options): Promise<{ externalId: string; name: string | null }>`; `createSession(session)`, `readSession()`, `clearSession()`; `getActor(): Promise<{ userId: string; businessId: string; suspended: boolean } | null>`; `Scope` gains `{ identity: { channel; externalId } }`

**Decisions:**
- Computer: LINE Login with `state`, `nonce` and PKCE (`S256`), kept in a signed cookie for 10 minutes. The code is exchanged at `https://api.line.me/oauth2/v2.1/token`.
- Phone: the LIFF page (`/line`) sends `liff.getIDToken()` to our server. An expired one starts the page again once with a fresh token, because LINE does not support its ordinary login inside its app. In an ordinary browser the same link continues with the ordinary login.
- Both end in the same check: `POST https://api.line.me/oauth2/v2.1/verify` with our own channel ID (and the `nonce` on a computer). LINE documents no HTTP status for its errors, so anything but a complete answer counts as a refusal.
- Our cookie: signed with `SESSION_SECRET` (jose, HS256), `httpOnly`, `secure`, `sameSite=lax`, 30 days. It holds our user ID, or the LINE identity for someone who has not signed up yet. Membership and suspension are read from the database on every request.
- `next` after login only accepts a path on our own site.
- `scripts/line/stand-in.ts` answers in LINE's place, as strictly as LINE documents it: for the tests, and for trying the site with `npm run line:dev`. A server never uses it.
- A suspended business or person cannot add entries or files: a policy in the database refuses it, whatever the code does.
- `/app` is where the web app will live. Until part D it only shows the name of the business.
- LINE only opens `https` addresses inside its app, so the live check with real accounts happens in Task 5. Here the tests answer in LINE's place.

- [x] **Step 1: Failing tests:** a bare LINE user ID is refused; a token for another channel, an expired token, a wrong `nonce` and a wrong `state` are refused; a changed cookie is refused; `next=https://evil.example` goes home; a known person reaches their business; an unknown one goes to sign-up; a suspended business can read but not add; logging out ends the session.
- [x] **Step 2: Run** them. Expected: FAIL.
- [x] **Step 3: Implement**, with policies for the identity scope in a new migration.
- [x] **Step 4: Run** all checks. Commit `feat: log in with LINE`.

### Task 4: Sign-up and invite codes (B4)

**Files:**
- Create: `src/accounts/sign-up.ts`, `src/accounts/invites.ts`, `src/accounts/default-categories.ts`, `src/app/(auth)/sign-up/page.tsx` and its action, `src/app/(auth)/waiting/page.tsx`, `scripts/invites.ts`
- Test: beside each file in `src/accounts/`

**Interfaces:**
- Consumes: `withScope`, `requireNewcomer`, `sessionCookie`
- Produces: `signUp(db, identity, form): Promise<SignUpResult>` where a failure is `code_unknown`, `code_used` or `invalid`; `joinWaitingList(db, identity, form)`; `createInvite(db): Promise<string>`; `DEFAULT_CATEGORIES`

**Decisions:**
- Form: invite code, own name (as the bank shows it, used to match transfer slips), business name, type of business, registered for VAT or not, own tax ID (optional), and acceptance of the two policies. The policy texts come in F2; until then the pages say they are drafts.
- The app may not insert people, businesses or memberships, nor read codes. Two database functions do it (`private.sign_up`, `private.join_waiting_list`), for the person whom `withScope` says is logging in.
- One transaction: claim the code with a single `update … where used_at is null`, then create user, identity, business, membership, the 16 default categories from spec §15 and two consents. Any failure leaves nothing behind.
- A repeated submit by someone who already has a business opens that business instead of failing.
- Codes: 10 letters and digits from a cryptographic source, without the look-alikes `0 O 1 I L`. About 49 bits, so guessing is hopeless. Case and dashes do not matter when typing.
- The waiting list needs a phone number or an email, because we cannot message somebody on LINE who has not added us.
- The driver must not look up types by itself (`fetch_types: false`): it does so on a second connection while the first one waits, so a full pool would hang.
- `npm run invites -- 5` prints new codes until the owner's page exists (E3).

- [x] **Step 1: Failing tests:** a good form creates all rows; a used and an unknown code create none; the same form twice gives one business; an error halfway leaves the code unused; the policies cannot be skipped; the waiting list accepts one person once; no default category is missing or doubled, and both lists contain `อื่นๆ`, which `checkBill` falls back to.
- [x] **Step 2: Run** them. Expected: FAIL.
- [x] **Step 3: Implement**, then try the pages in the browser against `db:dev`.
- [x] **Step 4: Run** all checks. Commit `feat: sign up with an invite code`.

### Task 5: Test environment (B5)

Needs the owner's accounts: GitHub, Supabase, Vercel, LINE Official Account (test) and LINE Developers. Ask before creating anything or pushing. The owner types all secrets.

**Files:**
- Create: `.github/workflows/ci.yml`, `vercel.json`, `docs/setup-test-environment.md` (Thai, step by step)

**Decisions:**
- Public GitHub repository, the owner's choice on 26 Dec 2026: no keys, customer data or project addresses in Git. The test site is in Seoul, Supabase `ap-northeast-2` and Vercel `icn1`: the owner's region picker did not offer Singapore. The two must match, and Supabase's region cannot be changed later. Try Singapore again for the production project, as the design says (part F).
- GitHub Actions does it in order: checks, then `db:migrate`, then deployment. Vercel's own deployment on push is switched off, so code never runs before its tables exist.
- GitHub holds `DATABASE_ADMIN_URL` (session pooler, port 5432, because GitHub has no IPv6). Vercel holds only `DATABASE_URL` (role `app`, transaction pooler, port 6543).
- Supabase's public Data API is switched off. We do not use it.
- Messaging API and LINE Login channels sit under one LINE provider, so both give the same user ID. The LINE Official Account itself is created in part C.

- [x] **Step 1:** Owner's guide, then the accounts, one at a time.
- [x] **Step 2:** Workflow and first deployment.
- [x] **Step 3: Live checks:** the login of the running app cannot skip RLS; the public API answers nothing; log in on a computer and inside LINE on a phone, and both reach the same business; sign up with a real code; a second person cannot see the first one's data.
- [x] **Step 4:** Change one word, push, and see it on the test site without further work.

After Task 5: independent review of the whole part, as in part A.

## After the independent review (26 Dec 2026)

The review found no way from one customer to another. Its findings are fixed, except these, which belong to later parts:

- **Part C, before files are stored:** `files.storage_path` must start with the business of its row, and a file must leave the storage before its row is deleted, because the path goes with the row.
- **Every migration:** it runs a few minutes before the new code, so the running version must still work with it, especially the parameters of `private.sign_up`. After merging branches, the times in `meta/_journal.json` must still increase: Drizzle silently skips an older one.
- **Part E, the owner's page:** a code for somebody on the waiting list gets a row of its own. Put on the waiting row, a code that somebody else uses would take the waiting person off the list.
- **Before the first real customer:** check the certificate of the database server. Now the connection is encrypted, but somebody in between could pose as the server and receive the admin's login.
