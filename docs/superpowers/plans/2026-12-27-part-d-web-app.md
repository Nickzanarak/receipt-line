# Part D: Web App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A logged-in customer sees, searches, corrects, adds and downloads all entries on a phone or a computer, restores what was deleted, and can take all data out or close the account.

**Architecture:** Server components read through `withScope({ userId })`, forms are server actions, and filters live in the address, so every view can be linked and works without waiting for JavaScript. All rules stay in `src/entries`, shared with the bot: the web adds screens, not a second set of rules. Files go straight from the browser to the storage with a signed address, then the server reads them with the same code as the bot.

**Tech Stack:** Next.js 16.5 (Cache Components), React 19.3, Tailwind 4.3, Drizzle 0.45, `@supabase/storage-js` 2.121, `write-excel-file` 4.1, `client-zip` 2.6, Vitest 5, `playwright-core` 1.66.

**Spec:** `docs/superpowers/specs/2026-12-24-receipt-line-design.md` (sections 3, 5, 12, 14–18, 20)

## Global Constraints

- "Global Constraints" of `2026-12-25-part-b-accounts.md` and `2026-12-26-part-c-line-bot.md` still apply: satang as integers, `withScope` for all customer data, no names, tax IDs or bill content in logs, applied migrations never edited, and a migration must work with the version that is still running.
- Before writing Next.js code read, in `node_modules/next/dist/docs/app/`: `guides/authentication-with-cache-components.md`, `guides/server-actions.md`, `guides/forms.md`, `getting-started/route-handlers.md`. The session is read inside `<Suspense>`. Customer data is never put in a server cache (no `use cache`).
- Every page, action and route checks the person again. An ID in an address or a form proves nothing.
- Phone first: usable at 360 px without scrolling sideways, touch targets at least 44 px, text in inputs at least 16 px (iPhones zoom in on smaller text). Everything in Thai.
- Dates are shown in the Buddhist Era and stored in the Common Era. Months and days follow Thai time.
- Files: JPEG, PNG, WebP, HEIC/HEIF, PDF up to 5 pages, all up to 10 MB. Vercel takes 4.5 MB per request and gives 4.5 MB per answer that is not streamed.
- Pictures of bills are opened only through addresses that expire after 5 minutes.
- A suspended account can look, correct and download, but not add.
- At most 30 categories per business. The trash keeps entries for 30 days.
- Text, name, logo and design are our own. Nothing from Paypers.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Decisions that differ from the overview

- **`write-excel-file` instead of ExcelJS.** ExcelJS had its last full release in October 2023 and brings nine packages. (Spec section 21 leaves this open.)
- **No shadcn/ui.** The forms, lists and dialogs here work with the browser's own elements, which phones handle best.
- **Closing an account waits 7 days**, then everything is deleted for good. The spec allows 30 days. The wait protects against a mistake or a stolen phone.
- **Web uploads do not use the chat queue.** The person is looking at the page, so they get the answer there. If the AI is down, the bill is kept as an entry without an amount.

## Review Focus

1. **A bill sent today but dated in another month** (this happened in the first real test: sent 27 Dec, dated 14 May): the person opens the web, sees December and thinks the bill is lost. The list must say where it is. Pinned in Task 2.
2. **The same entry changed in the chat while its page is open**: saving must not overwrite the newer values without a word. Pinned in Task 3.
3. **Amounts that do not add up after a correction**: saved with a visible warning, never silently. Pinned in Task 3.
4. **The connection breaks in the middle of an upload, or the page is closed while the AI reads**: no bill disappears and none is saved twice. Pinned in Task 4.
5. **Downloading inside LINE on a phone**: LINE's browser cannot save files, so the Excel file must open outside it without a new login. Pinned in Task 7.

## File Structure

