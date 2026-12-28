# Part F: Launch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Strangers understand the service and can queue for it, customers can read what happens to their data, everything can be brought back after a disaster, and the first customer sends a bill to a live system that shares nothing with the test site.

**Architecture:** The public pages are static and take name, address and contact from one file, `src/site/site.ts`. A build for customers stops while anything in it is missing or a policy is still a draft. Backups are made by a nightly job on GitHub, not by the site, so whoever breaks into the site cannot reach them. The live system is a second set of accounts, fed from the branch `production` by the same workflow.

**Tech Stack:** As in part E. New: `aws4fetch` (MIT, no dependencies) to sign requests to an S3 storage.

**Spec:** `docs/superpowers/specs/2026-12-24-receipt-line-design.md` (sections 3, 5, 6, 7, 8, 16, 17, 18)

## Global Constraints

- "Global Constraints" of `2026-12-27-part-d-web-app.md` still apply.
- "ห้ามใส่จำนวนลูกค้า รีวิว หรือความแม่นที่ไม่ได้วัดจริง". Limits on the pages come from the constants that the code enforces.
- "ใช้ชื่อ โลโก้ ข้อความ ตัวการ์ตูน หรือดีไซน์ของ Paypers" is forbidden. No names of real shops in examples.
- "แยกระบบทดสอบกับระบบจริง: คนละฐานข้อมูล คนละบัญชี LINE คนละกุญแจ".
- "เมื่อลูกค้าลบบัญชี ให้ลบข้อมูลภายใน 30 วัน", backups included.
- "อะไรที่เสียเงิน เผยแพร่ หรือแก้ย้อนไม่ได้ ผมถามก่อนทุกครั้ง".

## What was checked on 28 Dec 2026

| Fact | Source |
|---|---|
| Vercel Pro 20 dollars a month. Hobby is for personal, non-commercial use, and its timer runs once a day | vercel.com/pricing, /legal/terms, /docs/cron-jobs/usage-and-pricing |
| Supabase Pro 25 dollars a month: daily backups of the database, kept 7 days, without the files of the storage and without the passwords of our own logins | supabase.com/pricing, /docs/guides/platform/backups |
| Cloudflare R2: 10 GB free, then 0.015 dollars per GB and month, reading is free | developers.cloudflare.com/r2/pricing |
| OpenAI does not train on API data, and keeps it up to 30 days to detect abuse. Pictures flagged as child abuse are kept for review | developers.openai.com/api/docs/guides/your-data |
| **LINE in Thailand, from 1 Feb 2027:** 25,000 reply messages a month are free, unlimited costs 5,000 baht a month. To go on using the Reply API the account has to be registered through an agency partner. LINE has not named the partners yet | lineforbusiness.com/th/news/20261030 |

## Decisions

- **The working name is "จดบิล"**, as on the test bot. It is in one place and waits for the owner's decision, like the logo.
- **Who queues logs in with LINE first**, as today. A form open to everybody would collect junk, and we could not tell one person from another.
- **The test site asks search engines to stay away.** Only a build with `SITE_ADDRESS` is for customers.
- **Backups go to Cloudflare R2**: another company than the database, free at our size. Any S3 storage works.
- **One copy of the database per night, 7 kept, as at Supabase.** A picture stays in the backup as long as one of these copies names it. So each copy can be brought back whole, and what a customer deletes is gone everywhere 7 days later.
- **The job runs on GitHub**, so GitHub is named in the privacy policy.
- **A new version of a policy is announced on the web app and accepted there.** It blocks nobody.
- **No nonce in the content security policy.** It would make every page dynamic. Scripts, connections, pictures and frames are limited to our own site and the storage. `/line` is not, because the LINE library loads more from LINE.

## Review Focus

1. **The database is empty or broken when the backup runs**: older copies and their pictures stay. Pinned in Task F3.
2. **A restore into a database with customers in it**: refused before anything is written. Pinned in Task F3.
3. **A build for customers with a draft policy, no contact or a placeholder**: stops and says what is missing. Pinned in Task F1.
4. **An example on the "how to" page that the bot does not understand**: a test runs each example through our own parser. Pinned in Task F1.
5. **A new route that forgets to ask who is calling**: a test finds every `route.ts` and fails for one it does not know. Pinned in Task F4.

## File Structure

