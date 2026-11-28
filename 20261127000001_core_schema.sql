-- ════════════════════════════════════════════════════════════════════════
-- FlipRadar AI — core schema
-- Multi-tenant: every private row belongs to an organization (personal
-- accounts get an auto-created personal org). Row-level security enforces
-- complete separation between organizations.
-- ════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;
create schema if not exists private;

-- ── Enums ───────────────────────────────────────────────────────────────
create type public.app_role as enum ('owner', 'admin', 'manager', 'buyer', 'viewer');
create type public.org_kind as enum ('personal', 'business');
create type public.plan_id as enum ('free', 'starter', 'pro', 'business', 'enterprise');
create type public.inventory_stage as enum (
  'discovered','saved','contacted','negotiating','purchased','in_transit','inspecting',
  'repairing','preparing','listed','reserved','sold','returned','archived');
create type public.evidence_type as enum ('verified_sale','reported_sale','active_listing','retail_price','ai_estimate');
create type public.item_condition as enum ('new','like_new','excellent','good','fair','poor','for_parts');
create type public.data_origin as enum ('demo','user','integration','ai');
create type public.job_status as enum ('queued','running','succeeded','failed','dead');
create type public.integration_status as enum ('operational','degraded','down','requires_credentials','shortcut_only','not_available');

-- ── Shared trigger: updated_at ──────────────────────────────────────────
create or replace function private.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

-- ── Identity & organizations ───────────────────────────────────────────
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  kind public.org_kind not null default 'personal',
  plan public.plan_id not null default 'free',
  settings jsonb not null default '{}'::jsonb,
  purchase_approval_thresholds jsonb not null default '{"buyer": 1000}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 120),
  active_org_id uuid references public.organizations(id) on delete set null,
  onboarding_completed boolean not null default false,
  onboarding jsonb not null default '{}'::jsonb,
  preferences jsonb not null default '{}'::jsonb,  -- minProfit, minRoiPct, radius, home, style, weights…
  memory_enabled boolean not null default false,   -- AI memory requires explicit consent
  show_demo_data boolean not null default true,
  is_platform_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.org_members (
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null default 'viewer',
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index org_members_user_idx on public.org_members(user_id);

create table public.org_invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role public.app_role not null default 'buyer' check (role <> 'owner'),
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  invited_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz not null default now() + interval '14 days',
  created_at timestamptz not null default now()
);

-- Custom per-role permission overrides (base matrix lives in app code).
create table public.role_permissions (
  org_id uuid not null references public.organizations(id) on delete cascade,
  role public.app_role not null,
  permission text not null,
  allowed boolean not null,
  primary key (org_id, role, permission)
);

create table public.business_locations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  address text,
  city text, region text, postal_code text, country text default 'US',
  lat double precision, lng double precision,
  created_at timestamptz not null default now()
);
create index business_locations_org_idx on public.business_locations(org_id);

-- ── RLS helpers (security definer, fixed search_path) ───────────────────
create or replace function private.is_member(target_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.org_members m where m.org_id = target_org and m.user_id = auth.uid());
$$;

create or replace function private.has_role(target_org uuid, roles public.app_role[]) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.org_members m where m.org_id = target_org and m.user_id = auth.uid() and m.role = any(roles));
$$;

create or replace function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select p.is_platform_admin from public.profiles p where p.id = auth.uid()), false);
$$;

-- Writers = everyone except viewers
create or replace function private.can_write(target_org uuid) returns boolean
language sql stable as $$ select private.has_role(target_org, array['owner','admin','manager','buyer']::public.app_role[]); $$;
create or replace function private.can_manage(target_org uuid) returns boolean
language sql stable as $$ select private.has_role(target_org, array['owner','admin','manager']::public.app_role[]); $$;
create or replace function private.is_admin(target_org uuid) returns boolean
language sql stable as $$ select private.has_role(target_org, array['owner','admin']::public.app_role[]); $$;

grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;

