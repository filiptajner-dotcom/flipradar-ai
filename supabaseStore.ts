import "server-only";
/**
 * Supabase-backed store. Every query runs with the signed-in user's JWT, so
 * PostgreSQL row-level security enforces organization isolation even if
 * application code had a bug. Org scoping below is defense in depth.
 */
import { supabaseServer } from "../supabase/server";
import { analyzeOpportunity, DEFAULT_PREFS } from "../core/analyze";
import { normalizeListing, listingFingerprint } from "../core/normalize";
import { demoListings, demoInventory } from "./demo";
import type { Comparable, NormalizedListing } from "../core/types";
import { userError, type AppNotification, type InventoryItem, type OpportunitySummary, type Profile, type Session, type Store } from "./types";
import type { PlanId } from "../core/plans";
import type { Role } from "../core/permissions";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw userError(r.error.message);
  return r.data;
}

const DEFAULT_PROFILE_PREFS: Profile["prefs"] = { ...DEFAULT_PREFS, purchasingBudget: 5000, maxPerItem: 2000, locationLabel: "", turnoverDays: 30, riskTolerance: "medium" };

function rowToListing(r: Row): NormalizedListing {
  return {
    id: r.id,
    source: r.source_id,
    sourceListingId: r.source_listing_id ?? undefined,
    url: r.url ?? undefined,
    title: r.title,
    description: r.description ?? undefined,
    categorySlug: r.category_slug,
    brand: r.brand ?? undefined,
    model: r.model ?? undefined,
    year: r.year ?? undefined,
    condition: r.condition ?? undefined,
    askingPrice: Number(r.asking_price),
    currency: r.currency,
    quantity: r.quantity,
    location: r.city || r.region || r.postal_code ? { city: r.city ?? undefined, region: r.region ?? undefined, postalCode: r.postal_code ?? undefined, lat: r.lat ?? undefined, lng: r.lng ?? undefined } : undefined,
    sellerType: r.seller_type,
    shippingAvailable: r.shipping_available ?? undefined,
    imageUrls: r.image_urls ?? [],
    attributes: r.attributes ?? {},
    listedAt: r.listed_at ?? undefined,
    lastCheckedAt: r.last_checked_at,
    origin: r.origin,
    fingerprint: r.fingerprint,
  };
}

function rowToComp(r: Row): Comparable {
  return { id: r.id, title: r.title, price: Number(r.price), evidence: r.evidence, condition: r.condition ?? undefined, observedAt: r.observed_at, source: r.source, url: r.url ?? undefined, location: r.location ?? undefined, origin: r.origin };
}

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
function rowToInventory(r: Row): InventoryItem {
  return {
    id: r.id,
    title: r.title,
    categorySlug: r.category_slug,
    brand: r.brand,
    stage: r.stage,
    quantity: r.quantity,
    purchasePrice: Number(r.purchase_price),
    purchaseDate: r.purchase_date,
    repairCost: Number(r.repair_cost),
    transportCost: Number(r.transport_cost),
    storageCost: Number(r.storage_cost),
    otherCost: Number(r.other_cost),
    listPrice: n(r.list_price),
    salePrice: n(r.sale_price),
    saleDate: r.sale_date,
    sellingFees: Number(r.selling_fees),
    estimatedResale: n(r.estimated_resale),
    estimatedProfit: n(r.estimated_profit),
    sku: r.sku,
    condition: r.condition,
    identifier: r.identifier,
    supplierId: r.supplier_id,
    locationId: r.location_id,
    notes: r.notes,
    listedOn: r.listed_on ?? [],
    customFields: r.custom_fields ?? {},
    isDemo: r.is_demo,
    createdAt: r.created_at,
  };
}

function inventoryToRow(i: Partial<InventoryItem>): Row {
  const m: Row = {
    title: i.title,
    category_slug: i.categorySlug,
    brand: i.brand,
    stage: i.stage,
    quantity: i.quantity,
    purchase_price: i.purchasePrice,
    purchase_date: i.purchaseDate,
    repair_cost: i.repairCost,
    transport_cost: i.transportCost,
    storage_cost: i.storageCost,
    other_cost: i.otherCost,
    list_price: i.listPrice,
    sale_price: i.salePrice,
    sale_date: i.saleDate,
    selling_fees: i.sellingFees,
    estimated_resale: i.estimatedResale,
    estimated_profit: i.estimatedProfit,
    sku: i.sku,
    condition: i.condition,
    identifier: i.identifier,
    supplier_id: i.supplierId,
    location_id: i.locationId,
    notes: i.notes,
    listed_on: i.listedOn,
    custom_fields: i.customFields,
  };
  Object.keys(m).forEach((k) => m[k] === undefined && delete m[k]);
  return m;
}