| File | Responsibility |
|---|---|
| `src/app/app/layout.tsx`, `src/app/app/nav.tsx` | Frame and navigation of the web app |
| `src/app/app/page.tsx` | Overview |
| `src/app/app/entries/page.tsx`, `filters.ts` | List; reads the address into a `ListFilter` |
| `src/app/app/entries/[id]/page.tsx`, `entry-form.tsx`, `actions.ts` | Picture next to the form; save, confirm, delete |
| `src/app/app/entries/new/page.tsx`, `upload.tsx` | Upload files or type an entry |
| `src/app/app/trash/page.tsx`, `src/app/app/settings/**` | Trash; business, categories, downloads, closing |
| `src/app/api/files/[id]/route.ts` | Shows the file of an entry |
| `src/app/api/uploads/route.ts`, `src/app/api/uploads/[id]/route.ts` | Begin and finish an upload |
| `src/app/api/export/route.ts` | Excel and ZIP, with a ticket |
| `src/app/api/local-files/[token]/route.ts` | Signed file addresses on this computer only |
| `src/entries/list-entries.ts`, `month-by-category.ts` | Reading for the list and the overview |
| `src/entries/take-bill.ts` | Keep, read and save one file; used by chat and web |
| `src/entries/edit-categories.ts`, `purge.ts` | Categories; deleting for good |
| `src/export/entries-workbook.ts`, `everything-zip.ts`, `ticket.ts` | Files to download |
| `src/accounts/settings.ts`, `close-account.ts` | Business details; closing and deleting |
| `src/components/` | Money, date, doubt and dialog pieces shared by pages |
| `scripts/web/check.ts` | Walks through the pages in a real browser (`npm run web:check`) |

---

### Task 1: The look (D1)

**Files:** The mock-ups are `private/web-looks/` (outside Git: they hold pictures of the invented bills). After the choice modify `src/app/globals.css`, `src/app/layout.tsx`, `src/components/form.tsx`, `src/app/(auth)/layout.tsx`.

**Produces:** colour, type and spacing tokens as Tailwind `@theme` variables: `--color-paper`, `--color-ink`, `--color-quiet`, `--color-line`, `--color-brand`, `--color-income`, `--color-expense`, `--color-check`, `--font-body`, and beside them `card`, `field`, `check-paper` and `problem`.

**Chosen on 27 Dec 2026: look ข, like the cards in LINE.** One family, IBM Plex Sans Thai Looped, so no `--font-figures`; amounts use its even-width figures.

- [x] **Step 1:** Mock-ups of the overview, the list and one entry, on a phone and a computer, with the same invented data in each look.
- [x] **Step 2: The owner chooses.** Nothing below that a customer can see starts before this.
- [x] **Step 3:** Put the tokens into `globals.css`, fonts from `@fontsource` packages (no request to other servers), and dress the login and sign-up pages in them.
- [x] **Step 4:** Contrast of every text and background pair at least 4.5:1, checked in `src/app/look.test.ts` with the values read from `globals.css`. Commit `feat: the look of the web app`.

### Task 2: Frame and list (D2)

**Files:** Create `src/entries/list-entries.ts` (+ test), `src/app/app/entries/filters.ts` (+ test), `src/app/app/entries/page.tsx`, `src/app/app/layout.tsx`, `src/app/app/nav.tsx`, `scripts/web/check.ts`; modify `src/auth/current.ts`, `src/channels/line/card.ts`, `src/channels/line/channel.ts`.

**Interfaces:**
```ts
type StatusFilter = "check" | "unpaid" | "saved";          // check = needs_review or incomplete
interface ListFilter { month: string | "all"; words: string; direction: Direction | null; categoryId: string | null; status: StatusFilter | null; most: number }
listEntries(tx, businessId, filter): Promise<{ entries: EntryView[]; count: number; income: Satang; expense: Satang }>
monthsWithEntries(tx, businessId): Promise<{ month: string; count: number }[]>      // newest first
newElsewhere(tx, businessId, month, now?): Promise<EntryView[]>                      // added in the last 24 h, dated outside `month`
readFilter(params: Record<string, string | string[] | undefined>, today: IsoDate): ListFilter
filterLink(filter: ListFilter, change: Partial<ListFilter>): string
requireActor(next?: string): Promise<Actor>                                          // sends to /login?next=…
```

