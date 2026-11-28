# Architecture

```
src/
  app/                     Next.js App Router
    page.tsx               Landing
    (auth)/                Login, register
    onboarding/            Adaptive onboarding wizard
    (app)/                 Authenticated shell and 22 feature pages
    api/                   Route handlers (JSON API)
    auth/                  Supabase callback and sign-out
  components/
    ui/                    shadcn-style primitives (cva + tailwind-merge)
    app/                   Shell, nav, domain widgets, shared forms
    charts/                Recharts wrappers
  lib/
    core/                  Framework-free domain engine (deterministic, unit-tested)
      categories.ts        Dynamic category registry and prohibited-goods rules
      finance.ts           Profit/ROI engine, max purchase price solver, scenarios
      valuation.ts         Evidence-weighted valuation, lot valuation
      dealScore.ts         0–100 Deal Score with penalties and caps
      risk.ts              Fraud and risk indicators, checklists
      normalize.ts         Unified listing format, CSV parser, category detection
      dedupe.ts            Duplicate and cross-post detection
      search.ts            Filters schema, NL parser, matching and sorting
      negotiation.ts       Offer ladder, honest templates, deception detector
      allocation.ts        Capital allocation optimizer
      analytics.ts         Realized vs. unrealized analytics, performance insights
      market.ts            Market metrics, "What should I flip next?"
      alerts.ts            Alert rule evaluation with dedupe keys
      plans.ts             Subscription tiers and entitlements
      permissions.ts       RBAC matrix and approval rules
      analyze.ts           Orchestrator producing an OpportunityReport
    ai/                    Claude client (forced tool calls + zod), tasks with fallbacks
    marketplaces/          Adapter interface, registry, eBay adapter, source catalog
    data/                  Store interface; memory (demo) and Supabase implementations
    jobs/                  Monitor job, BullMQ worker
    security/              Untrusted-content wrapping, rate limiting
    billing/               Stripe (test-mode guard)
supabase/                  Migrations (schema + RLS) and generated seed
tests/                     node:test suites and SQL RLS suite
```

## Request flow

1. Middleware refreshes the Supabase session. Outside demo mode it redirects unauthenticated users.
2. Pages are server components. `loadApp()` resolves the store and session.
3. Mutations go through `/api/*` route handlers wrapped by `route()` in `lib/api.ts`, which runs these steps in order:
   1. Session
   2. Platform-admin check
   3. Role permission check
   4. Plan entitlement (HTTP 402 if missing)
   5. Rate limit (Redis or in-memory)
   6. Body-size limit
   7. Zod validation
   8. Handler
   9. Uniform JSON errors
4. The store runs every query with the user's JWT, so PostgreSQL RLS isolates organizations even if application code has a bug.
5. The deal page re-runs `analyzeOpportunity()` in the browser on every assumption change. The engine is pure TypeScript, so results are instant and identical to the server's.

## AI reliability

- **Fixed output shapes.** Structured outputs use `tool_choice` to force a single tool call. The result is validated with zod and retried once; if it still fails, it's rejected.
- **Untrusted input is fenced.** Marketplace text, OCR'd screenshots and user notes are sanitized (zero-width and bidi characters stripped) and wrapped in random-named `<untrusted-*>` tags. Instruction-like phrases are flagged.
- **AI never produces numbers.** No prices, comparables or financial figures come from the AI. Valuation uses evidence; finance is deterministic.
- **Post-checks on AI text:**
  - Negotiation rewrites are rejected if they change the offer or add deceptive claims.
  - Generated listings get every known defect re-inserted, and invented specifications are removed.
- **Fallbacks everywhere.** Without `ANTHROPIC_API_KEY`, every AI task has a deterministic fallback, clearly labeled.

## Extending

- **New category.** Use Admin → *Add or edit a category* at runtime (stored in `product_categories`). Or add it to `BUILTIN_CATEGORIES` and run `npx tsx scripts/generate-seed.ts`.
- **New marketplace:**
  1. Implement `MarketplaceAdapter` using an official API or licensed feed.
  2. Register it in `marketplaces/registry.ts`.
  3. Add its id to `IMPLEMENTED_ADAPTERS`.
  4. Add a `MARKETPLACE_SOURCES` entry.
- **New plan or feature gate.** Edit `core/plans.ts` and `plan_config`, then guard with `route({ feature })` and `hasFeature()` in pages.
- **Native apps.** `src/lib/core` has no framework dependencies and can be shared. The `/api` routes form the backend.

## Security model summary

| Layer | Control |
|---|---|
| Transport | HSTS, X-Frame-Options DENY, nosniff, referrer and permissions policies |
| Auth | Supabase Auth with httpOnly cookies via `@supabase/ssr`. Callback `next` param is restricted to relative paths. |
| Authorization | API RBAC plus PostgreSQL RLS (`private.is_member`, `has_role`, `can_write`, `can_manage`). Owner role is protected. Platform-admin flag can't be self-assigned. |
| Data isolation | Every private row has `org_id`. Per-user tables (notifications, AI memory and conversations, watchlist) are keyed by `user_id = auth.uid()`. |
| Input | Zod on every route, size limits, image magic-byte checks, CSV formula-injection neutralization |
| Secrets | Only `NEXT_PUBLIC_*` reach the browser. The service role is used only in the worker, webhook and account deletion. |
| Abuse | Fixed-window rate limits: default, AI, auth and upload buckets |
| Audit | Append-only `audit_logs` via a `log_audit()` security-definer function |
| Billing | Live Stripe keys refused without an explicit latch. Webhook signature verified. Live events refused in test mode. |
