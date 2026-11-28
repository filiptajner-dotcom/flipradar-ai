# FlipRadar AI — Development progress

_Last updated: 2026-11-27_

**Legend**

- ✅ Implemented and tested
- 🟡 Implemented, but needs credentials or real-world validation
- 🧱 Architecture or interface ready, not yet implemented
- ⛔ Not started

## Verification performed

These ran in an offline build environment with no access to the npm registry, so Next.js itself could not be installed or run there:

| Check | Result |
|---|---|
| Unit and integration tests (`npm test`) | **73 / 73 passing** |
| PostgreSQL 16: migrations, seed and RLS/isolation suite (`npm run test:db`) | **All passing.** Covers cross-org reads and writes, viewer writes, self-promotion, platform-admin escalation, self-certified "verified" sales, AI memory without consent, audit visibility, background-job visibility, anon access, notification dedupe, price-history triggers and the member directory |
| TypeScript strict typecheck of all source | **0 errors** (against type shims for third-party packages) |
| Server render of all **26 pages** plus **35 API behaviors** in demo mode | **All passing** |
| Visual check of rendered pages with compiled Tailwind, desktop and mobile | **Done** |

**Not yet verified:** `next build` and runtime against real Next.js, Supabase, Stripe and Anthropic. Run `npm install && npm run build` on first checkout. Report any errors; they're most likely to involve third-party type definitions.

## Phase status

### Phase 1: Functional universal MVP

- ✅ Project architecture: Next.js App Router, TypeScript, Tailwind v4, shadcn-style components, PWA
- ✅ Authentication with Supabase SSR (register, login, email callback, sign-out, middleware). Demo mode needs no auth.
- ✅ Database: 40+ tables, migrations, indexes, foreign keys, check constraints and RLS (see `supabase/migrations`)
- ✅ Universal category system: 34 categories in 16 groups. Each has its own attributes, valuation method, fees, risk factors, inspection checklist, research sources, demand indicators and onboarding questions. Admins add categories at runtime.
- ✅ Personalized onboarding: the 20 core questions plus dynamic industry-specific questions per selected category group, and memory consent
- ✅ Main dashboard with all 10 required widgets, customizable per browser
- ✅ Manual listing analysis, CSV import and listing-URL reference (the URL is stored, never scraped)
- 🟡 Screenshot analysis: implemented with Claude vision and needs `ANTHROPIC_API_KEY`. Without it, paste-text extraction and manual entry still work.
- ✅ Deterministic financial engine: every required metric, three scenarios, max purchase price that satisfies both profit and ROI targets, break-even, no double counting, division-by-zero safety
- ✅ Inventory tracking: all 14 stages, table and kanban, CSV import and export, aging, automatic stage logging
- ✅ Clearly labeled demo data: 24 listings across 20+ categories, plus inventory, expenses and suppliers

### Phase 2: Marketplace intelligence

- ✅ Marketplace adapter architecture: interface, registry, rate limiter, retry with backoff, and honest status (`operational`, `requires_credentials`, `shortcut_only`, `not_available`)
- 🟡 eBay Browse API adapter: active listings only, labeled as asking prices
- 🧱 Etsy, Reverb, GSA Auctions, licensed vehicle feeds and dealer feeds: catalog entries and env vars defined, adapters not written
- ✅ Search shortcuts for marketplaces that have no public API (Facebook, OfferUp, Craigslist, Mercari, Poshmark, Depop, StockX, GOAT, CarGurus, Cycle Trader, Boat Trader, Pinkbike, GovDeals and others)
- ✅ Advanced search: natural-language parsing (AI or rules) into 25 structured filters, sorting, and saved searches
- 🟡 Product identification: AI with per-field confidence and user correction. Fallbacks are keyword rules, NHTSA VIN decode and browser barcode scanning.
- ✅ Product research: comparable evidence entry, evidence typing and source links
- ✅ Valuation models: per-category methods, condition adjustments, retail depreciation, recency weighting, confidence and uncertainty, wholesale, quick-sale and retail values, manual overrides, lot breakdown
- ✅ Deal scoring: spec weights, profile re-weighting, custom weights, penalties, caps that stop weak research from scoring high, and a full explanation
- ✅ Cross-category comparison, including capital efficiency and storage requirements

### Phase 3: Artificial intelligence

- 🟡 Personal AI advisor: grounded in profile, memory, transaction insights and current opportunities, and labels facts, estimates and opinions. Without a key it uses data-only answers.
- ✅ Persistent, consent-gated AI memory that users can inspect, correct, delete and export. Onboarding seeds it.
- ✅ Negotiation: deterministic offer ladder, honest templates for 8 message types, AI tone rewrite with a deception and price-change guard. Messages are never sent automatically.
- ✅ Personalized recommendations: "What should I flip next?" fit scoring using budget, experience, logistics, risk tolerance and the user's own realized ROI by category
- ✅ Trend discovery: only metrics the data supports (ask-to-sale spread, 45-day momentum, sample sizes, data quality)

