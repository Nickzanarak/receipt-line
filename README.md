<p align="center">
  <img src="public/clip/hello.png" width="170" alt="Our character, a black binder clip that holds a bill in its mouth, waving">
</p>

# receipt-line

**Take a photo of a bill, send it in LINE, and it is written down for you.**

receipt-line is an income and expense book for small Thai businesses: food stalls, coffee shops, online sellers, anybody with a drawer full of bills. You do not install a new app. You send the bill to a chat in LINE, like a message to a friend. An AI reads it, and a few seconds later you get back a card with the shop, the date, the amount and the category.

At the end of the month you open the website, see what came in and what went out, and download it all as an Excel file.

**Have a look:** [receipt-line-lake.vercel.app](https://receipt-line-lake.vercel.app) (in Thai)

![The front page: a handwritten bill with the shop, the date and the total circled in red, and beside it what the AI read](docs/pictures/front.jpg)

> **It is not open to customers yet.** The address above is a test site. Anybody can look at its public pages, but to sign up you need an invite code. The name on the site, จดบิล ("note the bill"), may still change. Every shop and bill in the pictures is made up.

## The problem

A small shop collects bills all month: a receipt from the market, a handwritten cash bill, a transfer slip on the phone. Nobody has time to type them in, so they go into a drawer. Then the month ends, and somebody has to sort the whole pile.

Here you deal with each bill at the moment you get it, and it takes as long as taking a photo.

## How it works for the person who uses it

1. **Send a bill.** Take a photo in the chat, or send a transfer slip or a PDF. You can send several at once, one bill per photo.
2. **Get a card back.** It shows what was read. If the AI was not sure about something, the card says which part, in red.
3. **Fix it if it is wrong.** Reply to the card with the right value, for example `ยอด 70` ("amount 70"), or press the button on the card.
4. **See the whole month on the website.** Log in with the same LINE account. There is no new password.

No bill? Just type it:

| You type | What is written down |
|---|---|
| `กาแฟ 65` | Coffee, 65 baht, money out |
| `กาแฟ 65 + แท็กซี่ 200` | Two entries: coffee 65 and taxi 200 |
| `ขาย เค้ก 90` | Sold a cake, 90 baht, money in |
| `เมื่อวาน กาแฟ 65` | Coffee, 65 baht, with yesterday's date |
| `ค่าของ 2400 ครบกำหนด 15/1` | Goods, 2,400 baht, not paid yet, due on 15 January |
| `ค่าเช่า 8000 ทุกวันที่ 5` | Nothing yet. From now on, rent is written down every month, due on the 5th |
| `สรุป` | Nothing new. You get this month's totals |

**It also writes to you first, but only when there is something to say:**

- The day before a bill has to be paid, and once more if the day has passed and it is still not paid. The message has a button that says "paid".
- On the 1st of the month: the totals of the month that just ended, how they compare with the month before, and what cost much more than usual.

It never writes more than once a day, at about 8 in the morning, and you can turn both of these off on the website. The AI does not read the due date from a photo yet, so you type it or choose it yourself.

The buttons at the bottom of the chat explain how to send a bill, show this month's totals, open the website, show how many bills the AI can still read this month, and give help.

<p align="center">
  <img src="docs/pictures/line-menu.jpg" width="620" alt="The menu in LINE: how to send a bill, this month, open the website, what is left this month, and help">
</p>

## What you can do on the website

![The overview of a month: what is left, what came in, what went out, what needs a look, and the newest bills](docs/pictures/overview.jpg)

- **See a month at a glance:** money in, money out, what is left, and what the money went to.
- **Find the entries that need you:** the ones the AI was unsure about, and the bills you have not paid yet.
- **Search** for a shop, a description or an amount, and filter by month and category.
- **Correct an entry** while you look at the photo of the bill.
- **See what is due soon**, and set the day by which a bill has to be paid.
- **Set up what comes every month**, such as rent, internet and salaries. Three days before each one is due, it is written down for you as "not paid yet".
- **Upload bills** from a computer, or type an entry in.
- **Download Excel** for the dates you choose, ready to hand to whoever does your accounts.
- **Download everything**, with all the photos, in a ZIP file. It is your data.
- **Change your mind.** What you delete stays in the trash for 30 days. If you close your account, you have 7 days to take that back.

## Good to know before you trust it

**The AI can be wrong.** Messy handwriting and blurry photos are hard. So the program does not simply believe the AI. It checks whether the numbers on the bill add up, whether the date makes sense and whether the tax ID is a possible one. When something looks odd, it asks you to check instead of guessing in silence. Still, look at the amount on every card.

**How good is it?** We tried it once on 40 made-up bills that it had not been tuned on. Of the 37 that should become an entry, all 37 totals were right, and so were 35 of the 37 dates. That was just short of our own goal for dates, which was 95%. We have changed the instructions for the AI since then and have not measured again. Real bills are also harder than made-up ones, so take this as a hint and not as a promise. The details are in [docs/bill-testing.md](docs/bill-testing.md) (in Thai).

**It is not accounting software.** It does not file your taxes, and you still have to keep the paper bills as the law says.

**Each shop can have 100 bills read per month** in this first, free phase. What you type yourself does not count.

## What happens to a bill

This is the way from a photo in the chat to a line in your book:

```mermaid
flowchart TD
    A["You send a photo in LINE"] --> B["The message waits in a queue,<br/>so nothing is lost if something breaks"]
    B --> C["The photo is checked and made smaller"]
    C --> D["The AI reads the bill"]
    D --> E["Our own code checks what the AI said"]
    E --> F{"Is everything clear?"}
    F -- Yes --> G["Saved. You get a card"]
    F -- No --> H["Saved, and the card shows<br/>what you should look at"]
    G --> I["It is on the website and in your Excel file"]
    H --> I
```

If the same bill arrives twice, it is not counted twice. You are shown the first one and can add the second if you really mean it.

## Privacy

- **Customers cannot see each other's data.** The website checks who is asking, and the database itself checks again. One mistake in a page is not enough to show a stranger's bills.
- **Photos of bills are not public.** They only open for the person they belong to, through links that stop working after five minutes.
- **The AI company receives the photo**, because it has to read it. At the moment that is OpenAI. We do not send your name or your LINE account along, but whatever is printed on the bill is in the photo.
- **There are no real bills in this repository.** All examples and tests use invented shops and people.

---

# For developers

Everything above is about using it. From here on it is about the code.

## What it is built with

| Part | What we use | What it is for |
|---|---|---|
| Website and server | [Next.js](https://nextjs.org), React, TypeScript, Tailwind CSS | One project for the pages, the bot and everything behind them |
| Database | Postgres at [Supabase](https://supabase.com), with Drizzle | Customers, entries, categories |
| Photos | Supabase Storage | The pictures of the bills |
| Chat and login | LINE Messaging API, LINE Login | The bot, and logging in without a password |
| Reading bills | GPT-6 Luna from OpenAI | Can be swapped for Claude, Gemini or GLM with one setting |
| Hosting | [Vercel](https://vercel.com) | Where the website runs |
| Tests | Vitest and Playwright | The rules, and every page in a real browser |

## Run it on your own computer

You need [Node.js](https://nodejs.org) 22 and Git. You do **not** need an account anywhere, and no Docker: the database runs from a folder in the project, and a small stand-in plays the part of LINE when you log in.

**1. Get the code**

```bash
git clone https://github.com/Nickzanarak/receipt-line
cd receipt-line
npm install
```

**2. Start three things, each in its own terminal window, and leave them running**

```bash
npm run db:dev     # the database
```

```bash
npm run line:dev   # the stand-in for LINE
```

```bash
npm run dev        # the website
```

**3. Make yourself an invite code**, in a fourth window

```bash
npm run invites
```

**4. Open http://localhost:3000/login**, press the login button and choose one of the made-up people. Then sign up with your invite code.

You can now type in entries, correct them, and download them. Two things need more than this:

- **Letting the AI read a bill** needs a key from an AI company, and every bill costs a little money. Copy `.env.example` to `.env.local` and put the key in there. The file explains each setting.
- **Chatting with the bot** needs a real LINE account for it, because the stand-in has no chat window. [docs/setup-line-bot.md](docs/setup-line-bot.md) shows how (in Thai).

To start over with an empty database, stop `npm run db:dev` and delete the folder `private/dev-db`.

## Commands

| Command | What it does |
|---|---|
| `npm test` | Runs all tests. They bring their own database, so nothing has to be running |
| `npm run typecheck` | Looks for mistakes in the types |
| `npm run lint` | Looks for mistakes in style |
| `npm run web:check` | Opens every page as a phone and as a computer, clicks through it, and leaves pictures in `private/web-check`. Needs Edge or Chrome |
| `npm run invites -- 5` | Makes five invite codes for the database on your computer |
| `npm run owner` | Says who may open the owner's page, for the database on your computer |
| `npm run db:generate` | Writes a new migration after you changed the tables in `src/db/schema.ts` |
| `npx tsx scripts/line/draw-menu.ts` | Draws the picture of the LINE menu again |
| `npx tsx scripts/line/draw-clip.tsx` | Draws the moving character for the chat again |

Some commands also exist with `:online` or `:live` at the end. Those change the **real** systems on the internet, so read the guides below first.

## Where things are

| Folder | What is in it |
|---|---|
| `src/app` | The pages of the website, and the addresses that LINE and the browser call |
| `src/components` | Pieces that several pages share, such as the character and the red pen |
| `src/bill` | Reading a bill: preparing the photo, asking the AI, checking its answer |
| `src/entries` | The rules for entries. The chat and the website use the same ones |
| `src/chat` | What the bot understands and what it answers |
| `src/channels/line` | Everything that only concerns LINE: cards, menu, receiving and sending. Another chat app would get a folder beside it |
| `src/accounts`, `src/auth` | Signing up, logging in, closing an account |
| `src/export` | The Excel and ZIP downloads |
| `src/service` | For the owner of the service: customers, AI costs, warnings |
| `src/storage` | Keeping the photos |
| `src/db` | The tables, who may see which row, and the migrations |
| `src/site` | The name of the service and the examples on the public pages |
| `scripts` | Tools you run by hand |
| `docs` | Guides, and the plans this was built from |

`private/` is for things that stay on your computer, such as the database and test pictures. Git ignores it.

## How a change goes online

1. You push to GitHub.
2. GitHub checks types, style and tests, and builds the site.
3. If that was the `main` branch and all is well, the test database gets its new tables and the test site gets the new version, by itself.

There is also a `production` branch, meant for the site that customers will use. It has not been opened yet.

## Guides

These are in Thai, because they are written for the owner of the project.

| Guide | What it helps with |
|---|---|
| [Test site](docs/setup-test-environment.md) | Setting up GitHub, Supabase, Vercel and LINE Login |
| [LINE bot](docs/setup-line-bot.md) | Creating the bot and connecting it |
| [Going live](docs/setup-live.md) | Everything that is needed before real customers |
| [Trying it on phones](docs/phone-test.md) | A checklist for iPhone and Android |
| [Measuring the AI](docs/bill-testing.md) | How well an AI reads the sample bills, and what that costs |
| [Backups](docs/restore.md) | Bringing the data back after an accident |

## Two rules

1. **Never put a password or key into the repository.** They belong in the `.env` files, which Git ignores.
2. **Never put a real bill into it, either.** Bills carry names, addresses and tax IDs of real people. `npm run bills:samples` makes invented ones.

## May I use this code?

No licence has been chosen yet. You are welcome to read it, but please ask the owner before you use it for something of your own.