**Decisions:**
- Address: `/app/entries?month=2026-12&q=…&in=income&cat=<uuid>&status=check&n=50`. Anything unknown falls back to the default instead of an error. Default month is the current one.
- Newest `docDate` first, then `createdAt`, then `id`. 50 at a time; "แสดงเพิ่ม" asks for 50 more, up to 1,000.
- `words` looks in shop, description and document number, ignoring case; `%` and `_` are ordinary letters. When it is a number (`1,284` or `1284.50`), it also finds that total.
- Sums over all matches, not only the rows on the page, with the rules of `monthTotals`: without unpaid entries, those without an amount, and the trash.
- `newElsewhere` shows above the list: `เพิ่งเพิ่ม แต่วันที่บนบิลเป็นเดือนอื่น` with a link to each entry.
- An empty month offers the last month with entries. An empty search offers to clear it.
- Navigation: ภาพรวม, รายการ, เพิ่ม, ตั้งค่า. A bar at the bottom on phones, at the side from 1024 px. The trash is linked from the list and the settings.
- The chosen look shows a small picture of the bill in each row: `/api/files/<entryId>/small`, 104 × 120 px, made when asked for and kept for a day by that browser only. A PDF has a drawing instead.
- `newElsewhere` is asked only for the current month without other filters: in an older month everything added today would be "elsewhere".
- The navigation gets เพิ่ม in Task 4 and ตั้งค่า in Task 8, together with their pages.
- The LINE card gets one more line, `ดูรูปบิลและแก้ทุกช่องในเว็บ`, that opens `/app/entries/<id>` through `webLink`. Not on a deleted entry.

- [x] **Step 1: Failing tests.** `list-entries.test.ts`: each filter alone and all together; sums equal `monthTotals` for the same month; `100%` finds only text with `100%`; `1,284` finds a total of 1,284.00; the 51st entry only with `most: 100`, while the sums stay the same; another business's entries and category IDs give nothing; an entry of 14 May added today is in `newElsewhere` for December and not for May. `filters.test.ts`: `month=2026-13`, `n=-1`, `n=99999`, `cat=x` and repeated names give defaults; `filterLink` and `readFilter` are inverse. `current.test.ts`: a visitor of an entry comes back to it after the login, and `next=//evil.example` goes to `/app`. `card.test.ts`: the new line and its address; still under 30 KB.
- [x] **Step 2: Run** `npx vitest run src/entries src/app/app src/auth src/channels`. Expected: FAIL, the modules do not exist.
- [x] **Step 3: Implement.** `scripts/web/check.ts` starts `next dev` with PGlite and 60 invented entries, signs in with a cookie from `sessionCookie`, and opens each page at 360 × 740 and 1280 × 800. It fails on console errors, sideways scrolling, or a missing `<h1>`.
- [x] **Step 4: Run** the tests and `npm run web:check`. Expected: PASS. Look at the pictures it leaves in `private/web-check/`. Commit `feat: list and search entries on the web`.

### Task 3: One entry (D3)

**Files:** Create `src/app/app/entries/[id]/page.tsx`, `entry-form.tsx`, `actions.ts` (+ test), `src/app/api/files/[id]/route.ts` (+ test), `src/app/api/local-files/[token]/route.ts`, `src/components/date-field.tsx`; modify `src/entries/apply-change.ts`, `change-entry.ts`, `entry.ts`, `src/storage/bill-files.ts`, `src/auth/signed.ts`.

**Interfaces:**
```ts
type Change = Partial<{ …as before; vendorTaxId: string | null; branch: string | null; subtotal: Satang | null; discount: Satang | null; vat: Satang | null; wht: Satang | null }>;
changeEntry(tx, who, id, change, options?: { ifUnchangedSince?: Date }): Promise<Changed>   // Changed gains { ok: false; why: "changed_meanwhile"; entry: EntryView }
getFullEntry(tx, id): Promise<FullEntry | null>    // EntryView + the amounts, vendorTaxId, branch, handwritten, updatedAt, createdAt, file: { id, mediaType } | null
readEntryForm(values: Record<string, string>, today: IsoDate): { ok: true; change: Change } | { ok: false; fields: Record<string, string> }
BillFiles.link(path: string, seconds: number): Promise<string>          // signed address to look at a file
BillFiles.uploadLink(path: string): Promise<string>                     // signed address for one PUT, used in Task 4
```

