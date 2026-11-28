import type { Comparable, Condition, InventoryStage, NormalizedListing } from "../core/types";
import type { InventoryRecord, OperatingExpense } from "../core/analytics";
import type { OpportunityReport, UserDealPreferences } from "../core/analyze";
import type { SearchFilters } from "../core/search";
import type { PlanId } from "../core/plans";
import type { Role } from "../core/permissions";
import type { CategoryDefinition } from "../core/categories";
import type { RawListing } from "../core/normalize";

export interface Session {
  userId: string;
  email: string;
  displayName: string;
  orgId: string;
  orgName: string;
  orgKind: "personal" | "business";
  role: Role;
  plan: PlanId;
  isPlatformAdmin: boolean;
  isDemo: boolean;
}

export interface Profile {
  displayName: string;
  onboardingCompleted: boolean;
  onboarding: OnboardingAnswers;
  prefs: UserDealPreferences & {
    purchasingBudget: number;
    maxPerItem: number;
    locationLabel: string;
    turnoverDays: number;
    riskTolerance: "low" | "medium" | "high";
  };
  showDemoData: boolean;
  memoryEnabled: boolean;
}

export interface OnboardingAnswers {
  businessType?: "individual" | "professional" | "wholesaler" | "business";
  industries?: string[];
  currentProducts?: string;
  interestedProducts?: string;
  location?: string;
  radiusMiles?: number;
  budget?: number;
  maxPerItem?: number;
  minProfit?: number;
  minRoi?: number;
  turnoverDays?: number;
  experience?: "beginner" | "intermediate" | "expert";
  repairCapabilities?: string[];
  sellScope?: "local" | "national" | "international";
  logistics?: string[];
  team?: "solo" | "team";
  inventoryCapacity?: string;
  monthlyGoal?: number;
  marketplaces?: string[];
  uncertainty?: "low" | "medium" | "high";
  industryAnswers?: Record<string, Record<string, unknown>>;
}

export interface OpportunitySummary {
  id: string;
  listing: NormalizedListing;
  report: OpportunityReport;
  isDemo: boolean;
  previousPrice?: number | null;
}

export interface InventoryItem extends InventoryRecord {
  sku?: string | null;
  condition?: Condition | null;
  identifier?: string | null;
  supplierId?: string | null;
  locationId?: string | null;
  notes?: string | null;
  listedOn?: string[];
  customFields?: Record<string, unknown>;
  createdAt?: string;
}

export interface SavedSearch {
  id: string;
  name: string;
  naturalQuery?: string | null;
  filters: SearchFilters;
  alertsEnabled: boolean;
  channels: ("in_app" | "email" | "push" | "sms")[];
  frequency: "instant" | "hourly" | "daily";
  minDealScore?: number | null;
  lastRunAt?: string | null;
  createdAt: string;
}

export interface WatchItem {
  id: string;
  listingId: string;
  targetPrice?: number | null;
  lastSeenPrice?: number | null;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  listingId?: string | null;
  readAt?: string | null;
  createdAt: string;
  dedupeKey: string;
}

export interface Supplier {
  id: string;
  name: string;
  kind?: string | null;
  contactName?: string | null;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
  rating?: number | null;
}

export interface Member {
  userId: string;
  email: string;
  displayName: string;
  role: Role;
  pending?: boolean;
}

export interface MemoryEntry {
  key: string;
  value: unknown;
  kind: "fact" | "preference" | "derived_insight";
  source: string;
  updatedAt: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  action: string;
  entity: string;
  entityId?: string | null;
  actor: string;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export interface PurchaseRequest {
  id: string;
  title: string;
  amount: number;
  status: "pending" | "approved" | "rejected" | "cancelled";
  requestedBy: string;
  decidedBy?: string | null;
  createdAt: string;
}

export interface Store {
  readonly mode: "demo" | "supabase";
  session(): Promise<Session | null>;

  getProfile(): Promise<Profile>;
  updateProfile(p: Partial<Profile>): Promise<Profile>;

  listOpportunities(): Promise<OpportunitySummary[]>;
  getOpportunity(id: string): Promise<OpportunitySummary | null>;
  createListing(raw: RawListing, comps?: Omit<Comparable, "id" | "origin">[]): Promise<OpportunitySummary>;
  addComparable(listingId: string, comp: Omit<Comparable, "id" | "origin">): Promise<void>;
  removeComparable(listingId: string, compId: string): Promise<void>;
  compsFor(listingId: string): Promise<Comparable[]>;

  listInventory(): Promise<InventoryItem[]>;
  upsertInventory(item: Partial<InventoryItem> & { title: string; categorySlug: string }): Promise<InventoryItem>;
  moveInventory(id: string, stage: InventoryStage): Promise<InventoryItem>;
  deleteInventory(id: string): Promise<void>;

  listExpenses(): Promise<(OperatingExpense & { id: string; notes?: string | null })[]>;
  addExpense(e: OperatingExpense & { notes?: string }): Promise<void>;

  listSavedSearches(): Promise<SavedSearch[]>;
  saveSearch(s: Omit<SavedSearch, "id" | "createdAt"> & { id?: string }): Promise<SavedSearch>;
  deleteSavedSearch(id: string): Promise<void>;

  listWatchlist(): Promise<WatchItem[]>;
  watch(listingId: string, targetPrice?: number | null): Promise<WatchItem>;
  unwatch(id: string): Promise<void>;

  listNotifications(): Promise<AppNotification[]>;
  addNotifications(n: Omit<AppNotification, "id" | "createdAt" | "readAt">[]): Promise<number>;
  markNotificationsRead(ids: string[] | "all"): Promise<void>;

  listSuppliers(): Promise<Supplier[]>;
  upsertSupplier(s: Omit<Supplier, "id"> & { id?: string }): Promise<Supplier>;
  deleteSupplier(id: string): Promise<void>;

  listMembers(): Promise<Member[]>;
  inviteMember(email: string, role: Role): Promise<void>;
  updateMemberRole(userId: string, role: Role): Promise<void>;
  removeMember(userId: string): Promise<void>;

  listPurchaseRequests(): Promise<PurchaseRequest[]>;
  createPurchaseRequest(title: string, amount: number): Promise<PurchaseRequest>;
  decidePurchaseRequest(id: string, decision: "approved" | "rejected"): Promise<void>;

  listMemory(): Promise<MemoryEntry[]>;
  upsertMemory(key: string, value: unknown, kind?: MemoryEntry["kind"], source?: string): Promise<void>;
  deleteMemory(key: string | "all"): Promise<void>;

  chatHistory(): Promise<ChatMessage[]>;
  appendChat(m: Omit<ChatMessage, "createdAt">[]): Promise<void>;
  clearChat(): Promise<void>;

  listAudit(): Promise<AuditEntry[]>;
  audit(action: string, entity: string, entityId?: string, metadata?: Record<string, unknown>): Promise<void>;

  categoryOverrides(): Promise<CategoryDefinition[]>;
  upsertCategory(def: CategoryDefinition): Promise<void>;

  incrementUsage(metric: string): Promise<number>;
  setPlan(plan: PlanId): Promise<void>;

  exportAll(): Promise<Record<string, unknown>>;
  deleteAccountData(): Promise<void>;
}

/** Error caused by user input or state (maps to HTTP 400 with the message shown to the user). */
export function userError(message: string, status = 400): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}
