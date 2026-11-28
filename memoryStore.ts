/**
 * In-memory store used in DEMO MODE (no Supabase configured). Single demo
 * user, data resets when the server restarts. Mirrors the Supabase store's
 * behavior so every page is fully functional for evaluation.
 */
import { analyzeOpportunity, DEFAULT_PREFS } from "../core/analyze";
import { normalizeListing } from "../core/normalize";
import type { Comparable, InventoryStage, NormalizedListing } from "../core/types";
import { demoExpenses, demoInventory, demoListings, DEMO_SUPPLIERS } from "./demo";
import { userError } from "./types";
import type { AppNotification, AuditEntry, ChatMessage, InventoryItem, Member, MemoryEntry, OpportunitySummary, Profile, PurchaseRequest, SavedSearch, Session, Store, Supplier, WatchItem } from "./types";
import type { CategoryDefinition } from "../core/categories";
import type { OperatingExpense } from "../core/analytics";
import type { PlanId } from "../core/plans";
import type { Role } from "../core/permissions";

const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
const nowIso = () => new Date().toISOString();

interface State {
  plan: PlanId;
  profile: Profile;
  listings: Map<string, { listing: NormalizedListing; comps: Comparable[]; isDemo: boolean; previousPrice?: number }>;
  inventory: InventoryItem[];
  expenses: (OperatingExpense & { id: string; notes?: string | null })[];
  searches: SavedSearch[];
  watch: WatchItem[];
  notifications: AppNotification[];
  suppliers: Supplier[];
  members: Member[];
  purchaseRequests: PurchaseRequest[];
  memory: MemoryEntry[];
  chat: ChatMessage[];
  audit: AuditEntry[];
  categories: CategoryDefinition[];
  usage: Record<string, number>;
}

function initialState(): State {
  const listings = new Map<string, State["listings"] extends Map<string, infer V> ? V : never>();
  demoListings().forEach(({ listing, comps, previousPrice }) => listings.set(listing.id, { listing, comps, isDemo: true, previousPrice }));
  return {
    plan: "business",
    profile: {
      displayName: "Demo Reseller",
      onboardingCompleted: false,
      onboarding: {},
      prefs: { ...DEFAULT_PREFS, minProfit: 150, minRoiPct: 25, sourcingRadiusMiles: 100, home: { lat: 38.58, lng: -121.49 }, purchasingBudget: 10000, maxPerItem: 6000, locationLabel: "Sacramento, CA", turnoverDays: 30, riskTolerance: "medium" },
      showDemoData: true,
      memoryEnabled: false,
    },
    listings,
    inventory: demoInventory().map((i) => ({ ...i, createdAt: nowIso() })),
    expenses: demoExpenses().map((e) => ({ ...e, id: uid("exp") })),
    searches: [
      { id: "ss-demo-1", name: "Clean-title Toyota/Honda under $6k", naturalQuery: "clean-title Toyota and Honda vehicles under $6,000 within 100 miles", filters: { categories: ["cars-trucks"], brands: ["toyota", "honda"], maxPrice: 6000, radiusMiles: 100, titleStatus: ["clean"], sort: "deal_score" }, alertsEnabled: true, channels: ["in_app"], frequency: "instant", minDealScore: 60, createdAt: nowIso() },
    ],
    watch: [],
    notifications: [
      { id: uid("ntf"), kind: "price_drop", title: "Price drop: 2011 Toyota Corolla LE", body: "Now $4,400 (−$400). Demo alert.", listingId: "demo-2", createdAt: nowIso(), dedupeKey: "demo:2:price" },
      { id: uid("ntf"), kind: "high_score", title: "High deal score: iPhone 14 Pro 256GB", body: "Demo alert generated from sample data.", listingId: "demo-5", createdAt: nowIso(), dedupeKey: "demo:5:score" },
    ],
    suppliers: DEMO_SUPPLIERS.map((s) => ({ ...s })),
    members: [{ userId: "demo-user", email: "demo@flipradar.local", displayName: "Demo Reseller", role: "owner" }],
    purchaseRequests: [],
    memory: [],
    chat: [],
    audit: [],
    categories: [],
    usage: {},
  };
}

const g = globalThis as unknown as { __flipradarDemo?: State };
const S = (): State => (g.__flipradarDemo ??= initialState());

export function resetDemoStore() {
  g.__flipradarDemo = initialState();
}

function analyze(entry: { listing: NormalizedListing; comps: Comparable[]; isDemo: boolean; previousPrice?: number }): OpportunitySummary {
  const p = S().profile.prefs;
  const report = analyzeOpportunity(entry.listing, entry.comps, p, {}, { priceDrops: entry.previousPrice ? 1 : 0 });
  return { id: entry.listing.id, listing: entry.listing, report, isDemo: entry.isDemo, previousPrice: entry.previousPrice ?? null };
}