**As built:** `editEntry(tx, who, id, change, { seen, confirm })` in `src/entries/edit-entry.ts` holds the check for changes made meanwhile, so the chat keeps `changeEntry` as it is. `readEntryForm(values, before)` compares with what the page had shown: an untouched field is never judged, even when it was misread. After a change from elsewhere only the fields this person touched keep what they typed. `BillFiles.link` and `uploadLink` were tried against the test storage, with 9.9 MB, over 10 MB and a wrong type.

**Decisions:**
- Order of the form: in or out, amount, date, shop, category, description, paid; then under `รายละเอียดภาษีและเอกสาร` tax ID, branch, document number, amount before tax, discount, VAT, withholding tax. That part starts open when it holds a doubt or the entry is a tax invoice.
- Date: three selects (day, month name, year in the Buddhist Era). The browser's date picker shows Common Era years on many phones, which leads to entries 543 years off.
- Only fields the person changed are sent on. A doubt goes away when its field is changed. `ถูกต้องแล้ว` settles the rest without a change. Next to each doubted field stands the sentence of `doubtText`.
- When any amount was changed: `total = subtotal − discount + VAT − wht`, up to 1 baht off, checked when subtotal and total are both known. If it does not agree, the entry is saved with `{ field: "vat", why: "sum_mismatch" }`, and the page names the difference: `บวกแล้วต่างจากยอดชำระ 36.00 บาท`. A change of the total alone keeps the rule the chat already has.
- Amounts must be 0 or more, the total more than 0. A tax ID must pass `isValidThaiTaxId`. Shop and document number up to 200 letters, description 500.
- `changed_meanwhile`: the page shows the current values, keeps what was typed next to them, and asks to save again.
- `/api/files/<entryId>`: 404 for an entry that is not theirs or has no file. A picture or PDF redirects to `link(path, 300)`. HEIC comes back as JPEG made by `prepareFile`, because most browsers cannot show HEIC. Always `Cache-Control: private, no-store`.
- The picture is beside the form from 1024 px and above it on phones, at a third of the screen height; a tap opens it full size. A PDF shows inside the page on computers, and as a button `เปิด PDF` on phones, where LINE's browser cannot show it.
- Deleting goes back to the list with `ลบแล้ว` and `เลิกทำ`. An entry in the trash shows its values without a form and offers `กู้คืน`.
- On this computer the signed addresses point to `/api/local-files/<token>`, which answers 404 anywhere else.

- [x] **Step 1: Failing tests.** `apply-change.test.ts`: VAT, subtotal, discount and withholding tax each changed alone and together; 1 baht off passes, 1.01 does not; `null` empties a field. `change-entry`: `ifUnchangedSince` older than the last change gives `changed_meanwhile` and writes nothing. `actions.test.ts`: another business's ID changes nothing; an untouched doubt stays; a wrong field keeps everything typed; two taps on save write one history row. `route.test.ts`: other people's files 404, no login 401, HEIC gives JPEG bytes, the address of a PDF expires in 300 seconds, a local token for reading cannot write.
- [x] **Step 2–4** as in Task 2, with an entry of each status in `web:check`. Commit `feat: look at a bill and correct it on the web`.

### Task 4: Add entries (D4)

**Files:** Create `src/entries/take-bill.ts` (+ test), `src/app/api/uploads/route.ts`, `src/app/api/uploads/[id]/route.ts` (+ test), `src/app/app/entries/new/page.tsx`, `upload.tsx`, `src/entries/save-typed.ts` (+ test); modify `src/chat/bill-message.ts`, `src/entries/save-notes.ts`.

