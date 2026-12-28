# Part E: Summary, Limits and Owner's Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The chat sums up a month with the figures of the web, no bug or abuse can run up the cost of the AI, and the owner of the service sees how it is going and can invite, limit and suspend customers without ever seeing a bill.

**Architecture:** The login of the app sees one customer at a time, and that stays so. What concerns all customers goes through functions of the database (`SECURITY DEFINER`, schema `private`) that check for themselves whether the person who is asking owns the service, and that return counts, costs and names of businesses, never entries or files. The daily budget for the AI is one more reason in `billLimits`, so the chat and the web follow it with the code they have.

**Tech Stack:** As in part D. Nothing new.

**Spec:** `docs/superpowers/specs/2026-12-24-receipt-line-design.md` (sections 3, 5, 13, 14, 16, 17)

## Global Constraints

- "Global Constraints" of `2026-12-27-part-d-web-app.md` still apply.
- "เจ้าของบริการ: เข้าได้เฉพาะ LINE user ID ที่กำหนด". Everybody else gets the page that says that there is nothing here.
- "หน้านี้จะไม่แสดงบิลของลูกค้า": no function of this part returns a column of `transactions` or `files` other than the time of the last entry, nor what a message said.
- 100 bills a month per business, 20 useless pictures a day per business. New: a budget in US dollars per day for the whole service, 1 dollar to begin with (about 1,200 bills with GPT-6 Luna).
- "ถึง 80% ให้แจ้งเจ้าของบริการ". Reached: no picture is read any more, typing still works.

## Decisions

- **The owner is named in the database** (`service_owners`), by `npm run owner:online`, and not in a setting of Vercel. So the database itself refuses everybody else.
- **A bill that comes when the budget is used up is refused with a word about it**, like one over the quota. Keeping it would promise that somebody reads it later, and nothing does.
- **The budget is in the database**, so that the owner can change it on the phone. 0 stops the AI.
- **Costs are shown in dollars**, as the provider bills them. A rate for baht would be made up.
- **The summary also knows last month.** On the first of a month this month is empty.

## Review Focus

1. **Two bills are saved at the same moment around the 80% mark**: the customer is told exactly once. Pinned in Task 2.
2. **LINE does not take the message to the owner**: it is sent with the next bill, and never twice. Pinned in Task 2.
3. **A customer who knows the address of the owner's page or calls its actions**: nothing is shown or changed. Pinned in Task 3.
4. **A double tap on "ออกรหัส"**: one person gets one code. Pinned in Task 3.
5. **The first of the month, or a message read weeks later**: the summary names its month, and its link opens that month. Pinned in Task 1.

## File Structure

| File | Responsibility |
|---|---|
| `src/chat/menu.ts`, `texts.ts`, `actions.ts` | The summary, also of last month |
| `src/db/migrations/0010_service.sql` | `service_owners`, `service_settings`, `service_alerts` and the functions |
| `src/service/budget.ts` | Whether the AI may still be asked today |
| `src/service/alerts.ts` | Tells the owner about the budget in LINE |
| `src/service/owner.ts` | What the owner's page reads and changes |
| `src/service/name-owner.ts`, `scripts/owner.ts` | Names the owner |
| `src/app/app/owner/**` | The page, a customer, the invite codes |

### Task 1: The summary in the chat

- [x] Tests in `src/chat/menu.test.ts`: the words are those of the overview (`เงินเข้า ฿100.00`, `เงินออก ฿65.00`, `คงเหลือ ฿35.00`); the link holds `?month=`; "สรุปเดือนที่แล้ว", "สรุปเดือนก่อน" and the button `last-month` give last month.
- [x] `monthText(month, totals, address, { withLast?: boolean })`; `last-month` joins `FROM_MENU`, but not the picture of the menu.
- [x] `scripts/web/check.ts` compares the answer of the chat with the figures on the overview.

### Task 2: Limits

- [x] `limits.test.ts`: `reached: "budget"` once today's cost of all businesses is at the budget; not with yesterday's; a budget of 0 stops at once.
- [x] `budget.ts`: `isBudgetUsed(tx: Tx): Promise<boolean>` through `private.is_ai_budget_used()`.
- [x] `take-bill.ts`: `Taken` of kind `saved` gets `mark?: Limits`, set on the bill that reaches 80% (rounded up) or 100% of the quota. `saveBill` holds the lock of the business until the transaction ends, so two bills are counted one after the other. Test with three bills from 78 of 100.
- [x] Chat: the card is followed by how many are left. Web: a notice on "เพิ่ม" from 80%.
- [x] `text-message.ts` does not ask the AI once the budget is used. Our own rules go on.
- [x] `alerts.ts`: `alertOwner({ db, channel }): Promise<void>`, never throws. `private.ai_alerts_due()` and `private.ai_alert_sent(...)`, only for the queue. Once per day, level (80, 100) and budget. The key for LINE is made of these three, so a repeated message is dropped there. Called at the end of `workNow` and after an upload.

### Task 3: The owner's page

- [x] `owner.test.ts`: a customer, a job, the queue and somebody logging in get nothing from any function, and the changing ones refuse; numbers agree with `billLimits`; a change of quota or status is in the history of the business; suspending stops new entries at once; one code per tap and per person; a code that was used cannot be taken back.
- [x] `owner.ts`: `isServiceOwner`, `customersOf`, `aiCosts`, `stuckWork`, `openInvites`, `changeCustomer`, `giveInvite`, `takeBackInvite`, `setBudget`.
- [x] `name-owner.ts`: `nameOwner(db, externalId?)`. Without an ID only when exactly one person has signed up.
- [x] Pages `/app/owner`, `/app/owner/customers/[id]`, `/app/owner/invites`, and a line in the settings that only the owner sees.
- [x] `web:check` opens them as the owner and as a customer, and changes a quota, the budget and a code.

### After the last task

- [x] Whole suite, typecheck, lint, build, `npm run web:check`. Break the rules in Review Focus one at a time and see a test fail.
- [x] Push to `main`, name the owner online, try it with an invented shop and remove that again.
- [ ] With the owner on the phone: open the page from the settings, make a code.
- [x] Independent review of the whole part.

### What the review found

Fixed, each with a test that failed before (migration 0012):

- **When the AI answered nobody, the owner's page said that all was well**, while customers got entries without an amount. Such calls are now noted and shown, and the owner gets one message a day in LINE after three bills in a row.
- **Some of what the AI cost was not noted**: calls that we stopped waiting for (now an estimate), and bills that the database refused or that came back after a suspension (`not_saved`). An answer with a character that Postgres refuses was read and paid for three times, and never saved.
- **Name and contact from the waiting list stayed after the sign-up**, against the policy. `sign_up` removes them, whoever used the code.
- A budget of 0 now also stops bills that wait. "1,50" is no budget of 150. "โควตา" and small talk say when no bill is read, or that the account is suspended, with a link to `/contact`. "เดือนที่แล้ว" can be typed. A picture that waited while the account was suspended becomes an entry after a day. The list of stuck work says when it is cut at 50.

Left as it is: photos that come at the same moment can go one or two over the quota, as each is read before the others are counted. They are read for free, and only once a month.
