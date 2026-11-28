# Estimated infrastructure costs

Prices were checked in November 2026 and change often, so confirm them on each vendor's pricing page. Figures are USD per month.

| Component | Launch (≤1k users) | Growth (~10k users) | Notes |
|---|---|---|---|
| **Supabase** (DB, auth, storage) | $25 Pro (includes Micro compute credit) | $25 + $60–110 compute + storage overage | Pro is $25 per organization; first project included; 8 GB disk, then about $0.125/GB |
| **Vercel** (hosting, cron) | $20 per member (Pro) | $20/member + usage | Hobby tier is non-commercial only |
| **Redis** (Upstash or similar) | $0–10 | $10–50 | Optional; only needed for the BullMQ worker and distributed rate limits |
| **Anthropic API** (Claude Sonnet 5.5) | $50–300 | $500–3,000 | See the per-request estimates below |
| **Email** (Resend) | $0–20 | $20–90 | |
| **SMS** (Twilio) | pay per message | pay per message | Optional and opt-in |
| **Stripe** | No monthly fee; per-transaction fees | same | Test mode is free |
| **eBay API** | $0 | $0 | Free, within call limits |
| **Licensed data** (vehicle valuation, sold comps) | — | Varies widely; often $500+ | Needed for verified completed sales at scale |

## AI cost per operation

Rates for Claude Sonnet 5.5 (`claude-sonnet-5-5`, the default `ANTHROPIC_MODEL`), from [Anthropic's pricing page](https://platform.claude.com/docs/en/about-claude/pricing):

- $2 per million input tokens
- $10 per million output tokens
- Batch requests are half price
- Cached input is much cheaper

| Operation | ~Input tokens | ~Output tokens | ~Cost |
|---|---|---|---|
| Screenshot extraction (2 images) | 4,000 | 600 | $0.014 |
| Product identification (text + photo) | 2,500 | 700 | $0.012 |
| NL search parse | 1,200 | 200 | $0.004 |
| Advisor reply (with context) | 5,000 | 800 | $0.018 |
| Negotiation rewrite | 600 | 200 | $0.003 |
| Listing generation | 1,500 | 900 | $0.012 |

**Example user:** a Pro user doing about 300 screenshot or identify operations and 100 advisor messages a month costs roughly $6 in AI. That fits inside the suggested $49.99 price.

**Keeping AI costs down:**

- Enforce plan limits on `ai*` usage counters.
- Use prompt caching for the system prompt and category list.
- Run bulk jobs through the Batch API.
