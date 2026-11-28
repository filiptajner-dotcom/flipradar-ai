import "server-only";
import { isDemoMode } from "../env";
import { memoryStore } from "./memoryStore";
import type { Store } from "./types";
import { categories } from "../core/categories";

let cached: Store | null = null;

export async function getStore(): Promise<Store> {
  if (cached) return cached;
  if (isDemoMode()) cached = memoryStore;
  else cached = (await import("./supabaseStore")).supabaseStore;
  return cached;
}

/** Merge admin-defined categories into the runtime registry (no rebuild needed). */
export async function syncCategories() {
  const store = await getStore();
  try {
    const overrides = await store.categoryOverrides();
    if (overrides.length) categories.merge(overrides);
  } catch {
    /* unauthenticated: built-ins only */
  }
}

export type * from "./types";
