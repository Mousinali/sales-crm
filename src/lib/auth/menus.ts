import type { Role } from "@/lib/auth/roles";

// Menus a Super Admin can switch off per user. Dashboard and Settings are
// never hideable, so nobody is left without a landing page. A key hides its
// own page and everything under it (e.g. "/leads" also hides /leads/new and
// /leads/123). Hiding only removes access a role already has — what a role
// may do at all is still decided by the role checks.
//
// `roles` lists who has the menu at all (no list = every role), matching the
// sidebar in app/(dashboard)/layout.tsx — keep the two in step.
const SALES_ROLES: readonly Role[] = ["SUPER_ADMIN", "MARKETING_HEAD", "PRE_SALES", "SALESPERSON", "ACCOUNTANT"];
export const MENUS = [
  { key: "/calendar", label: "Calendar" },
  { key: "/chat", label: "Chat" },
  { key: "/notifications", label: "Notifications" },
  { key: "/team", label: "Team", roles: ["SUPER_ADMIN", "HR", "MARKETING_HEAD"] },
  { key: "/companies", label: "Companies" },
  { key: "/leads", label: "Leads", roles: ["SUPER_ADMIN", "MARKETING_HEAD", "PRE_SALES", "SALESPERSON"] },
  { key: "/services", label: "Services", roles: ["SUPER_ADMIN"] },
  { key: "/sales", label: "Sales", roles: SALES_ROLES },
  { key: "/payments", label: "Payments", roles: SALES_ROLES },
  { key: "/analysis", label: "Analysis", roles: ["SUPER_ADMIN"] },
  { key: "/tasks", label: "Tasks" },
  { key: "/logs", label: "Logs", roles: ["SUPER_ADMIN"] },
  { key: "/archive", label: "Archive", roles: ["SUPER_ADMIN"] },
] as const satisfies readonly { key: string; label: string; roles?: readonly Role[] }[];

/** The menus this role can open at all — the only ones worth offering to switch off. */
export function menusForRole(role: Role) {
  return MENUS.filter((menu) => {
    const roles = (menu as { roles?: readonly Role[] }).roles;
    return !roles || roles.includes(role);
  });
}

export const MENU_KEYS = MENUS.map((m) => m.key) as [MenuKey, ...MenuKey[]];
export type MenuKey = (typeof MENUS)[number]["key"];

export function isPathHidden(path: string, hiddenMenus: readonly string[]): boolean {
  return hiddenMenus.some((key) => path === key || path.startsWith(`${key}/`));
}