### Phase 4: Automation

- 🟡 Background monitoring: Vercel Cron route plus a BullMQ worker. It polls only configured official adapters and records integration health.
- ✅ Saved searches with alerts, frequency, minimum score and channel settings
- 🟡 Notifications: in-app ✅. Email (Resend), web push (VAPID) and SMS (Twilio) are implemented but need credentials.
- ✅ Price-drop tracking through a price-history trigger, alerts and the watchlist
- ✅ Duplicate and cross-post detection: identifiers, fingerprints, and title, price, location and photo similarity

### Phase 5: Professional business management

- ✅ Advanced inventory: suppliers, locations schema, custom fields schema, SKU and identifiers
- ✅ Financial analytics: realized and unrealized kept strictly separate, every required metric, charts, period filters, CSV reports
- ✅ Dealership and team features: multi-user, 5 roles, permission matrix enforced in both API and RLS, purchase approval workflow, audit log
- ✅ Supplier management with performance analytics
- ✅ Capital allocation optimizer: exact branch-and-bound for up to 22 candidates, greedy above that; honors reserve, operating expenses, concentration, capacity and risk aversion
- 🟡 Bulk analysis: bulk screenshot mode, CSV listing import and bulk listing generation
- 🧱 CRM: `customers` and `customer_inquiries` tables exist, no UI yet
- 🧱 Accounting integration (QuickBooks, Xero): not built; CSV exports are available
- 🧱 Multiple business locations: table exists, no management UI

### Phase 6: Commercial launch preparation

- 🟡 Subscriptions: 5 tiers, configurable limits, Stripe Checkout, Portal and webhook in test mode with a live-key latch
- ✅ Security: zod validation everywhere, rate limiting, RBAC, RLS, upload magic-byte checks, CSV formula-injection guard, prompt-injection wrapping, security headers, no client-side secrets, open-redirect guard
- 🟡 Performance: indexes in place. Load testing has not been done.
- ✅ Mobile responsiveness, verified by screenshots at 390px
- ✅ Deployment configuration (`vercel.json`, env template) and documentation

## Known limitations

1. **Live marketplace coverage is narrow.** Most consumer marketplaces (Facebook Marketplace, OfferUp, Craigslist, Mercari) offer no public search API, and scraping them breaches their terms. FlipRadar opens their search pages and relies on screenshot, manual or CSV import. eBay is the only live adapter, and only for asking prices.
2. **Verified completed-sale data needs licensed providers.** Examples: eBay Marketplace Insights (approval-based) and licensed vehicle or equipment valuation feeds. Until then, user-entered sales are labeled "reported", and confidence is capped when no completed sales exist.
3. **Demand index is unknown by default.** It scores conservatively until a demand data source is connected.
4. **Typical days-to-sell and seasonality are category defaults,** not observed data. They're labeled as such.
5. **Regional pricing differences and saturation metrics need licensed feeds.** The UI says so.
6. **Demo mode is single-user and in-memory.**
7. **Dashboard customization is stored per browser** (localStorage). `user_preferences.dashboard_layout` exists to persist it server-side later.
8. **Org switching UI is missing.** Users get a personal workspace, and `create_business_org()` RPC exists, but there's no switcher yet. Invitation acceptance emails aren't sent yet.
9. **Native iOS and Android apps aren't built.** The API and core engine are framework-free (`src/lib/core`) to support them later.
10. **Sales tax, licensing and title rules** are shown as guidance notes, not legal advice.

## Required external credentials

All are optional; see the table in the README.

- Supabase: URL, anon key, service role key
- Anthropic API key
- Redis (e.g. Upstash)
- Stripe test keys and price IDs, webhook secret
- eBay developer keys
- Resend, VAPID, Twilio
- `CRON_SECRET`

## Key assumptions

- **Default fees:** marketplace fees are category defaults (e.g. 13.25% general and electronics, 20% apparel, 0% local vehicle and furniture sales). Users should set their actual fee in Settings or per deal.
- **Asking prices:** discounted ×0.92 toward likely transaction value, with low evidence weight (0.3 vs. 1.0 for verified sales).
- **Recency:** comparables lose half their weight every 90 days.
- **Repair estimates:** when the user gives none, repairs default to 5%, 15% or 30% of expected value for fair, poor and for-parts condition. These are flagged as assumptions.
- **Pricing tiers:** these are hypotheses, editable in `plan_config` and `src/lib/core/plans.ts`.
- **Prohibited merchandise:** firearms and ammunition, controlled substances and prescription items, endangered wildlife products, counterfeits, recalled children's products, and listings with "stolen goods" language.