**Interfaces:**
```ts
type Load = () => Promise<Uint8Array | "gone" | "not_found" | "too_large">;
type Taken =
  | { kind: "saved"; entry: EntryView; duplicateOf: EntryView | null }
  | { kind: "refused"; why: NotSaved }          // the reasons NOT_SAVED in src/chat/texts.ts has sentences for
  | { kind: "limit"; limits: Limits }
  | { kind: "gone" | "not_found" };
takeBill(deps: { db; files; readBill }, who: Who, source: { channel; messageId; at }, load: Load, options: { lastTry: boolean }): Promise<Taken>   // throws TryLater when the AI is down and it is not the last try
saveTyped(tx, who: Who, formId: string, change: Change): Promise<EntryView>
POST /api/uploads        { id: uuid, head: base64 of the first 64 bytes, size, sha256 } → { uploadTo: string } | { problem: string }
POST /api/uploads/<id>   → { entry, duplicateOf } | { problem: string }
```

**As built:** `takeBill` gives `{ kind: "later", reason }` instead of throwing, and the chat throws `TryLater`. It compares the stored file with its fingerprint itself, so a file that is only partly there counts as not there. `limitKept` checks the limits of a file that is kept already. Problems carry `again`, whether sending the same file again can help. The large picture was sent by a browser through a site on this computer into the test storage.

**Decisions:**
- `takeBill` is today's `handleBill` without its answers. The chat turns `Taken` into cards, the web into lines on the page. All tests of part C pass unchanged.
- The ID of an upload comes from the browser and becomes `sourceMessageId` with channel `web`, so repeating any step gives the same entry. The file ID is `stableId(businessId, "web", id)`, the path `<businessId>/web/<id>.<ext>`.
- Beginning an upload: not suspended, limits not reached, type from `mediaTypeOf(head)`, size up to 10 MB. It writes the `files` row with the size and fingerprint the browser gave, because no stored file may exist without a row. The second call compares them with the real bytes; if they differ, file and row go and the person hears `ไฟล์มาไม่ครบ กรุณาส่งอีกครั้ง`.
- The second call runs `takeBill` with `lastTry: true` and checks the limits again: starting many uploads at once must not get around the quota.
- Up to 10 files at once, two at a time. Each file has its own line: waiting, uploading with percent, reading, and then the result with a link. A failed line can be tried again without choosing the file again. Leaving the page while something is running asks first.
- A duplicate shows `บันทึกไว้แล้ว`, a link to the first entry, and `บันทึกเพิ่ม` (`restoreEntry` of the copy).
- A web file older than 3 hours with a row but no entry: Task 6 makes an entry without an amount of it when the file is there, and removes the row when it is not.
- The typed form is the form of Task 3, empty, with today's date. Its ID is made when the page opens, so two taps give one entry. Typed entries on the web cost nothing and do not count toward the 60 messages an hour: `hasTypedTooMuch` only counts channel `line`.
- On phones the button offers camera and gallery (`accept="image/*,application/pdf"`, no `capture`, which would hide the gallery).

- [x] **Step 1: Failing tests.** `take-bill.test.ts`: each kind of result. `uploads.test.ts`: begin, put, finish gives one entry; finish twice gives the same; a cut-off file is refused and leaves neither row nor file; a renamed `.exe` is refused; 10 MB passes and one byte more does not; a suspended account and a used-up quota are refused at both steps; somebody else's upload ID reaches nothing; the AI down gives an entry without an amount and no quota used; a call from another site gives 403. `save-typed.test.ts`: twice gives one; 60 typed web entries leave the chat open.
- [x] **Step 2–4** as in Task 2. In `web:check`: three files at once, one of them broken. Then once against the real storage with an invented 9.9 MB picture, from the test site. Commit `feat: add bills and entries on the web`.

### Task 5: Overview (D5)

**Files:** Create `src/entries/month-by-category.ts` (+ test); modify `src/app/app/page.tsx`.

**Interfaces:** `monthByCategory(tx, businessId, month): Promise<{ categoryId: string; name: string; direction: Direction; total: Satang; count: number }[]>`, largest first, without empty ones.

**Decisions:**
- Money in, money out, what is left; then what needs a look (count of `check` and of `unpaid`, each linking to the list with that filter); then categories with bars, each linking to its entries; then the last five entries.
- The month is chosen as in the list, with the same address part `month=`.
- Shares of a category are of its own side (income or expense), and the bars carry their amounts as text.
- Before the first entry: how to send a bill in LINE, and the button to add one here.

