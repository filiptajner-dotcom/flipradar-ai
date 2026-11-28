/** Role-based access control for organizations. Mirrored by SQL RLS helpers. */
export type Role = "owner" | "admin" | "manager" | "buyer" | "viewer";

export type Permission =
  | "org.manage"
  | "billing.manage"
  | "members.manage"
  | "inventory.read"
  | "inventory.write"
  | "inventory.delete"
  | "purchase.request"
  | "purchase.approve"
  | "suppliers.write"
  | "analytics.read"
  | "audit.read"
  | "integrations.manage";

const MATRIX: Record<Role, Permission[]> = {
  owner: ["org.manage", "billing.manage", "members.manage", "inventory.read", "inventory.write", "inventory.delete", "purchase.request", "purchase.approve", "suppliers.write", "analytics.read", "audit.read", "integrations.manage"],
  admin: ["members.manage", "inventory.read", "inventory.write", "inventory.delete", "purchase.request", "purchase.approve", "suppliers.write", "analytics.read", "audit.read", "integrations.manage"],
  manager: ["inventory.read", "inventory.write", "purchase.request", "purchase.approve", "suppliers.write", "analytics.read"],
  buyer: ["inventory.read", "inventory.write", "purchase.request"],
  viewer: ["inventory.read"],
};

export const ROLES: Role[] = ["owner", "admin", "manager", "buyer", "viewer"];

export function can(role: Role | null | undefined, p: Permission): boolean {
  return !!role && MATRIX[role].includes(p);
}

export function permissionsFor(role: Role): Permission[] {
  return MATRIX[role];
}

/** Purchase approval workflow: purchases above the threshold require an approver role. */
export function requiresApproval(amount: number, thresholdForRole: Partial<Record<Role, number>>, role: Role): boolean {
  if (can(role, "purchase.approve")) return false;
  const t = thresholdForRole[role] ?? 0;
  return amount > t;
}
