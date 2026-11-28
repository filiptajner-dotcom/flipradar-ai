# FlipRadar AI

**Universal marketplace intelligence and resale business platform.** It helps flippers, dealers, wholesalers and resale businesses of any size:

- find undervalued products,
- research what they're actually worth,
- calculate real profit,
- negotiate honestly,
- manage inventory,
- make better capital decisions.

It covers 34 built-in categories, and admins can add more at runtime.

> **Honesty by design.** FlipRadar never fabricates listings, sales, or market statistics, and never presents an unavailable integration as live. Every valuation shows its evidence, sample size, freshness and confidence. All financial math is deterministic code, not AI.

---

## Quick start (demo mode, no credentials)

```bash
npm install
npm run dev          # http://localhost:3000
```

With no environment variables set, FlipRadar runs in **demo mode**:

- **Data store:** an in-memory store, which resets on restart.
- **Account:** a single demo workspace on the Business plan, so every feature is visible.
- **Sample data:** labeled demonstration listings, comparables and inventory across 20+ industries, each marked **DEMO**.
- **No AI key needed:** every page works. AI features fall back to rule-based logic and say so.

Use **Subscription → Switch (demo)** to preview plan gating.

## Full setup

### 1. Supabase (database, auth, storage)

1. Create a project at <https://supabase.com>.
2. Apply the migrations and seed. Use either option:

   ```bash
   # Option A: Supabase CLI
   supabase link --project-ref <ref>
   supabase db push
   psql "$DATABASE_URL" -f supabase/seed.sql

   # Option B: SQL editor
   # Run, in order:
   #   supabase/migrations/20261127000001_core_schema.sql
   #   supabase/migrations/20261127000002_row_level_security.sql
   #   supabase/seed.sql
   ```

3. In **Auth → URL configuration**, add `https://<your-domain>/auth/callback` as a redirect URL.
4. Make yourself a platform admin:

   ```sql
   update profiles set is_platform_admin = true where id = '<your-user-id>';
   ```

### 2. Environment

Copy `.env.example` to `.env.local` and fill in what you have. Every integration is optional. Missing ones show as **Needs credentials** under **Integrations**.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Turns off demo mode and enables real auth and database |
| `SUPABASE_SERVICE_ROLE_KEY` | Background monitor, Stripe webhook, account deletion (server only) |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Product identification, screenshot extraction, search parsing, advisor, listing and negotiation writing |
| `REDIS_URL` | BullMQ worker and distributed rate limiting |
| `STRIPE_SECRET_KEY` (test key), `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER\|PRO\|BUSINESS` | Subscriptions. Live keys are refused unless `STRIPE_ALLOW_LIVE=I_UNDERSTAND`. |
| `CRON_SECRET` | Protects `/api/cron/monitor` |
| `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`, `EBAY_ENV` | eBay Browse API (active listings) |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email alerts |
| `TWILIO_*` | Optional SMS alerts |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web push (generate with `npx web-push generate-vapid-keys`) |

### 3. Stripe (test mode)

1. Create three recurring prices (Starter, Pro, Business) in **test mode**.
2. Put their IDs in `STRIPE_PRICE_*`.
3. Add a webhook to `https://<domain>/api/stripe/webhook` with these events:
   - `checkout.session.completed`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`

### 4. Background monitoring

Pick one:

- **Vercel Cron.** `vercel.json` calls `/api/cron/monitor` every 15 minutes, and Vercel sends `CRON_SECRET` automatically.
- **Worker process.** Run `npm run worker` with `REDIS_URL` set. It uses a BullMQ queue with retries and exponential backoff.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm test` | 73 unit and integration tests: finance, ROI, max price, scoring, valuation, normalization, dedupe, search, risk, allocation, analytics, alerts, plans, RBAC, AI validation and fallbacks, adapter failures, notifications, Stripe guard, demo store, and 8 end-to-end industry scenarios |
| `npm run test:db` | Spins up a throwaway PostgreSQL, applies migrations and seed, and runs the row-level-security and isolation suite in `tests/db/rls_test.sql`. Needs local `initdb`/`pg_ctl`; run as a non-root user. |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run worker` | Background monitor worker (needs Redis) |
| `npx tsx scripts/generate-seed.ts` | Regenerates `supabase/seed.sql` from the TypeScript category, plan and source catalogs |

`scripts/verify/` contains the offline harness that was used during development. It does three things:

- server-renders all 26 pages,
- exercises 35 API behaviors in demo mode,
- takes Tailwind-styled screenshots.

It's optional and not needed for normal development.

## Deploying to Vercel

1. Push the repo to GitHub and import it in Vercel. The framework is detected automatically.
2. Add the environment variables in Vercel, at minimum the Supabase ones plus `CRON_SECRET`.
3. Set `NEXT_PUBLIC_APP_URL` to your production URL.
4. Deploy. Then:
   - point the Stripe webhook at the production URL,
   - add the Supabase auth redirect URL.
5. Optionally, run the worker on a long-running host (Railway, Fly.io, Render) if you prefer Redis queues over Vercel Cron.

The app is a PWA: it's installable and has an offline shell and web push.

## Documentation

- [docs/PROGRESS.md](docs/PROGRESS.md): feature status, known limitations, required credentials, assumptions
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): structure, data flow, security model, how to extend
- [docs/API.md](docs/API.md): HTTP API reference
- [docs/COSTS.md](docs/COSTS.md): estimated infrastructure costs

## Legal notes

Not financial advice. Estimates are not guarantees. Marketplace names are trademarks of their owners; FlipRadar is not affiliated with them. Integrations use only official APIs, licensed feeds or user-initiated imports.