-- ── New user bootstrap: profile + personal org + owner membership ───────
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare new_org uuid;
begin
  insert into public.organizations (name, kind, created_by)
  values (coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), split_part(new.email, '@', 1)) || '''s workspace', 'personal', new.id)
  returning id into new_org;
  insert into public.org_members (org_id, user_id, role) values (new_org, new.id, 'owner');
  insert into public.profiles (id, display_name, active_org_id)
  values (new.id, nullif(new.raw_user_meta_data->>'display_name', ''), new_org);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function private.handle_new_user();

-- ── Catalog (shared, admin-managed) ─────────────────────────────────────
create table public.product_categories (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,60}$'),
  name text not null,
  group_name text not null,
  definition jsonb not null,           -- attributes, valuation, defaults, risks, checklist, sources…
  enabled boolean not null default true,
  is_builtin boolean not null default false,
  sort_order int not null default 100,
  updated_at timestamptz not null default now()
);

create table public.category_attributes (
  category_slug text not null references public.product_categories(slug) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]{1,60}$'),
  label text not null,
  data_type text not null check (data_type in ('text','number','boolean','select')),
  options text[],
  unit text,
  value_driver boolean not null default false,
  primary key (category_slug, key)
);

create table public.industry_profiles (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  business_model text not null default 'individual',
  category_slugs text[] not null default '{}',
  answers jsonb not null default '{}'::jsonb,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index industry_profiles_org_idx on public.industry_profiles(org_id);

create table public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  notification_channels text[] not null default '{in_app}',
  notification_frequency text not null default 'instant' check (notification_frequency in ('instant','hourly','daily')),
  min_alert_score int not null default 65 check (min_alert_score between 0 and 100),
  quiet_hours jsonb,
  dashboard_layout jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.marketplace_sources (
  id text primary key check (id ~ '^[a-z0-9_-]{2,40}$'),
  name text not null,
  kind text not null,                 -- general, vehicles, fashion, auction, wholesale…
  access_method text not null,        -- official_api | licensed_feed | manual | shortcut
  status public.integration_status not null default 'not_available',
  search_url_template text,
  config jsonb not null default '{}'::jsonb,
  polling_interval_seconds int not null default 900 check (polling_interval_seconds >= 60),
  terms_notes text,
  updated_at timestamptz not null default now()
);

create table public.integration_health (
  id bigserial primary key,
  source_id text not null references public.marketplace_sources(id) on delete cascade,
  status public.integration_status not null,
  last_success_at timestamptz,
  last_error text,
  latency_ms int,
  checked_at timestamptz not null default now()
);
create index integration_health_source_idx on public.integration_health(source_id, checked_at desc);

-- ── Listings & research ─────────────────────────────────────────────────
-- org_id NULL  → integration/demo data shared with all signed-in users (written by service role only)
-- org_id SET   → private import (manual, CSV, screenshot, URL)
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  source_id text not null,
  source_listing_id text,
  url text check (url is null or url ~* '^https?://'),
  title text not null check (char_length(title) between 2 and 300),
  description text check (char_length(description) <= 20000),
  category_slug text not null references public.product_categories(slug),
  brand text, model text, year int check (year between 1880 and 2100),
  condition public.item_condition,
  asking_price numeric(14,2) not null check (asking_price >= 0),
  currency char(3) not null default 'USD',
  quantity int not null default 1 check (quantity >= 1),
  city text, region text, postal_code text, country text,
  lat double precision, lng double precision,
  seller_type text not null default 'unknown',
  shipping_available boolean,
  image_urls text[] not null default '{}',
  attributes jsonb not null default '{}'::jsonb,
  fingerprint text not null,
  duplicate_group uuid,
  listed_at timestamptz,
  last_checked_at timestamptz not null default now(),
  auction_ends_at timestamptz,
  status text not null default 'active' check (status in ('active','sold','removed','expired')),
  origin public.data_origin not null default 'user',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index listings_source_uid on public.listings(source_id, source_listing_id) where source_listing_id is not null and org_id is null;
create index listings_org_idx on public.listings(org_id);
create index listings_category_price_idx on public.listings(category_slug, asking_price);
create index listings_fingerprint_idx on public.listings(fingerprint);
create index listings_checked_idx on public.listings(last_checked_at desc);

create table public.listing_price_history (
  id bigserial primary key,
  listing_id uuid not null references public.listings(id) on delete cascade,
  price numeric(14,2) not null check (price >= 0),
  observed_at timestamptz not null default now()
);
create index listing_price_history_idx on public.listing_price_history(listing_id, observed_at desc);

create table public.product_identifications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  listing_id uuid references public.listings(id) on delete cascade,
  input_kind text not null check (input_kind in ('photo','screenshot','text','barcode','vin','serial','model_number')),
  result jsonb not null,               -- validated AI output (see src/lib/ai/schemas.ts)
  confidence int check (confidence between 0 and 100),
  user_corrected boolean not null default false,
  corrections jsonb,
  model text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index product_identifications_org_idx on public.product_identifications(org_id);

create table public.comparable_sales (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete cascade,   -- null = shared licensed/demo data
  listing_id uuid references public.listings(id) on delete cascade,     -- comps attached to a specific analysis
  category_slug text not null references public.product_categories(slug),
  title text not null,
  price numeric(14,2) not null check (price > 0),
  evidence public.evidence_type not null,
  condition public.item_condition,
  observed_at timestamptz not null,
  source text not null,
  url text,
  location text,
  attributes jsonb not null default '{}'::jsonb,
  origin public.data_origin not null default 'user',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index comparable_sales_lookup_idx on public.comparable_sales(category_slug, observed_at desc);
create index comparable_sales_org_idx on public.comparable_sales(org_id);
create index comparable_sales_listing_idx on public.comparable_sales(listing_id);
create index comparable_sales_title_trgm_idx on public.comparable_sales using gin (to_tsvector('simple', title));

create table public.product_valuations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  listing_id uuid references public.listings(id) on delete cascade,
  conservative numeric(14,2), expected numeric(14,2), optimistic numeric(14,2),
  wholesale numeric(14,2), quick_sale numeric(14,2), retail numeric(14,2),
  confidence int not null check (confidence between 0 and 100),
  result jsonb not null,
  created_at timestamptz not null default now()
);
create index product_valuations_org_idx on public.product_valuations(org_id, created_at desc);

create table public.deal_analyses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  listing_id uuid references public.listings(id) on delete set null,
  title text not null,
  category_slug text not null,
  asking_price numeric(14,2) not null,
  expected_resale numeric(14,2),
  net_profit numeric(14,2),
  roi_pct numeric(9,2),
  max_purchase_price numeric(14,2),
  confidence int,
  risk_level text,
  report jsonb not null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index deal_analyses_org_idx on public.deal_analyses(org_id, created_at desc);

create table public.deal_scores (
  analysis_id uuid primary key references public.deal_analyses(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  score int not null check (score between 0 and 100),
  label text not null,
  factors jsonb not null,
  penalties jsonb not null default '[]'::jsonb,
  weights_version text not null default 'v1',
  created_at timestamptz not null default now()
);
create index deal_scores_org_score_idx on public.deal_scores(org_id, score desc);

create table public.custom_scoring_models (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  weights jsonb not null,
  category_slugs text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- ── Searches, watchlists, notifications ─────────────────────────────────
create table public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  natural_query text,
  filters jsonb not null default '{}'::jsonb,
  alerts_enabled boolean not null default false,
  channels text[] not null default '{in_app}',
  frequency text not null default 'instant' check (frequency in ('instant','hourly','daily')),
  min_deal_score int check (min_deal_score between 0 and 100),
  max_price numeric(14,2),
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index saved_searches_alerts_idx on public.saved_searches(alerts_enabled, last_run_at) where alerts_enabled;
create index saved_searches_user_idx on public.saved_searches(user_id);

create table public.watchlist_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  target_price numeric(14,2),
  last_seen_price numeric(14,2),
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, listing_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid references public.organizations(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  listing_id uuid references public.listings(id) on delete set null,
  saved_search_id uuid references public.saved_searches(id) on delete set null,
  dedupe_key text not null,
  channels text[] not null default '{in_app}',
  delivery jsonb not null default '{}'::jsonb,   -- per-channel status
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_unread_idx on public.notifications(user_id, created_at desc) where read_at is null;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  created_at timestamptz not null default now()
);

-- ── Inventory & operations ──────────────────────────────────────────────
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  kind text,                           -- auction, wholesaler, private, dealer, liquidator…
  contact_name text, email text, phone text, website text,
  notes text,
  rating int check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index suppliers_org_idx on public.suppliers(org_id);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  email text, phone text, notes text,
  created_at timestamptz not null default now()
);
create index customers_org_idx on public.customers(org_id);

create table public.customer_inquiries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  inventory_id uuid,
  channel text, message text not null,
  status text not null default 'open' check (status in ('open','replied','closed')),
  assigned_to uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid references public.business_locations(id) on delete set null,
  assigned_to uuid references auth.users(id) on delete set null,
  listing_id uuid references public.listings(id) on delete set null,
  analysis_id uuid references public.deal_analyses(id) on delete set null,
  supplier_id uuid references public.suppliers(id) on delete set null,
  sku text,
  title text not null check (char_length(title) between 1 and 300),
  category_slug text not null references public.product_categories(slug),
  brand text, model text,
  identifier text,                    -- VIN / serial / IMEI
  condition public.item_condition,
  stage public.inventory_stage not null default 'discovered',
  quantity int not null default 1 check (quantity >= 1),
  purchase_price numeric(14,2) not null default 0 check (purchase_price >= 0),
  purchase_date date,
  repair_cost numeric(14,2) not null default 0 check (repair_cost >= 0),
  transport_cost numeric(14,2) not null default 0 check (transport_cost >= 0),
  storage_cost numeric(14,2) not null default 0 check (storage_cost >= 0),
  other_cost numeric(14,2) not null default 0 check (other_cost >= 0),
  list_price numeric(14,2) check (list_price >= 0),
  listed_on text[],
  sale_price numeric(14,2) check (sale_price >= 0),
  sale_date date,
  selling_fees numeric(14,2) not null default 0 check (selling_fees >= 0),
  estimated_resale numeric(14,2),
  estimated_profit numeric(14,2),
  photos text[] not null default '{}',
  documents jsonb not null default '[]'::jsonb,
  notes text,
  custom_fields jsonb not null default '{}'::jsonb,
  is_demo boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sale_requires_price check (stage <> 'sold' or sale_price is not null)
);
create index inventory_org_stage_idx on public.inventory_items(org_id, stage);
create index inventory_org_category_idx on public.inventory_items(org_id, category_slug);
create unique index inventory_org_sku_uid on public.inventory_items(org_id, sku) where sku is not null;

create table public.inventory_events (
  id bigserial primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  inventory_id uuid not null references public.inventory_items(id) on delete cascade,
  from_stage public.inventory_stage,
  to_stage public.inventory_stage not null,
  actor_id uuid references auth.users(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index inventory_events_item_idx on public.inventory_events(inventory_id, created_at);

create table public.custom_field_definitions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  entity text not null check (entity in ('inventory','supplier','customer')),
  key text not null check (key ~ '^[a-z0-9_]{1,60}$'),
  label text not null,
  data_type text not null check (data_type in ('text','number','boolean','select','date')),
  options text[],
  unique (org_id, entity, key)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  inventory_id uuid references public.inventory_items(id) on delete cascade,  -- null = operating expense
  category text not null,
  amount numeric(14,2) not null check (amount >= 0),
  incurred_on date not null default current_date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index expenses_org_date_idx on public.expenses(org_id, incurred_on);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  inventory_id uuid references public.inventory_items(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  supplier_id uuid references public.suppliers(id) on delete set null,
  kind text not null check (kind in ('purchase','sale','refund','adjustment')),
  amount numeric(14,2) not null,
  fees numeric(14,2) not null default 0,
  occurred_on date not null default current_date,
  marketplace text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index transactions_org_date_idx on public.transactions(org_id, occurred_on);

create table public.purchase_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  analysis_id uuid references public.deal_analyses(id) on delete set null,
  title text not null,
  amount numeric(14,2) not null check (amount >= 0),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  requested_by uuid not null references auth.users(id) on delete cascade,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);

-- ── AI ──────────────────────────────────────────────────────────────────
create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  title text not null default 'New conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.ai_messages (
  id bigserial primary key,
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index ai_messages_conv_idx on public.ai_messages(conversation_id, id);

-- Persistent AI memory. Only written when profiles.memory_enabled = true.
create table public.ai_memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_.]{1,80}$'),
  value jsonb not null,
  kind text not null default 'fact' check (kind in ('fact','preference','derived_insight')),
  source text not null default 'user',       -- user | onboarding | transactions | conversation
  updated_at timestamptz not null default now(),
  unique (user_id, org_id, key)
);

-- ── Billing & usage ─────────────────────────────────────────────────────
create table public.subscriptions (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  plan public.plan_id not null default 'free',
  status text not null default 'inactive',
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  livemode boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.plan_config (
  plan public.plan_id primary key,
  definition jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.usage_counters (
  org_id uuid not null references public.organizations(id) on delete cascade,
  period char(7) not null,              -- YYYY-MM
  metric text not null,
  count int not null default 0 check (count >= 0),
  primary key (org_id, period, metric)
);

-- ── Background jobs & audit ─────────────────────────────────────────────
create table public.background_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  status public.job_status not null default 'queued',
  attempts int not null default 0,
  max_attempts int not null default 5,
  run_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  last_error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index background_jobs_ready_idx on public.background_jobs(status, run_at) where status = 'queued';

create table public.audit_logs (
  id bigserial primary key,
  org_id uuid references public.organizations(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  ip inet,
  created_at timestamptz not null default now()
);
create index audit_logs_org_idx on public.audit_logs(org_id, created_at desc);

-- Append-only audit: callable by members; actor is always auth.uid().
create or replace function public.log_audit(p_org uuid, p_action text, p_entity text, p_entity_id text, p_metadata jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_org is not null and not private.is_member(p_org) then raise exception 'not a member of org'; end if;
  insert into public.audit_logs (org_id, actor_id, action, entity, entity_id, metadata)
  values (p_org, auth.uid(), left(p_action, 80), left(p_entity, 80), left(p_entity_id, 120), coalesce(p_metadata, '{}'::jsonb));
end $$;

-- Usage metering (atomic increment, returns new count)
create or replace function public.increment_usage(p_org uuid, p_metric text) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare c int;
begin
  if not private.is_member(p_org) then raise exception 'not a member of org'; end if;
  insert into public.usage_counters (org_id, period, metric, count)
  values (p_org, to_char(now(), 'YYYY-MM'), p_metric, 1)
  on conflict (org_id, period, metric) do update set count = public.usage_counters.count + 1
  returning count into c;
  return c;
end $$;

-- Inventory stage transitions are logged automatically.
create or replace function private.log_inventory_stage() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    insert into public.inventory_events (org_id, inventory_id, from_stage, to_stage, actor_id)
    values (new.org_id, new.id, case when tg_op = 'UPDATE' then old.stage end, new.stage, auth.uid());
  end if;
  return new;
end $$;
create trigger inventory_stage_log after insert or update of stage on public.inventory_items
for each row execute function private.log_inventory_stage();

-- Price history on listing price change
create or replace function private.log_listing_price() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' or new.asking_price is distinct from old.asking_price then
    insert into public.listing_price_history (listing_id, price) values (new.id, new.asking_price);
  end if;
  return new;
end $$;
create trigger listing_price_log after insert or update of asking_price on public.listings
for each row execute function private.log_listing_price();

-- updated_at triggers
do $$ declare t text; begin
  foreach t in array array['organizations','profiles','industry_profiles','listings','saved_searches','suppliers','inventory_items','ai_conversations']
  loop execute format('create trigger %I_touch before update on public.%I for each row execute function private.touch_updated_at()', t, t); end loop;
end $$;