export const memoryStore: Store = {
  mode: "demo",
  async session(): Promise<Session> {
    return { userId: "demo-user", email: "demo@flipradar.local", displayName: S().profile.displayName, orgId: "demo-org", orgName: "Demo workspace", orgKind: S().plan === "business" || S().plan === "enterprise" ? "business" : "personal", role: "owner", plan: S().plan, isPlatformAdmin: true, isDemo: true };
  },
  async getProfile() {
    return structuredClone(S().profile);
  },
  async updateProfile(p) {
    const s = S();
    s.profile = { ...s.profile, ...p, prefs: { ...s.profile.prefs, ...(p.prefs ?? {}) }, onboarding: { ...s.profile.onboarding, ...(p.onboarding ?? {}) } };
    return structuredClone(s.profile);
  },

  async listOpportunities() {
    const s = S();
    return [...s.listings.values()].filter((e) => s.profile.showDemoData || !e.isDemo).map(analyze);
  },
  async getOpportunity(id) {
    const e = S().listings.get(id);
    return e ? analyze(e) : null;
  },
  async createListing(raw, comps = []) {
    const listing = normalizeListing({ ...raw, origin: raw.origin ?? "user" });
    const entry = { listing, comps: comps.map((c) => ({ ...c, id: uid("cmp"), origin: "user" as const })), isDemo: false };
    S().listings.set(listing.id, entry);
    await this.audit("listing.create", "listings", listing.id, { source: listing.source });
    return analyze(entry);
  },
  async addComparable(listingId, comp) {
    const e = S().listings.get(listingId);
    if (!e) throw userError("Listing not found");
    if (comp.evidence === "verified_sale") throw userError("User-entered sales are recorded as 'reported_sale'. Only authorized data sources can mark a sale verified.");
    e.comps.push({ ...comp, id: uid("cmp"), origin: "user" });
  },
  async removeComparable(listingId, compId) {
    const e = S().listings.get(listingId);
    if (e) e.comps = e.comps.filter((c) => c.id !== compId);
  },
  async compsFor(listingId) {
    return S().listings.get(listingId)?.comps ?? [];
  },

  async listInventory() {
    return S().inventory.filter((i) => S().profile.showDemoData || !i.isDemo);
  },
  async upsertInventory(item) {
    const s = S();
    const existing = item.id ? s.inventory.find((i) => i.id === item.id) : undefined;
    if (existing) {
      Object.assign(existing, item);
      return existing;
    }
    const created: InventoryItem = { stage: "saved", purchasePrice: 0, ...item, id: uid("inv"), createdAt: nowIso() } as InventoryItem;
    s.inventory.unshift(created);
    await this.audit("inventory.create", "inventory_items", created.id);
    return created;
  },
  async moveInventory(id, stage: InventoryStage) {
    const it = S().inventory.find((i) => i.id === id);
    if (!it) throw userError("Item not found");
    if (stage === "sold" && it.salePrice == null) throw userError("Enter a sale price before marking as sold.");
    it.stage = stage;
    if (stage === "purchased" && !it.purchaseDate) it.purchaseDate = nowIso().slice(0, 10);
    if (stage === "sold" && !it.saleDate) it.saleDate = nowIso().slice(0, 10);
    await this.audit("inventory.stage", "inventory_items", id, { stage });
    return it;
  },
  async deleteInventory(id) {
    S().inventory = S().inventory.filter((i) => i.id !== id);
    await this.audit("inventory.delete", "inventory_items", id);
  },

  async listExpenses() {
    return S().expenses;
  },
  async addExpense(e) {
    S().expenses.push({ ...e, id: uid("exp") });
  },

  async listSavedSearches() {
    return S().searches;
  },
  async saveSearch(s) {
    const st = S();
    if (s.id) {
      const ex = st.searches.find((x) => x.id === s.id);
      if (ex) return Object.assign(ex, s);
    }
    const created = { ...s, id: uid("ss"), createdAt: nowIso() } as SavedSearch;
    st.searches.unshift(created);
    return created;
  },
  async deleteSavedSearch(id) {
    S().searches = S().searches.filter((s) => s.id !== id);
  },

  async listWatchlist() {
    return S().watch;
  },
  async watch(listingId, targetPrice) {
    const st = S();
    const ex = st.watch.find((w) => w.listingId === listingId);
    if (ex) return Object.assign(ex, { targetPrice });
    const l = st.listings.get(listingId);
    const w = { id: uid("w"), listingId, targetPrice: targetPrice ?? null, lastSeenPrice: l?.listing.askingPrice ?? null, createdAt: nowIso() };
    st.watch.unshift(w);
    return w;
  },
  async unwatch(id) {
    S().watch = S().watch.filter((w) => w.id !== id && w.listingId !== id);
  },

  async listNotifications() {
    return [...S().notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async addNotifications(list) {
    const st = S();
    const keys = new Set(st.notifications.map((n) => n.dedupeKey));
    let added = 0;
    list.forEach((n) => {
      if (keys.has(n.dedupeKey)) return;
      keys.add(n.dedupeKey);
      st.notifications.unshift({ ...n, id: uid("ntf"), createdAt: nowIso(), readAt: null });
      added++;
    });
    return added;
  },
  async markNotificationsRead(ids) {
    S().notifications.forEach((n) => {
      if (ids === "all" || ids.includes(n.id)) n.readAt ??= nowIso();
    });
  },

  async listSuppliers() {
    return S().suppliers;
  },
  async upsertSupplier(s) {
    const st = S();
    if (s.id) {
      const ex = st.suppliers.find((x) => x.id === s.id);
      if (ex) return Object.assign(ex, s);
    }
    const created = { ...s, id: uid("sup") };
    st.suppliers.push(created);
    return created;
  },
  async deleteSupplier(id) {
    S().suppliers = S().suppliers.filter((s) => s.id !== id);
  },

  async listMembers() {
    return S().members;
  },
  async inviteMember(email, role: Role) {
    if (role === "owner") throw userError("Ownership can't be granted by invitation.");
    S().members.push({ userId: uid("pending"), email, displayName: email.split("@")[0], role, pending: true });
    await this.audit("member.invite", "org_invitations", email, { role });
  },
  async updateMemberRole(userId, role) {
    const m = S().members.find((x) => x.userId === userId);
    if (!m) throw userError("Member not found");
    if (m.role === "owner" || role === "owner") throw userError("Owner role cannot be changed here.");
    m.role = role;
    await this.audit("member.role", "org_members", userId, { role });
  },
  async removeMember(userId) {
    const m = S().members.find((x) => x.userId === userId);
    if (m?.role === "owner") throw userError("Cannot remove the owner.");
    S().members = S().members.filter((x) => x.userId !== userId);
  },

  async listPurchaseRequests() {
    return S().purchaseRequests;
  },
  async createPurchaseRequest(title, amount) {
    const r: PurchaseRequest = { id: uid("pr"), title, amount, status: "pending", requestedBy: "Demo Reseller", createdAt: nowIso() };
    S().purchaseRequests.unshift(r);
    await this.audit("purchase.request", "purchase_requests", r.id, { amount });
    return r;
  },
  async decidePurchaseRequest(id, decision) {
    const r = S().purchaseRequests.find((x) => x.id === id);
    if (!r) throw userError("Not found");
    r.status = decision;
    r.decidedBy = "Demo Reseller";
    await this.audit(`purchase.${decision}`, "purchase_requests", id);
  },

  async listMemory() {
    return S().memory;
  },
  async upsertMemory(key, value, kind = "fact", source = "user") {
    const st = S();
    if (!st.profile.memoryEnabled) throw userError("AI memory is off. Enable it in Settings → Privacy first.");
    const ex = st.memory.find((m) => m.key === key);
    if (ex) Object.assign(ex, { value, kind, source, updatedAt: nowIso() });
    else st.memory.push({ key, value, kind, source, updatedAt: nowIso() });
  },
  async deleteMemory(key) {
    S().memory = key === "all" ? [] : S().memory.filter((m) => m.key !== key);
  },

  async chatHistory() {
    return S().chat;
  },
  async appendChat(msgs) {
    S().chat.push(...msgs.map((m) => ({ ...m, createdAt: nowIso() })));
    if (S().chat.length > 200) S().chat = S().chat.slice(-200);
  },
  async clearChat() {
    S().chat = [];
  },

  async listAudit() {
    return S().audit;
  },
  async audit(action, entity, entityId, metadata) {
    S().audit.unshift({ id: uid("aud"), action, entity, entityId, actor: "Demo Reseller", createdAt: nowIso(), metadata });
    if (S().audit.length > 500) S().audit.length = 500;
  },

  async categoryOverrides() {
    return S().categories;
  },
  async upsertCategory(def) {
    const st = S();
    st.categories = [...st.categories.filter((c) => c.slug !== def.slug), def];
    await this.audit("category.upsert", "product_categories", def.slug);
  },

  async incrementUsage(metric) {
    const k = `${new Date().toISOString().slice(0, 7)}:${metric}`;
    S().usage[k] = (S().usage[k] ?? 0) + 1;
    return S().usage[k];
  },
  async setPlan(plan) {
    S().plan = plan;
    await this.audit("billing.plan_change_demo", "subscriptions", plan);
  },

  async exportAll() {
    const s = S();
    return { exportedAt: nowIso(), mode: "demo", profile: s.profile, inventory: s.inventory, expenses: s.expenses, savedSearches: s.searches, watchlist: s.watch, notifications: s.notifications, suppliers: s.suppliers, aiMemory: s.memory, aiConversation: s.chat, listings: [...s.listings.values()].filter((l) => !l.isDemo) };
  },
  async deleteAccountData() {
    resetDemoStore();
  },
};
