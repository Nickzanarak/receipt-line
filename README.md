# receipt-line

Keeps the income and expenses of small Thai businesses. A photo of a bill or a payment slip sent in LINE, or uploaded on the web, is read by an AI and becomes an entry. The web app shows, corrects, sums up and exports them.

Built with Next.js, Postgres and file storage from Supabase, and hosted on Vercel.

## On your own computer

```bash
npm install
npm run db:dev   # a database in private/dev-db, leave it running
npm run dev      # in a second window
```

| Command | What it does |
|---|---|
| `npm test` | All tests, with a database in memory |
| `npm run typecheck`, `npm run lint` | Types and style |
| `npm run web:check` | Opens every page in a real browser as a phone and as a computer |
| `npm run owner:online` | Names who may open the owner's page (`npm run owner` for the database on this computer) |
| `npm run db:migrate` | Applies the migrations to the database in `.env.online` |

Every push is checked on GitHub. A push to `main` also migrates the test database and goes online on the test site.

## Where things are

| Folder | What is in it |
|---|---|
| `src/bill` | Reading a bill and checking what the AI says |
| `src/entries` | The rules for entries, shared by the chat and the web |
| `src/chat`, `src/channels` | The bot, and LINE |
| `src/app` | The pages and addresses of the site |
| `src/export` | Excel and ZIP downloads |
| `src/accounts`, `src/auth` | Signing up, logging in, closing an account |
| `src/db` | Tables, policies and migrations |
| `docs/superpowers` | The design and the plans |

`private/` is not in Git. Never put real bills or keys into the repository.
