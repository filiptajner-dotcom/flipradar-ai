import type { Feature } from "@/lib/core/plans";

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  feature?: Feature;
  pro?: boolean; // shown under "Business" group
}

export const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Discover",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
      { href: "/discover", label: "Deal discovery", icon: "Radar" },
      { href: "/screenshot", label: "Screenshot analyzer", icon: "ScanLine" },
      { href: "/research", label: "Product research", icon: "Microscope" },
      { href: "/compare", label: "Compare deals", icon: "Columns3" },
      { href: "/advisor", label: "AI advisor", icon: "Sparkles", feature: "ai_advisor_basic" },
    ],
  },
  {
    group: "Market",
    items: [
      { href: "/market", label: "Market intelligence", icon: "LineChart", feature: "market_intelligence" },
      { href: "/trending", label: "Trending & flip next", icon: "Flame", feature: "market_intelligence" },
      { href: "/searches", label: "Saved searches", icon: "BookmarkCheck" },
      { href: "/watchlist", label: "Watchlist", icon: "Eye" },
      { href: "/notifications", label: "Notifications", icon: "Bell" },
    ],
  },
  {
    group: "Operate",
    items: [
      { href: "/inventory", label: "Inventory", icon: "Boxes" },
      { href: "/analytics", label: "Financial analytics", icon: "PieChart", feature: "financial_analytics" },
      { href: "/allocation", label: "Capital allocation", icon: "Scale", feature: "capital_allocation" },
      { href: "/listing-generator", label: "Listing generator", icon: "PenLine", feature: "listing_generator" },
      { href: "/suppliers", label: "Suppliers", icon: "Truck", feature: "suppliers" },
      { href: "/team", label: "Team", icon: "Users", feature: "multi_user" },
    ],
  },
  {
    group: "Account",
    items: [
      { href: "/integrations", label: "Integrations", icon: "Plug" },
      { href: "/billing", label: "Subscription", icon: "CreditCard" },
      { href: "/settings", label: "Settings", icon: "Settings" },
      { href: "/admin", label: "Admin", icon: "ShieldCheck" },
    ],
  },
];