| File | Responsibility |
|---|---|
| `src/site/site.ts` | Name, address, contact, LINE ID; whether this build is for customers and what is missing |
| `src/app/(site)/**` | Front page, `/how`, `/contact`, `/privacy`, `/terms`, their frame |
| `src/app/robots.ts`, `sitemap.ts`, `opengraph-image.png` | Search engines and previews in chats |
| `src/accounts/policies.ts`, `src/app/app/new-policies.tsx` | Versions, and accepting a new one |
| `src/lib/security-headers.ts` | Headers of every page |
| `src/db/supabase-ca.ts` | The certificate that the database has to show |
| `scripts/backup/{store,snapshot,backup,restore}.ts`, `run.ts` | Copies and brings back |
| `.github/workflows/backup.yml` | Every night |
| `src/db/migrations/0011_launch.sql` | When the last backup was, forgetting somebody in the queue, accepting policies |
| `vercel.live.json`, `scripts/online/*` | The live system |
| `docs/setup-live.md`, `docs/restore.md`, `docs/phone-test.md`, `docs/questions-for-lawyer.md` | For the owner |

### Task F1: The website

- [x] `site.test.ts`: `siteFrom(env)` gives `isLive` only with `SITE_ADDRESS`; `missingForCustomers(site, versions)` names contact, operator, LINE ID and every version that starts with `draft`; an address that is not `https://` is refused.
- [x] `next.config.ts` stops a live build while something is missing.
- [x] Front page: a chat with an invented bill and the card that the bot answers with, what it cannot read marked on both; ways to send; the web and Excel; questions; add on LINE, log in, queue.
- [x] `/how`: send, type, correct, delete, sum up, download. `examples.test.ts` runs every example through `parseNote`, `parseChange` and `menuWord`.
- [x] `/contact`. Without a contact it says that there is none yet.
- [x] `/waiting` reached after the login of a newcomer (`newcomerPath(next)`), anything else still leads to `/sign-up`.
- [x] `robots.ts`, `sitemap.ts`, titles, a preview picture. Test: the test site forbids everything, the live one only `/app`, `/api` and the login.
- [x] `web:check` opens every page on both sizes, without a login.

### Task F2: Policies

- [x] Drafts of the privacy policy (Section 23 of the PDPA: purposes, legal basis, what is kept how long, who receives it, rights, contact) and the terms, each marked as a draft. Every claim checked against the code.
- [x] `POLICY_VERSIONS` becomes `draft-2`. A notice in the web app until it is accepted. Test: accepted once, only for oneself, both documents.
- [x] The owner can remove somebody from the queue, since the policy promises it.
- [x] `docs/questions-for-lawyer.md`.
- [ ] **Waits for the owner:** a lawyer reads both, then `draft` goes from the versions.

### Task F3: Backups

- [x] `store.ts`: `BackupStore { put, get, list, remove }`, in a folder and on S3 (tested with a server that checks method, path and signature header).
- [x] `snapshot.ts`: `takeSnapshot(db)` reads all tables in one read-only transaction; `putBack(db, snapshot)` fills an empty database, in the order of the references. Test: a full business comes back equal in every column of every table; refused when somebody is in there, or when the migrations differ.
- [x] `backup.ts`: `backUp({ db, files, store, now })` returns counts. Order: pictures, database, then what is no longer needed. Pictures are checked by their hash. Tests: a second run copies nothing; what is deleted goes after 7 days; an empty database removes nothing; a missing picture is reported.
- [x] `restore.ts`: database, then pictures, each checked by its hash.
- [x] The owner's page says when the last backup was, and warns after two days.
- [x] `backup.yml`, off until its storage is set up.
- [x] Try it: the test site into a folder on this computer, back into an empty database, compare.
- [ ] **Waits for the owner:** an account at Cloudflare. Then the same trial with R2 and an empty Supabase project.

### Task F4: Security

- [x] `routes.test.ts`: every route of the site, called by a stranger, answers with a refusal; every server action asks who is calling.
- [x] `security-headers.test.ts` and `next.config.ts`; `web:check` reports what the policy blocks.
- [x] The connection to the database checks the certificate.
- [x] `npm audit`, the whole Git history searched for keys, every `console` and `logError` read.
- [x] Findings and what was done about them at the end of this plan.

### Task F5: On real phones

