# Part C: LINE Bot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A customer sends a photo, a PDF or a line of text to the LINE account and gets a card with the saved entry, which they can correct, delete and restore in the chat.

**Architecture:** The webhook checks the signature, stores each event in `inbound_events` and answers at once. Work happens after the answer (`after`), from the queue, so a crash loses nothing. LINE-specific code only translates: events into a neutral `Incoming`, and neutral `Answer`s into LINE messages. Every rule about bills sits between the two and runs inside `withScope({ userId })` of whoever sent the message, so the database itself keeps customers apart.

**Tech Stack:** Next.js 16.5 (`after`), Postgres, Drizzle 0.45, LINE Messaging API over `fetch` with the types of `@line/bot-sdk` 11.5, `@supabase/storage-js` 2.121, the bill reader of part A, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-24-receipt-line-design.md` (sections 3, 5, 10–15, 17, 18)

## Global Constraints

- Everything in "Global Constraints" of `2026-12-25-part-b-accounts.md` still applies: satang as integers, `withScope` for all customer data, no names, tax IDs or bill content in logs, applied migrations never edited.
- A migration runs a few minutes before the new code: the running version must still work with it.
- Only `src/bill` calls the AI, only `src/channels/line` calls LINE, only `src/storage` calls the file storage.
- Files: JPEG, PNG, WebP, HEIC/HEIF, PDF up to 5 pages, all up to 10 MB.
- Reply tokens work once and for one minute after the webhook arrived. After that a push is needed, and pushes count toward LINE's monthly quota. Replies do not.
- At most 5 messages per reply. Card (Flex bubble) at most 30 KB, alt text 1,500 characters, postback data 300, quick replies 13 with labels of 20.
- At most 3 attempts per event. Limits: 100 bills a month per business (`monthly_quota`), 20 paid reads a day that did not become a bill, 60 typed messages an hour per person.
- Text for customers is Thai, polite, short and our own. Never copy Paypers.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Facts checked in LINE's documentation (26 Dec 2026)

- A redelivered event keeps its `webhookEventId`; the order of events is not guaranteed. The events list can be empty.
- `sentMessages[].id` comes back from reply and push. An incoming text has `quotedMessageId`. **No page says that the two are the same ID.** Tried with the real LINE on 27 Dec 2026 (Task 1): a reply to a card changed its entry, so they match.
- An image sent with others arrives as its own event (`imageSet`), in any order. Content that was unsent gives 410.
- `X-Line-Retry-Key` (a UUID) makes a push safe to repeat for 24 hours; a repeat gives 409. It is not allowed on replies.
- A used-up quota gives 429 with "You have reached your monthly limit."
- After an unsend event, LINE asks that the content can no longer be seen or used.

## Review Focus

1. **Ten photos sent at once**: ten entries, none lost, none twice, although events arrive in any order and LINE may deliver them again. Pinned in Tasks 2, 3 and 7.
2. **The AI is down for an hour**: the customer hears once that the bill is kept, and gets the card later; after the last attempt the bill is still there, as an entry without an amount. Pinned in Task 3.
3. **A correction that breaks the sum** (`ยอด 1,248` on a tax invoice): the amount changes and the VAT is flagged, never silently wrong. Pinned in Task 6.
4. **A number that is not a price** (`น้ำมัน 95 500`, a phone number, `2 แก้ว 130`): the right amount or a question, never a wrong one. Pinned in Task 5.
5. **A button on an old card**: a second tap, a card of a deleted entry, or one of another customer changes nothing and says so. Pinned in Task 6.

## File Structure

| File | Responsibility |
|---|---|
| `src/chat/types.ts` | `Incoming`, `Answer`, `Button`: the neutral form between a chat app and our rules |
| `src/chat/queue.ts` | Store, claim, finish and retry events |
| `src/chat/work.ts` | Takes events from the queue, runs `handle`, delivers the answers |
| `src/chat/handle.ts` | Who is it, may they, and which feature answers |
| `src/chat/bill-message.ts` | A file: duplicate? quota? store, read, save |
| `src/chat/text-message.ts`, `src/chat/button.ts` | Typed text, replies to a card, buttons |
| `src/chat/parse-note.ts`, `src/chat/parse-change.ts` | Rules for `กาแฟ 65` and `ยอด 1,248` |
| `src/chat/texts.ts` | Every sentence the bot says |
| `src/entries/` | Entries: save, view, change, confirm, trash, restore, month totals, limits |
| `src/bill/note-reader.ts` | The AI for typed text that the rules cannot decide |
| `src/storage/` | Private bill files: Supabase online, a folder on this computer |
| `src/channels/line/` | Signature, events, cards, API client, menu |
| `src/app/api/line/webhook/route.ts`, `src/app/api/cron/work/route.ts` | The two ways in |
| `scripts/line/menu.ts` | Draws and installs the menu |

---

### Task 1: Prove replies to a card with the real LINE (C1)

Needs the owner's LINE Official Account, so it runs as soon as that exists. Tasks 2–8 do not wait: without a match the bot asks the customer to reply to the card, and the card's buttons work either way.

- [x] **Step 1: The owner** creates the Official Account (test), enables the Messaging API under **the same provider** as LINE Login (cannot be changed later), and enters the settings (guide: `docs/setup-line-bot.md`).
- [x] **Step 2: Send a bill, reply to its card** with `ยอด 100`. Expected: the entry changes. If the bot answers that it does not know the card, the IDs differ: log only whether `quotedMessageId` is in `channel_messages`, and change editing to the buttons and the web page (spec section 13).
- [x] **Step 3: Write the result** into this plan and the spec.

### Task 2: Receive messages (C2)

**Files:**
- Create: `src/chat/types.ts`, `src/chat/queue.ts`, `src/channels/line/signature.ts`, `src/channels/line/incoming.ts`, `src/app/api/line/webhook/route.ts`, migration `0006_chat_queue`
- Modify: `src/db/scope.ts`, `src/db/schema.ts`, `src/db/scope.test.ts`
- Test: beside each file

**Interfaces:**
- Produces:
```ts
type Incoming = {
  channel: "line"; eventId: string; sender: string; at: number /* ms */; replyToken: string | null;
} & (
  | { kind: "file"; messageId: string }
  | { kind: "text"; messageId: string; text: string; repliesTo: string | null }
  | { kind: "button"; action: string }
  | { kind: "hello" }
  | { kind: "unsent"; messageId: string }
  | { kind: "other" }
);
isSignedByLine(body: string, signature: string | null, secret: string): boolean
toIncoming(event: webhook.Event): Incoming | null
receive(db: Db, events: Incoming[]): Promise<string[]>          // IDs of the new ones
claim(db: Db, options: { ids?: string[]; limit: number }): Promise<Job[]>   // Job = { id; attempts; incoming }
finish(db: Db, id: string, result: Finished): Promise<void>
```

**Decisions:**
- `Scope` gains `{ queue: true }`. Its policies open `inbound_events` and nothing else; no other scope sees that table.
- `inbound_events` gains `sender_id` (for messages that could not be delivered) and `undelivered jsonb`.
- `claim` takes rows with `for update skip locked`, sets `locked_until` to 3 minutes ahead and counts the attempt, all in one statement: two workers never get the same event, and one that died frees it by itself.
- Events of groups and rooms, and standby events (`mode: "standby"`), are dropped. Unknown kinds become `other`.
- `payload` is emptied as soon as an event is done. Failed ones keep it for 30 days.

- [ ] **Step 1: Failing tests.** Signature: right, wrong, missing, changed body, other secret. Webhook: 401 without a valid signature and nothing stored; 200 for an empty list; two events in one call give two rows; the same event twice gives one; 500 when it cannot be stored, so that LINE sends it again. Queue: two claims at once never share a job; an expired lock is free again; a done event is never claimed; `{ queue: true }` reads no customer table (the existing test over all tables, with the new scope added).
- [ ] **Step 2: Run** `npx vitest run src/chat src/channels src/db src/app/api/line`. Expected: FAIL.
- [ ] **Step 3: Implement.** The route reads `await request.text()` before parsing, and starts the work with `after`. `maxDuration = 300`.
- [ ] **Step 4: Run** again. Expected: PASS. Commit `feat: receive messages from LINE`.

### Task 3: Queue, retries and delivery (C3)

**Files:**
- Create: `src/chat/work.ts`, `src/channels/line/api.ts`, `src/channels/line/channel.ts`, `src/app/api/cron/work/route.ts`
- Modify: `scripts/line/stand-in.ts` (Messaging API), `.env.example`, `scripts/online/settings.ts`, `vercel.json`

**Interfaces:**
```ts
class TryLater extends Error { constructor(readonly reason: string, readonly tell: Answer[] = []) }
interface ChatChannel {
  busy(sender: string): Promise<void>;                       // loading animation, never throws
  download(messageId: string): Promise<Uint8Array | "gone" | "too_large">;
  deliver(to: { sender: string; replyToken: string | null }, answers: Answer[], key: string): Promise<Delivery>;
}
type Delivery = { sent: { messageId: string; entryId: string | null }[] } | "quota_used_up" | "blocked";
work(deps: WorkDeps, options?: { ids?: string[]; limit?: number }): Promise<{ done: number; later: number; failed: number }>
```

**Decisions:**
- Three events at a time per worker, because pictures need memory.
- `TryLater` puts the event back: after 1 minute, then 10. Its `tell` is sent at the first attempt only. An unexpected error counts as `TryLater("error")`.
- Before the third attempt fails for good, `handle` is called with `lastTry: true`, so it can keep the bill as an entry without an amount.
- The reply token is used when the event arrived less than 50 seconds ago and this is its first answer; otherwise push, with a retry key made from the event ID. A refused reply token also becomes a push.
- When the push quota is used up, the answers stay in `undelivered` and go out in front of the next answer to the same person (at most 5 messages in all, newest kept).
- Every webhook also picks up older waiting events, so the test site retries without a clock. `/api/cron/work` with `Authorization: Bearer CRON_SECRET` does the same: once a day on Vercel's free plan (`vercel.json`), every minute from part F on. It also empties payloads after 30 days.

- [ ] **Step 1: Failing tests** with the stand-in: AI down twice then up → one notice, one card, one entry; down three times → entry without an amount, file kept, event `failed`; worker killed after saving and before answering → one entry, one card; late answer → push; 429 → delivered with the next message; blocked → event done, nothing thrown; cron without or with a wrong secret → 401; logs hold no text of the customer.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run.** Expected: PASS. Commit `feat: work through messages without losing any`.

### Task 4: Read a bill and answer with a card (C4)

**Files:**
- Create: `src/storage/bill-files.ts`, `src/chat/bill-message.ts`, `src/chat/handle.ts`, `src/chat/texts.ts`, `src/entries/entry.ts`, `src/entries/save-bill.ts`, `src/channels/line/card.ts`
- Modify: `src/db/schema.ts` (`files_path_of_business` check), `tests/helpers/db.ts`

**Interfaces:**
```ts
interface BillFiles {
  put(path: string, bytes: Uint8Array, mediaType: string): Promise<void>;
  get(path: string): Promise<Uint8Array | null>;
  remove(paths: string[]): Promise<void>;
}
type Answer = { kind: "text"; text: string; buttons?: Button[] } | { kind: "card"; entry: EntryView; title: string; buttons: Button[] };
type Button = { label: string } & ({ action: string } | { url: string } | { action: string; fill: string });
interface EntryView { id; status; direction; docDate; vendorName; description; category; total; vat; docNumber; currency; originalTotalText; paid; doubts; deleted: boolean }
getEntry(tx: Tx, id: string): Promise<EntryView | null>
saveBill(tx: Tx, input): Promise<{ entry: EntryView; isNew: boolean }>
handle(deps: ChatDeps, incoming: Incoming, options: { lastTry: boolean }): Promise<Answer[]>
```

**Decisions:**
- The file's ID is made from business, channel and message ID, so a second attempt finds what the first one stored. Its path is `<business>/<file>.<ext>`, and the database refuses any other start.
- Order: already saved? → download → store → read → save → answer. The file is stored before the AI is asked, so an outage cannot lose it. A picture that is no bill is removed again.
- Whoever has not signed up gets the sign-up button; nothing of theirs is downloaded.
- The card shows ⚠ and one plain sentence only for the fields in `doubts`. An entry without an amount asks for it.
- Every read that reached the AI adds a row to `ai_usage`, whatever came out.

- [ ] **Step 1: Failing tests:** every status and every `Doubt["why"]` has a sentence; a card with the longest allowed texts stays under 30 KB; `handle` for a good bill, one without a total, a foreign one, not a bill, two bills, each reject reason, a suspended and an unknown sender; the message sent twice; the sender's own name on a slip gives income; another customer's entry cannot be reached by ID.
- [ ] **Step 2–4** as before. Commit `feat: read bills sent in LINE`.

### Task 5: Typed entries (C5)

**Files:** Create `src/chat/parse-note.ts`, `src/chat/text-message.ts`, `src/entries/save-notes.ts`, `src/bill/note-reader.ts`; modify `src/bill/readers/*` (schema as a parameter).

**Interfaces:**
```ts
type Note = { description: string; total: Satang; direction: Direction };
parseNote(text: string): { kind: "items"; items: Note[] } | { kind: "only_amount" } | { kind: "only_name"; name: string } | { kind: "unclear" } | { kind: "too_many" }
interface NoteReader { read(text: string, ctx: { today; categories }): Promise<{ items: { description; amount; direction; category; date }[]; usage: Usage }> }
```

**Decisions:**
- Items are split at `+` and at line ends, at most 5 per message, one card each.
- The amount is the last number, or the first when the text starts with it and has no other. A number that starts with 0, has more than 8 digits before the point, or is followed by more words, is not trusted: `unclear`.
- Income only when the first word is `ขาย`, `รับ`, `รายรับ`, `รายได้` or `เงินเข้า`. A first word that merely starts with one of them is `unclear`.
- The category comes from the last entry with the same description, else from the AI, else `อื่นๆ`. The AI also takes `unclear` texts, but an amount that does not stand in the text is thrown away and the customer is asked.
- If the AI fails, what the rules understood is still saved.

- [ ] **Step 1: Failing tests** for the table in spec section 13 and for `น้ำมัน 95 500`, `กาแฟ 2 แก้ว 130`, `กาแฟ65`, `๖๕`, `โทร 0812345678`, `กาแฟ -5`, `กาแฟ 0`, 6 items, 61 messages in an hour, the message delivered twice.
- [ ] **Step 2–4** as before. Commit `feat: note expenses by typing`.

### Task 6: Correct, delete, undo (C6)

**Files:** Create `src/chat/parse-change.ts`, `src/chat/button.ts`, `src/entries/change-entry.ts`.

**Interfaces:**
```ts
type Change = Partial<{ total: Satang; docDate: IsoDate; vendorName: string; description: string; category: string; docNumber: string; paid: boolean; direction: Direction }>;
parseChange(text: string, today: IsoDate): { kind: "change"; change: Change } | { kind: "delete" } | { kind: "unknown" }
applyChange(entry: Entry, change: Change): Partial<Entry>     // pure: values, doubts, status
changeEntry(tx, actor, id, change), confirmEntry(tx, actor, id), trashEntry(tx, actor, id), restoreEntry(tx, actor, id)
```

**Decisions:**
- One correction per line. No AI here: a correction that is not understood gets examples, because a wrong guess would change money.
- What the customer states is certain: its doubt goes away. A new total that no longer agrees with VAT and subtotal clears the subtotal, and flags the VAT on a tax invoice.
- A date without a year is the latest one that is not in the future.
- Changing between income and expense keeps the category when the other side has one of the same name, else `อื่นๆ`.
- Every change writes `audit_log` with old and new values, in the same transaction, with the row locked.
- `แก้ไข` on the card explains how to reply, until the web page of D3 exists. `ลบ` moves to the trash and offers `เลิกทำ`, which works for 30 days.
- An unsent message moves its entry to the trash, and the customer hears it with their next message.

- [ ] **Step 1: Failing tests** for each field, two changes in one message, each button twice, on a deleted entry, with a made-up ID and with another customer's ID; history rows; the doubts and status after each change; unsend before, while and after a bill is read.
- [ ] **Step 2–4** as before. Commit `feat: correct and delete entries in the chat`.

### Task 7: Duplicates and limits (C7)

**Files:** Create `src/entries/find-duplicate.ts`, `src/entries/limits.ts`; modify `src/chat/bill-message.ts`, `src/chat/button.ts`.

**Decisions:**
- The same file (fingerprint) or the same slip reference as an entry that is not in the trash: show that entry and ask. `บันทึกเพิ่ม` carries the stored file and the message, so a double tap still gives one entry.
- Checked again inside the transaction that saves, behind a lock per business: two equal photos sent together give one entry and one question.
- The month and the day follow Thai time. A bill counts when it was saved with an amount; the counts come from `ai_usage`.
- Part E adds the ceiling for the whole system and the warning at 80%.

- [ ] **Step 1: Failing tests** for every row of the table in spec section 14, for both kinds of duplicate, for two at the same time, for the 100th and 101st bill, for the first of the month at 00:30 Thai time, for the 21st useless picture.
- [ ] **Step 2–4** as before. Commit `feat: ask before saving a bill twice`.

### Task 8: Welcome and menu (C8)

**Files:** Create `src/entries/month.ts`, `src/channels/line/menu.ts`, `scripts/line/menu.ts`, `docs/setup-line-bot.md`.

**Decisions:**
- Five areas: วิธีส่งบิล · สรุปเดือนนี้ · เปิดเว็บ · โควตาคงเหลือ · ช่วยเหลือ. All but `เปิดเว็บ` are buttons that answer in the chat; the same words typed do the same.
- `monthTotals(tx, month)` gives income, expense, net and how many to check, without the trash. D5 and E1 use the same function.
- The picture is drawn from HTML with our own design (2500 × 1686, under 1 MB). `npm run line:menu` installs it: create, upload, make default, remove our older ones.

- [ ] **Step 1: Failing tests:** areas cover the picture without gaps or overlaps; every action in the menu and on every card is one that `handle` knows; totals leave out the trash and entries without an amount; new and known people get different greetings.
- [ ] **Step 2–4** as before. Look at the picture. Commit `feat: welcome people and show the menu`.

### After the last task

- [ ] Whole suite, typecheck, lint, build. Break the rules in Review Focus one at a time and see a test fail.
- [ ] Push to `main` (the bot stays off online until its settings exist: the webhook then answers 503).
- [ ] Task 1 with the owner, then an independent review of the whole part.
