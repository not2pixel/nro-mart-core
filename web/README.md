# DuoShop

A shop for Duolingo services: XP, streaks, gems, leagues, Super, quests and course progress. It also sells ready-made accounts, mystery boxes and wheel spins.

React (Vite) on Vercel, with Supabase Postgres. It started as a port of [nro-mart-core](https://github.com/hoangtuanqn/nro-mart-core) (Laravel), which is still in the parent folder, unchanged.

DuoShop is not affiliated with Duolingo. The logo and mascot are original; do not add Duolingo's own logo, owl or artwork.

- `src/` is the site, `api/` and `server/` are the API, `db/` is the SQL, `shared/` describes the admin tables.
- The browser only talks to `/api`. No Supabase key is ever in the frontend.

## Run it locally

```bash
npm install
npm run dev
```

Open http://localhost:5180. Without `DATABASE_URL` in `.env`, this starts its own Postgres in `.localdb`.
Sign up on the site, then make yourself an admin:

```bash
npm run make-admin -- <username>
```

`npm run dev -- --live` runs the local site against the real database. Without `--live`, the scripts never use it.

Run the tests with `npm test`. They use a temporary Postgres and never touch a real database.

## Sharing Supabase with Ruined Waves

| | Ruined Waves | DuoShop |
|---|---|---|
| Schema | `public`, `game` | `duoshop` |
| Connects with | Supabase keys | role `duoshop_app` |
| Users | Supabase Auth | table `duoshop.users` |
| Images | | table `duoshop.images`, 150 MB at most |

- `duoshop_app` cannot read or change Ruined Waves tables, and `anon` / `authenticated` cannot reach `duoshop`.
- Do not sign customers up through Supabase Auth: a trigger on `auth.users` would create Ruined Waves profiles for them.
- Do not add `duoshop` to "Exposed schemas" in the Data API settings.
- Never give this app the `service_role` key or the `postgres` password.
- The server itself is shared: storage, CPU, bandwidth and project pausing. The role is limited to 18 connections and 8 seconds per query.

## Deploy

1. Create the SQL and `.env.live` with a random password (git ignores both). The pooler host is in Supabase > Connect > Transaction pooler:

   ```bash
   npm run db:sql -- <project-ref> <pooler-host>
   ```

2. Apply it, then delete the generated file. It holds only a hash of the password; the password itself is in `.env.live`:

   ```bash
   supabase db query --linked --project-ref <project-ref> --file db/.generated.sql
   ```

3. Create a Vercel project from this repo, set **Root Directory** to `web`, and add `DATABASE_URL` and `CRON_SECRET` from `.env.live`.
4. Sign up on the site, run `npm run make-admin -- <username> --live`, then open `/admin/settings`. Seeded prices are samples.

## Payments (VND)

- **Bank, instant:** point a SePay webhook at `https://<domain>/api/callback/sepay`, with the same API key as in the settings page.
- **Bank, polling:** call `GET /api/cron/bank` with `Authorization: Bearer <CRON_SECRET>`. Use an external cron service, since Vercel Hobby cron runs once a day.
- **Phone cards:** give the partner `https://<domain>/api/callback/card`. Callbacks with a bad signature are refused.

## Customer Duolingo passwords

Services with "Ask for the Duolingo password" turned off only store a username. For the others, the password is visible to admins while the order is open and is erased when it is completed or rejected.

## Not included

Google or Facebook login, email verification and password reset by email (an admin can set a new password under Users), and deleting users (suspend them instead).