- [x] `docs/phone-test.md`: from adding the bot to the Excel file, one table to tick for iPhone and Android.
- [ ] **Waits for the owner:** both phones.

### Task F6: The live system

- [x] `npm run live:setup`, `invites:live`, `owner:live`, `line:live` with `.env.live`. `settings.test.ts`: a value shared with the test site is refused, by name and without showing it.
- [x] `ci.yml` deploys the branch `production` to the environment `production`, in Singapore, with a timer every 10 minutes (`vercel.live.json`). `main` still goes to the test site.
- [x] `docs/setup-live.md`, step by step.
- [ ] **Waits for the owner:** name, domain, logo, contact, Vercel Pro and Supabase Pro (45 dollars a month), a second LINE account and its registration with an agency partner, new keys, and the word to open.

### After the last task

- [x] Whole suite, typecheck, lint, build, `npm run web:check`. Break the rules in Review Focus one at a time and see a test fail.
- [x] Push to `main`, look at the test site.

## Findings of the security check (Task F4)

| Looked at | Found | Done |
|---|---|---|
| Every `route.ts` and every server action, called without a login | All refuse before they reach the database, the storage or the AI | `src/app/strangers.test.ts` finds new ones by itself |
| Connection to the database | Encrypted, but the certificate was not checked: somebody in between could have read everything | Checked against Supabase's own root, for the site, the scripts and the migrations. Tried on the test site |
| Headers | Only HSTS. Another site could have shown ours in a frame | `src/lib/security-headers.ts` |
| Packages | `npm audit`: nothing in what runs online. Four moderate ones in the development server of a tool (esbuild in drizzle-kit), which we do not use | Nothing. The fix would be an older drizzle-kit |
| Git history | No key in it | |
| Logs | Names of errors and of AI models only | |
| Known limit | The content policy allows inline scripts, see Decisions | React writes what people typed as text |

## What was tried for real

- 28 Dec 2026: the test site was copied into a folder on this computer and brought back into an empty database: 52 rows in 16 tables equal (except the time of the backup itself), the picture equal byte by byte. The copy is deleted. R2 itself and the nightly job have not run yet: they wait for the account.
- The deployment of the branch `production` has not run yet either.

### What the review found

Fixed, each with a test that failed before where a test can see it:

- **A live build without `SITE_ADDRESS` passed as the test site**, drafts and test bot included. `next.config.ts` now knows from `VERCEL_CONFIG` that it builds for customers, and `live:setup` names every empty value. Blank names, the test bot and versions that are no date count as missing.
- **The front page promised that only the marked field needs a look.** The AI can be wrong without knowing. Text and preview picture say to look at the amount every time.
- **Bringing back an older copy brought back the newest**, because npm in PowerShell keeps words that begin with `--`. Commands take plain words, refuse the rest, and name the copy before they write.
- **One bad picture stopped the whole backup, or left a restore that could not be continued.** Each picture is tried three times and then reported; the entries are copied first; `restore-pictures` fetches what is missing.
- **A copy counted as good before anybody had tried it.** Now it is brought back in memory before older ones are removed, with a look into 20 pictures, and the owner's page shows what is wrong.
- **The rehearsal overwrote the files of the live system.** It has its own: `rehearse:setup`, `rehearse:restore`.
- **The timer would never have run**, as GitHub only starts timers from the default branch. This is a step in `docs/setup-live.md`.
- The policy (`draft-3`) names what it left out: LINE IDs of everybody who writes, undelivered answers, unsent pictures, what the owner's page shows, where Cloudflare and LINE are. `policy-texts.test.ts` wants a new version for every change of the text.
- What is accepted is the version that was on the screen. A cancelled login remembers the page. `/waiting` says when somebody is on the list already.
- Deploying builds first and changes tables after. The nightly backup uses the code that is online, not one that waits for approval. Actions are pinned by commit. `strangers.test.ts` finds server actions anywhere in `src`.

Left as it is:

- White on LINE's green has a contrast of 2.3, less than the 4.5 of WCAG. It is LINE's own design for its button, which we have to follow.
- A copy of the database is one text, which has room for about 200,000 bills. Long before that, `snapshot.ts` has to write line by line.
- Not tried, because the accounts do not exist yet: the workflow `backup.yml`, Cloudflare R2, and the environment `production`.
