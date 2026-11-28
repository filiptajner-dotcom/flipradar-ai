# HTTP API

**Basics**

- All endpoints are JSON and require a session. The exceptions are the Stripe webhook and the cron route, which has its own secret.
- Errors look like `{ "error": string, "details"?: object }`.
- Status codes:
  - 400: invalid input
  - 401: unauthenticated
  - 402: plan upgrade required (`details.requiredPlan`)
  - 403: role forbids the action
  - 409: conflict
  - 413: payload too large
  - 422: prohibited item
  - 429: rate limited
  - 503: integration not configured

| Method & path | Body / query | Returns |
|---|---|---|
| `GET /api/listings` | none | `{ opportunities: OpportunitySummaryRow[] }` with score, profit, ROI, confidence and risk |
| `POST /api/listings` | `{ kind:"single", listing: RawListing, comps?: Comp[] }` or `{ kind:"csv", csv }` | `{ id }` or `{ created, ids, errors[] }` |
| `POST /api/listings/comps` | `{ listingId, title, price, evidence: reported_sale\|active_listing\|retail_price, observedAt, source, url?, condition? }` | `{ ok }` |
| `DELETE /api/listings/comps` | `{ listingId, compId }` | `{ ok }` |
| `POST /api/analyze` | `{ id, costs?, overrides? }` | Full `OpportunityReport` |
| `POST /api/search` | `{ q }` (natural language) or `{ filters: SearchFilters }` | `{ filters, understood[], parser, results[], live[], shortcuts[] }` |
| `POST /api/ai` | `task` is one of: `identify` (text and/or images), `screenshot` (images), `extract_text`, `negotiate`, `listing` | `{ data, source: "ai"\|"rules", injectionWarnings[] }` |
| `GET/POST/DELETE /api/advisor` | POST `{ message }` | history, `{ reply, source }`, or `{ ok }` |
| `GET /api/vin?vin=` | none | `{ validation, decode }` (NHTSA vPIC) |
| `GET /api/inventory` | `?format=csv` | `{ items }` or CSV |
| `POST /api/inventory` | `op` is one of: `upsert`, `stage`, `delete`, `import` (csv) | item or result |
| `POST /api/workspace` | `op` is one of the workspace operations listed below | varies |
| `GET/PATCH /api/profile` | PATCH `{ displayName?, onboarding?, prefs?, showDemoData?, memoryEnabled? }` | `{ profile }` |
| `POST /api/allocation` | `{ budget, cashReservePct?, monthlyOperatingExpenses?, maxConcentrationPct?, maxItems?, riskAversion?, ids? }` | `AllocationResult` |
| `GET /api/reports?type=monthly\|category\|brand\|aging\|estimates&days=` | none | CSV |
| `POST /api/billing` | `{ action: checkout\|portal\|demo_switch, plan? }` | `{ url }` or `{ ok }` |
| `POST /api/stripe/webhook` | Stripe-signed body | `{ received }` |
| `GET /api/cron/monitor` | `Authorization: Bearer $CRON_SECRET` | Monitor report |
| `POST /api/admin` | Category definition (platform admins only) | `{ category }` |
| `GET /api/account` | none | JSON export of all user data |
| `POST /api/account` | `{ confirm: "DELETE" }` | `{ ok }` |

**Workspace operations** (`op` values for `POST /api/workspace`):

- Saved searches: `search.save`, `search.delete`
- Watchlist: `watch.add`, `watch.remove`
- Notifications: `notifications.read`
- Suppliers: `supplier.save`, `supplier.delete`
- Expenses: `expense.add`
- Team: `team.invite`, `team.role`, `team.remove`
- Purchase approvals: `purchase.request`, `purchase.decide`
- AI memory: `memory.set`, `memory.delete`

Schemas for every body are the zod definitions in each `route.ts`.