- [x] **Step 1: Failing tests:** the categories of a month add up to `monthTotals` to the satang, for a month with unpaid, incomplete, deleted and refunded entries; an entry of 31 December 23:59 and one of 1 January Thai time land in their own month.
- [x] **Step 2–4** as in Task 2. `web:check` compares the numbers on the overview with those above the list. Commit `feat: show where the money went`.

### Task 6: Categories, trash and deleting for good (D6)

**Files:** Create `src/entries/edit-categories.ts` (+ test), `src/app/app/settings/categories/page.tsx`, `actions.ts`, `src/app/app/trash/page.tsx`, `src/entries/purge.ts` (+ test), migration `0008_web_app.sql`; modify `src/db/schema.ts`, `src/app/api/cron/work/route.ts`.

**Interfaces:**
```ts
addCategory(tx, who, { direction, name }), renameCategory(tx, who, id, name), removeCategory(tx, who, id)
  : Promise<{ ok: true } | { ok: false; why: "name_missing" | "name_too_long" | "name_taken" | "too_many" | "fixed" | "not_found" }>
trashOf(tx, businessId, now?): Promise<(EntryView & { deletedAt: Date; daysLeft: number })[]>
housekeeping(deps: { db; files }, now?: Date): Promise<{ purged: number; adopted: number; closed: number; problems: number }>
```

**Migration `0008_web_app.sql`** (also serves Task 8):
- `businesses.delete_after timestamptz`, and `GRANT UPDATE (delete_after) ON businesses TO app`.
- The policies `files_not_suspended` and `transactions_not_suspended` also require `delete_after is null`.
- `private.businesses_with_chores()` returns IDs only: something in the trash for more than 30 days, a file in `/web/` for more than 3 hours without an entry, or `delete_after` in the past. `SECURITY DEFINER`, and only when `app.queue` is `on`.
- `private.delete_business(uuid)`: refuses unless `delete_after` is in the past. Deletes the messages of its people from `inbound_events`, empties `name` and `contact` in its invite and in those of its people, then deletes the business and the people who belong to no other. `SECURITY DEFINER`, `EXECUTE` for `app`.

**As built:** `trashOf` and `housekeeping` take no `now`: the clock of the database decides, in the policies and here alike. An entry past its 30 days is hidden everywhere (`isExpired` in `src/entries/entry.ts`), not only from restoring. `housekeeping` also closes accounts already, although nobody can set `delete_after` before Task 8. `/app/settings` exists with links to both pages, and the logout moved there from the overview.

**Decisions:**
- Names up to 40 letters, spaces trimmed, unique per side. `อื่นๆ` can be neither renamed nor removed: everything falls back to it.
- Removing a category moves its entries, also those in the trash, to `อื่นๆ` in the same transaction, with one `audit_log` row for the business. The question before it names how many.
- Files go before rows. If the storage fails, the rows stay for the next night. A file that another entry still uses stays.
- One business that fails does not stop the others. The log carries counts and codes only.
- Runs in the nightly timer after `workNow`. `daysLeft` counts down from 30, and an entry past its time cannot be restored although the timer has not come yet.

- [x] **Step 1: Failing tests:** the 30th and 31st category; a name that differs only in spaces; removing one with entries on both sides of the trash; another business's category; 29 days and 23 hours stays, 30 days goes; the storage failing keeps the row; a shared file stays; a web file without an entry becomes one, and a row without a file goes; `businesses_with_chores` gives nothing without the queue scope; `delete_business` refuses before its time. `schema.test.ts` covers the new column and grants.
- [x] **Step 2–4** as in Task 2, and run the migration against a copy with rows from before. Commit `feat: categories, trash and deleting for good`.

### Task 7: Excel (D7)

**Files:** Create `src/export/entries-workbook.ts` (+ test), `src/export/ticket.ts` (+ test), `src/app/api/export/route.ts` (+ test), `src/app/app/entries/download.tsx`; modify `src/auth/signed.ts` (purpose `download`).