async function ctx() {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) throw userError("Not signed in", 401);
  const profile = must(await sb.from("profiles").select("*").eq("id", user.id).single()) as Row;
  const orgId: string = profile.active_org_id;
  return { sb, user, profile, orgId };
}

function toProfile(p: Row): Profile {
  return {
    displayName: p.display_name ?? "",
    onboardingCompleted: p.onboarding_completed,
    onboarding: p.onboarding ?? {},
    prefs: { ...DEFAULT_PROFILE_PREFS, ...(p.preferences ?? {}) },
    showDemoData: p.show_demo_data,
    memoryEnabled: p.memory_enabled,
  };
}

export const supabaseStore: Store = {
  mode: "supabase",

  async session(): Promise<Session | null> {
    try {
      const { sb, user, profile, orgId } = await ctx();
      const org = must(await sb.from("organizations").select("id,name,kind,plan").eq("id", orgId).single()) as Row;
      const mem = must(await sb.from("org_members").select("role").eq("org_id", orgId).eq("user_id", user.id).single()) as Row;
      return { userId: user.id, email: user.email ?? "", displayName: profile.display_name ?? user.email ?? "", orgId, orgName: org.name, orgKind: org.kind, role: mem.role, plan: org.plan, isPlatformAdmin: profile.is_platform_admin, isDemo: false };
    } catch {
      return null;
    }
  },

  async getProfile() {
    return toProfile((await ctx()).profile);
  },
  async updateProfile(p) {
    const { sb, user, profile } = await ctx();
    const cur = toProfile(profile);
    const patch: Row = {};
    if (p.displayName !== undefined) patch.display_name = p.displayName;
    if (p.onboardingCompleted !== undefined) patch.onboarding_completed = p.onboardingCompleted;
    if (p.onboarding) patch.onboarding = { ...cur.onboarding, ...p.onboarding };
    if (p.prefs) patch.preferences = { ...cur.prefs, ...p.prefs };
    if (p.showDemoData !== undefined) patch.show_demo_data = p.showDemoData;
    if (p.memoryEnabled !== undefined) patch.memory_enabled = p.memoryEnabled;
    const row = must(await sb.from("profiles").update(patch).eq("id", user.id).select("*").single()) as Row;
    return toProfile(row);
  },

  async listOpportunities() {
    const { sb, profile, orgId } = await ctx();
    const prefs = toProfile(profile).prefs;
    const rows = must(await sb.from("listings").select("*").or(`org_id.eq.${orgId},org_id.is.null`).eq("status", "active").order("created_at", { ascending: false }).limit(200)) as Row[];
    const ids = rows.map((r) => r.id);
    const comps = ids.length ? (must(await sb.from("comparable_sales").select("*").in("listing_id", ids)) as Row[]) : [];
    const byListing = new Map<string, Comparable[]>();
    comps.forEach((c) => byListing.set(c.listing_id, [...(byListing.get(c.listing_id) ?? []), rowToComp(c)]));
    const real: OpportunitySummary[] = rows.map((r) => {
      const listing = rowToListing(r);
      return { id: listing.id, listing, report: analyzeOpportunity(listing, byListing.get(listing.id) ?? [], prefs), isDemo: r.is_demo };
    });
    const demo: OpportunitySummary[] = profile.show_demo_data ? demoListings().map((d) => ({ id: d.listing.id, listing: d.listing, report: analyzeOpportunity(d.listing, d.comps, prefs, {}, { priceDrops: d.previousPrice ? 1 : 0 }), isDemo: true, previousPrice: d.previousPrice })) : [];
    return [...real, ...demo];
  },

  async getOpportunity(id) {
    if (id.startsWith("demo-")) {
      const d = demoListings().find((x) => x.listing.id === id);
      if (!d) return null;
      const prefs = await this.getProfile().then((p) => p.prefs);
      return { id, listing: d.listing, report: analyzeOpportunity(d.listing, d.comps, prefs, {}, { priceDrops: d.previousPrice ? 1 : 0 }), isDemo: true, previousPrice: d.previousPrice };
    }
    const { sb, profile } = await ctx();
    const r = (await sb.from("listings").select("*").eq("id", id).maybeSingle()).data as Row | null;
    if (!r) return null;
    const comps = (must(await sb.from("comparable_sales").select("*").eq("listing_id", id)) as Row[]).map(rowToComp);
    const listing = rowToListing(r);
    return { id, listing, report: analyzeOpportunity(listing, comps, toProfile(profile).prefs), isDemo: r.is_demo };
  },

  async createListing(raw, comps = []) {
    const { sb, user, orgId } = await ctx();
    const l = normalizeListing({ ...raw, origin: raw.origin === "demo" ? "user" : raw.origin ?? "user" });
    const row = must(
      await sb
        .from("listings")
        .insert({ org_id: orgId, created_by: user.id, source_id: l.source, source_listing_id: l.sourceListingId, url: l.url, title: l.title, description: l.description, category_slug: l.categorySlug, brand: l.brand, model: l.model, year: l.year, condition: l.condition, asking_price: l.askingPrice, currency: l.currency, quantity: l.quantity, city: l.location?.city, region: l.location?.region, postal_code: l.location?.postalCode, lat: l.location?.lat, lng: l.location?.lng, seller_type: l.sellerType, shipping_available: l.shippingAvailable, image_urls: l.imageUrls, attributes: l.attributes, fingerprint: listingFingerprint(l), listed_at: l.listedAt, origin: l.origin })
        .select("*")
        .single(),
    ) as Row;
    for (const c of comps) await this.addComparable(row.id, c);
    await this.audit("listing.create", "listings", row.id, { source: l.source });
    return (await this.getOpportunity(row.id))!;
  },
  async addComparable(listingId, c) {
    const { sb, orgId } = await ctx();
    const listing = must(await sb.from("listings").select("category_slug").eq("id", listingId).single()) as Row;
    must(await sb.from("comparable_sales").insert({ org_id: orgId, listing_id: listingId, category_slug: listing.category_slug, title: c.title, price: c.price, evidence: c.evidence === "verified_sale" ? "reported_sale" : c.evidence, condition: c.condition, observed_at: c.observedAt, source: c.source, url: c.url, location: c.location, origin: "user" }));
  },
  async removeComparable(_listingId, compId) {
    const { sb } = await ctx();
    must(await sb.from("comparable_sales").delete().eq("id", compId));
  },
  async compsFor(listingId) {
    if (listingId.startsWith("demo-")) return demoListings().find((d) => d.listing.id === listingId)?.comps ?? [];
    const { sb } = await ctx();
    return (must(await sb.from("comparable_sales").select("*").eq("listing_id", listingId)) as Row[]).map(rowToComp);
  },

  async listInventory() {
    const { sb, orgId, profile } = await ctx();
    const real = (must(await sb.from("inventory_items").select("*").eq("org_id", orgId).order("created_at", { ascending: false }).limit(2000)) as Row[]).map(rowToInventory);
    return profile.show_demo_data && real.length === 0 ? demoInventory() : real;
  },
  async upsertInventory(item) {
    const { sb, orgId, user } = await ctx();
    if (item.id && !item.id.startsWith("inv-")) {
      return rowToInventory(must(await sb.from("inventory_items").update(inventoryToRow(item)).eq("id", item.id).select("*").single()) as Row);
    }
    const row = must(await sb.from("inventory_items").insert({ ...inventoryToRow({ stage: "saved", ...item }), org_id: orgId, created_by: user.id }).select("*").single()) as Row;
    await this.audit("inventory.create", "inventory_items", row.id);
    return rowToInventory(row);
  },
  async moveInventory(id, stage) {
    const { sb } = await ctx();
    const patch: Row = { stage };
    const today = new Date().toISOString().slice(0, 10);
    const cur = must(await sb.from("inventory_items").select("purchase_date,sale_date,sale_price").eq("id", id).single()) as Row;
    if (stage === "sold" && cur.sale_price == null) throw userError("Enter a sale price before marking as sold.");
    if (stage === "purchased" && !cur.purchase_date) patch.purchase_date = today;
    if (stage === "sold" && !cur.sale_date) patch.sale_date = today;
    const row = must(await sb.from("inventory_items").update(patch).eq("id", id).select("*").single()) as Row;
    await this.audit("inventory.stage", "inventory_items", id, { stage });
    return rowToInventory(row);
  },
  async deleteInventory(id) {
    const { sb } = await ctx();
    must(await sb.from("inventory_items").delete().eq("id", id));
    await this.audit("inventory.delete", "inventory_items", id);
  },

  async listExpenses() {
    const { sb, orgId } = await ctx();
    return (must(await sb.from("expenses").select("*").eq("org_id", orgId).is("inventory_id", null).order("incurred_on", { ascending: false })) as Row[]).map((r) => ({ id: r.id, amount: Number(r.amount), date: r.incurred_on, category: r.category, notes: r.notes }));
  },
  async addExpense(e) {
    const { sb, orgId, user } = await ctx();
    must(await sb.from("expenses").insert({ org_id: orgId, amount: e.amount, incurred_on: e.date, category: e.category, notes: e.notes, created_by: user.id }));
  },

  async listSavedSearches() {
    const { sb, user } = await ctx();
    return (must(await sb.from("saved_searches").select("*").eq("user_id", user.id).order("created_at", { ascending: false })) as Row[]).map((r) => ({ id: r.id, name: r.name, naturalQuery: r.natural_query, filters: r.filters, alertsEnabled: r.alerts_enabled, channels: r.channels, frequency: r.frequency, minDealScore: r.min_deal_score, lastRunAt: r.last_run_at, createdAt: r.created_at }));
  },
  async saveSearch(s) {
    const { sb, orgId, user } = await ctx();
    const row = { org_id: orgId, user_id: user.id, name: s.name, natural_query: s.naturalQuery, filters: s.filters, alerts_enabled: s.alertsEnabled, channels: s.channels, frequency: s.frequency, min_deal_score: s.minDealScore };
    const r = (s.id ? must(await sb.from("saved_searches").update(row).eq("id", s.id).select("*").single()) : must(await sb.from("saved_searches").insert(row).select("*").single())) as Row;
    return { id: r.id, name: r.name, naturalQuery: r.natural_query, filters: r.filters, alertsEnabled: r.alerts_enabled, channels: r.channels, frequency: r.frequency, minDealScore: r.min_deal_score, lastRunAt: r.last_run_at, createdAt: r.created_at };
  },
  async deleteSavedSearch(id) {
    const { sb } = await ctx();
    must(await sb.from("saved_searches").delete().eq("id", id));
  },

  async listWatchlist() {
    const { sb, user } = await ctx();
    return (must(await sb.from("watchlist_items").select("*").eq("user_id", user.id)) as Row[]).map((r) => ({ id: r.id, listingId: r.listing_id, targetPrice: n(r.target_price), lastSeenPrice: n(r.last_seen_price), createdAt: r.created_at }));
  },
  async watch(listingId, targetPrice) {
    if (listingId.startsWith("demo-")) throw userError("Demo listings can't be watched in connected mode — import a real listing first.");
    const { sb, orgId, user } = await ctx();
    const l = must(await sb.from("listings").select("asking_price").eq("id", listingId).single()) as Row;
    const r = must(await sb.from("watchlist_items").upsert({ org_id: orgId, user_id: user.id, listing_id: listingId, target_price: targetPrice, last_seen_price: l.asking_price }, { onConflict: "user_id,listing_id" }).select("*").single()) as Row;
    return { id: r.id, listingId, targetPrice: n(r.target_price), lastSeenPrice: n(r.last_seen_price), createdAt: r.created_at };
  },
  async unwatch(id) {
    const { sb } = await ctx();
    must(await sb.from("watchlist_items").delete().or(`id.eq.${id},listing_id.eq.${id}`));
  },

  async listNotifications() {
    const { sb, user } = await ctx();
    return (must(await sb.from("notifications").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(200)) as Row[]).map((r): AppNotification => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, listingId: r.listing_id, readAt: r.read_at, createdAt: r.created_at, dedupeKey: r.dedupe_key }));
  },
  async addNotifications() {
    // Notifications are created by the service-role worker (src/lib/jobs/monitor.ts).
    return 0;
  },
  async markNotificationsRead(ids) {
    const { sb, user } = await ctx();
    const q = sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);
    must(await (ids === "all" ? q : q.in("id", ids)));
  },

  async listSuppliers() {
    const { sb, orgId } = await ctx();
    return (must(await sb.from("suppliers").select("*").eq("org_id", orgId).order("name")) as Row[]).map((r) => ({ id: r.id, name: r.name, kind: r.kind, contactName: r.contact_name, email: r.email, phone: r.phone, notes: r.notes, rating: r.rating }));
  },
  async upsertSupplier(s) {
    const { sb, orgId } = await ctx();
    const row = { org_id: orgId, name: s.name, kind: s.kind, contact_name: s.contactName, email: s.email, phone: s.phone, notes: s.notes, rating: s.rating };
    const r = (s.id ? must(await sb.from("suppliers").update(row).eq("id", s.id).select("*").single()) : must(await sb.from("suppliers").insert(row).select("*").single())) as Row;
    return { id: r.id, name: r.name, kind: r.kind, contactName: r.contact_name, email: r.email, phone: r.phone, notes: r.notes, rating: r.rating };
  },
  async deleteSupplier(id) {
    const { sb } = await ctx();
    must(await sb.from("suppliers").delete().eq("id", id));
  },

  async listMembers() {
    const { sb, orgId } = await ctx();
    const rows = must(await sb.rpc("org_member_directory", { p_org: orgId })) as Row[];
    const invites = must(await sb.from("org_invitations").select("email, role").eq("org_id", orgId).is("accepted_at", null)) as Row[];
    return [
      ...rows.map((r) => ({ userId: r.user_id, email: r.email ?? "", displayName: r.display_name ?? r.email ?? r.user_id.slice(0, 8), role: r.role as Role })),
      ...(invites ?? []).map((i) => ({ userId: `invite:${i.email}`, email: i.email, displayName: i.email, role: i.role as Role, pending: true })),
    ];
  },
  async inviteMember(email, role) {
    const { sb, orgId, user } = await ctx();
    must(await sb.from("org_invitations").insert({ org_id: orgId, email, role, invited_by: user.id }));
    await this.audit("member.invite", "org_invitations", email, { role });
  },
  async updateMemberRole(userId, role) {
    const { sb, orgId } = await ctx();
    must(await sb.from("org_members").update({ role }).eq("org_id", orgId).eq("user_id", userId));
    await this.audit("member.role", "org_members", userId, { role });
  },
  async removeMember(userId) {
    const { sb, orgId } = await ctx();
    if (userId.startsWith("invite:")) must(await sb.from("org_invitations").delete().eq("org_id", orgId).eq("email", userId.slice(7)));
    else must(await sb.from("org_members").delete().eq("org_id", orgId).eq("user_id", userId));
  },

  async listPurchaseRequests() {
    const { sb, orgId } = await ctx();
    return (must(await sb.from("purchase_requests").select("*").eq("org_id", orgId).order("created_at", { ascending: false })) as Row[]).map((r) => ({ id: r.id, title: r.title, amount: Number(r.amount), status: r.status, requestedBy: r.requested_by, decidedBy: r.decided_by, createdAt: r.created_at }));
  },
  async createPurchaseRequest(title, amount) {
    const { sb, orgId, user } = await ctx();
    const r = must(await sb.from("purchase_requests").insert({ org_id: orgId, title, amount, requested_by: user.id }).select("*").single()) as Row;
    return { id: r.id, title: r.title, amount: Number(r.amount), status: r.status, requestedBy: r.requested_by, createdAt: r.created_at };
  },
  async decidePurchaseRequest(id, decision) {
    const { sb, user } = await ctx();
    must(await sb.from("purchase_requests").update({ status: decision, decided_by: user.id, decided_at: new Date().toISOString() }).eq("id", id));
    await this.audit(`purchase.${decision}`, "purchase_requests", id);
  },

  async listMemory() {
    const { sb, user } = await ctx();
    return (must(await sb.from("ai_memory").select("*").eq("user_id", user.id)) as Row[]).map((r) => ({ key: r.key, value: r.value, kind: r.kind, source: r.source, updatedAt: r.updated_at }));
  },
  async upsertMemory(key, value, kind = "fact", source = "user") {
    const { sb, user, orgId, profile } = await ctx();
    if (!profile.memory_enabled) throw userError("AI memory is off. Enable it in Settings → Privacy first.");
    must(await sb.from("ai_memory").upsert({ user_id: user.id, org_id: orgId, key, value, kind, source, updated_at: new Date().toISOString() }, { onConflict: "user_id,org_id,key" }));
  },
  async deleteMemory(key) {
    const { sb, user } = await ctx();
    const q = sb.from("ai_memory").delete().eq("user_id", user.id);
    must(await (key === "all" ? q : q.eq("key", key)));
  },

  async chatHistory() {
    const { sb, user } = await ctx();
    const conv = (await sb.from("ai_conversations").select("id").eq("user_id", user.id).order("updated_at", { ascending: false }).limit(1).maybeSingle()).data as Row | null;
    if (!conv) return [];
    return (must(await sb.from("ai_messages").select("role,content,created_at").eq("conversation_id", conv.id).order("id").limit(200)) as Row[]).map((m) => ({ role: m.role, content: m.content, createdAt: m.created_at }));
  },
  async appendChat(msgs) {
    const { sb, user, orgId } = await ctx();
    let conv = (await sb.from("ai_conversations").select("id").eq("user_id", user.id).order("updated_at", { ascending: false }).limit(1).maybeSingle()).data as Row | null;
    if (!conv) conv = must(await sb.from("ai_conversations").insert({ user_id: user.id, org_id: orgId, title: msgs[0]?.content.slice(0, 60) ?? "Conversation" }).select("id").single()) as Row;
    must(await sb.from("ai_messages").insert(msgs.map((m) => ({ conversation_id: conv!.id, user_id: user.id, role: m.role, content: m.content }))));
    await sb.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conv.id);
  },
  async clearChat() {
    const { sb, user } = await ctx();
    must(await sb.from("ai_conversations").delete().eq("user_id", user.id));
  },

  async listAudit() {
    const { sb, orgId } = await ctx();
    return (must(await sb.from("audit_logs").select("*").eq("org_id", orgId).order("created_at", { ascending: false }).limit(300)) as Row[]).map((r) => ({ id: String(r.id), action: r.action, entity: r.entity, entityId: r.entity_id, actor: r.actor_id, createdAt: r.created_at, metadata: r.metadata }));
  },
  async audit(action, entity, entityId, metadata) {
    try {
      const { sb, orgId } = await ctx();
      await sb.rpc("log_audit", { p_org: orgId, p_action: action, p_entity: entity, p_entity_id: entityId ?? null, p_metadata: metadata ?? {} });
    } catch {
      /* auditing must never break the user action */
    }
  },

  async categoryOverrides() {
    const { sb } = await ctx();
    return (must(await sb.from("product_categories").select("definition,enabled").eq("is_builtin", false)) as Row[]).map((r) => ({ ...r.definition, enabled: r.enabled }));
  },
  async upsertCategory(def) {
    const { sb } = await ctx();
    must(await sb.from("product_categories").upsert({ slug: def.slug, name: def.name, group_name: def.group, definition: def, enabled: def.enabled, is_builtin: false }));
    await this.audit("category.upsert", "product_categories", def.slug);
  },

  async incrementUsage(metric) {
    const { sb, orgId } = await ctx();
    const r = await sb.rpc("increment_usage", { p_org: orgId, p_metric: metric });
    return (r.data as number) ?? 0;
  },
  async setPlan(_plan: PlanId) {
    throw userError("Plans change through Stripe Checkout in connected mode.");
  },

  async exportAll() {
    const { sb, user, orgId } = await ctx();
    const tables = ["profiles", "inventory_items", "expenses", "saved_searches", "watchlist_items", "notifications", "suppliers", "ai_memory", "ai_messages", "listings", "deal_analyses", "transactions"];
    const out: Record<string, unknown> = { exportedAt: new Date().toISOString(), userId: user.id, orgId };
    for (const t of tables) out[t] = (await sb.from(t).select("*").limit(10000)).data ?? [];
    return out;
  },
  async deleteAccountData() {
    const { sb, user } = await ctx();
    // User-owned rows; deleting the auth user itself requires the service role (see /api/account/delete).
    for (const t of ["ai_memory", "ai_conversations", "notifications", "watchlist_items", "saved_searches", "push_subscriptions"]) await sb.from(t).delete().eq("user_id", user.id);
  },
};