**Interfaces:**
```ts
entriesWorkbook(entries: FullEntry[], range: { from: IsoDate; to: IsoDate }, linkTo: (entryId: string) => string): Promise<Uint8Array>
makeTicket(userId: string, what: { file: "excel"; from: IsoDate; to: IsoDate } | { file: "everything" }): Promise<string>    // 5 minutes
openTicket(text: string): Promise<{ userId; what } | null>
GET /api/export?ticket=…
```

**As built:** Choosing the range has a page of its own, `/app/entries/download` (`page.tsx`, `download-form.tsx`, `actions.ts`), linked from the list. `src/export/range.ts` has the ranges and the limit. A ticket is only for `excel` until Task 8 adds `everything`. An empty range is answered on the page instead of with an empty file. `รวม` has the same blocks as the months, with all entries. Each sheet starts with money in, money out and what is left. The links are real links, added to the file by `clickable`, because the package can only link with a formula. Opened in Excel with Thai settings: `dd/mm/bbbb` shows `27/12/2569`. 10,000 entries take 3 seconds and 3 MB. Still open: downloading inside LINE on the owner's phone.

**Decisions:**
- Sheets: `รวม`, then one per month such as `ธ.ค. 2569`. Each has the blocks `รายรับ`, `รายจ่าย` and `ยังไม่นับ` (not paid, or no amount), the first two with a sum.
- Columns, in this order: วันที่, ประเภท, ผู้ขาย/ผู้จ่าย, เลขผู้เสียภาษี, เลขที่เอกสาร, มีใบกำกับภาษี, รายละเอียด, หมวด, ก่อนภาษี, ส่วนลด, VAT, หัก ณ ที่จ่าย, ยอดชำระ, สถานะ, ลิงก์เปิดบิล.
- Amounts are numbers with the format `#,##0.00`, tax IDs and document numbers are text. Dates are real dates with the format `dd/mm/bbbb`, which shows the Buddhist Era. Check it in the owner's Excel; if the year shows wrong there, use `dd/mm/yyyy` and say `ค.ศ.` in the heading.
- Every text is written with the type String, so `=1+1` stays text. No formulas anywhere: sums are written as numbers from the same code as the list.
- Ranges: this month, last month, this year, or two dates, up to 10,000 entries. Beyond that the person is asked for a shorter range.
- The ticket stands in the address because LINE's browser cannot save files and the browser outside it has no login. It is valid for 5 minutes, for one person and one range, and the route checks the person again. Inside LINE the link carries `openExternalBrowser=1`. `Referrer-Policy: no-referrer`, `Cache-Control: private, no-store`.

- [x] **Step 1: Failing tests:** the file is read back in the test: sheet names, columns, sums equal to `monthTotals` for each month; `=HYPERLINK(…)`, `+66`, `-5` and `@x` as shop names stay text; an entry without an amount stands under `ยังไม่นับ`; an empty range gives a file with headings; a ticket after 5 minutes, a changed one and a session cookie used as one are refused; nobody gets another business's entries.
- [x] **Step 2–4** as in Task 2. Open the file in Excel or LibreOffice, and download it once inside LINE on the owner's phone. Commit `feat: download entries as an Excel file`.

### Task 8: Settings, all data and closing the account (D8)

**Files:** Create `src/accounts/settings.ts` (+ test), `src/accounts/close-account.ts` (+ test), `src/export/everything-zip.ts` (+ test), `src/app/app/settings/page.tsx`, `actions.ts`, `settings-form.tsx`, `src/app/app/settings/close/page.tsx`; modify `src/accounts/sign-up.ts` (share its field rules), `src/auth/actor.ts`, `src/entries/purge.ts`, `src/chat/texts.ts`, `src/chat/handle.ts`.

**Interfaces:**
```ts
saveSettings(tx, who, values): Promise<{ ok: true } | { ok: false; fields: Record<string, string> }>   // own name, business name, type, VAT, tax ID
everythingZip(deps: { db; files }, who: Who): ReadableStream<Uint8Array>    // รายการทั้งหมด.xlsx and บิล/<date>_<shop>_<6 letters>.<ext>
closeAccount(tx, who, typedName: string, now?): Promise<{ ok: true; on: Date } | { ok: false; why: "name_differs" }>
keepAccount(tx, who): Promise<void>
Actor gains closesOn: Date | null, and may not add while it is set
```

**As built:** Each thing has a page of its own under `/app/settings`: `business`, `everything` and `close`. The rules for the fields are in `src/accounts/fields.ts`, and sign-up and settings share the form in `src/components/business-fields.tsx`. `Actor.closesOn` is the day itself, and `mayAdd` is asked instead of `suspended`. The wait ends at midnight after seven whole days, so that the timer (03:00) deletes on the day that the page names. Once that time has come, closing cannot be taken back, because files may be gone already. The ZIP comes in parts of 300 MB, as Vercel ends a download after five minutes. The links in its workbooks open the bill that lies beside them, because links to the site end with the account. Excel only finds that file when Thai letters are not written as `%E0…`, which was tried in Excel itself.

**Decisions:**
- The ZIP is streamed, one file after the other, so neither memory nor the 4.5 MB limit matters. The trash is included, in its own folder. A file the storage cannot give is named in `ไฟล์ที่ขาด.txt` instead of breaking the download.
- File names lose the letters that Windows does not allow, and stay under 120 letters.
- Closing: the page says what will be deleted and when, offers the download first, and asks for the business name. After that every page shows `บัญชีจะถูกลบวันที่ …` with `ยกเลิกการลบ`. The bot says the same instead of taking new bills.
- After 7 days `housekeeping` removes the files, then calls `delete_business`. `ai_usage` stays without the business: it holds costs and no customer data. The invite code stays used.
- Logging in after that leads to the sign-up, like anybody new.

- [x] **Step 1: Failing tests:** wrong tax ID and empty name; the ZIP is read back with one missing file and two bills of the same shop and day; a shop called `../../x` stays inside its folder; closing with another name does nothing; adding is refused by the database while closing; keeping it opens it again; after 7 days nothing with the business ID, the user ID or the LINE ID is left in any table or in the storage, and another business is untouched; the timer running twice does no harm.
- [x] **Step 2–4** as in Task 2. Commit `feat: settings, taking all data out, and closing the account`.

### After the last task

- [x] Whole suite, typecheck, lint, build, `npm run web:check`. Break the rules in Review Focus one at a time and see a test fail.
- [x] Update the overview plan and `README.md`. Push to `main`; read `/api/cron/work` once after the migration. Done on 28 Dec 2026, with an invented shop on the test site that was downloaded, closed and deleted.
- [ ] With the owner on the real phone: open from the LINE menu, correct an entry, upload a photo, download Excel inside LINE.
- [x] Independent review of the whole part, on 28 Dec 2026 by two reviewers: one for the server, one for the pages.

### What the review found

Fixed, each with a test that failed before:

- **A second typed entry was lost while the page said "saved".** Next keeps a page alive after it is left, and with it the ID of the form. `addTyped` now returns the next ID and where to go, instead of redirecting. Remember this for every form: what is in `useState` outlives the visit.
- **Trying an upload again while the first request was still reading** could delete the stored picture. `claimFile` lets one request work on a file (`files.claimed_until`, migration 0009), and counts bills that are being read toward the limits.
- **No connection, or a login that ended, wiped the form.** `reach()` wraps every action that a form calls. Forms with text answer `login: true` and show a link instead of redirecting.
- **Unsaved corrections looked saved** after coming back. `useUnsaved` says so.
- **Excel was preset to the month looked at before.** The form has the month as its key.
- Smaller: a VAT that is too large stays in doubt; the ZIP is split by the age of the files, into parts of 100 MB; closing an account also removes files that no row knows of; one broken upload does not stop the others at night; the trash can show everything; the web saves only the very category that was chosen; settings on two open pages do not undo each other; IDs of fields are unique; amounts over 99,999,999.99 say so; finished uploads show the name of their file.

Left as it is: a category that was deleted while a new entry was being typed becomes "อื่นๆ", as for all entries of a deleted category. Pages other than "เพิ่ม" do not show that files are still being sent, but the browser asks before closing.
