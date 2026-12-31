import type { Pool } from "pg";
import type { Role } from "@/lib/auth/roles";

// SQL for "this user can see lead <alias>": they created it, own it, or an
// owner shared it with them. `param` is the placeholder (e.g. "$1") holding
// the user's id. Super Admin sees everything and doesn't use this. Shared by
// the lead list, the sales/payments lists and the company roll-up so a
// shared lead is visible — with its sales and payments — everywhere at once.
export function leadVisibleSql(alias: string, param: string): string {
  return `(${alias}.created_by = ${param} OR ${alias}.pre_sales_owner_id = ${param} OR ${alias}.salesperson_owner_id = ${param}
    OR EXISTS (SELECT 1 FROM lead_shares ls WHERE ls.lead_id = ${alias}.id AND ls.user_id = ${param}))`;
}

// An Accountant sees every lead in full, like a Super Admin. A Marketing Head sees every lead, but its phone and
// WhatsApp numbers only when they created it, own it, or an owner shared it
// with them. Everyone else only ever sees leads that pass leadVisibleSql.
export function seesAllLeads(role: Role): boolean {
  return role === "SUPER_ADMIN" || role === "MARKETING_HEAD" || role === "ACCOUNTANT";
}

type LeadContactFields = {
  id: number;
  created_by: number;
  pre_sales_owner_id: number | null;
  salesperson_owner_id: number | null;
  phone: string;
  phone_normalized: string;
  whatsapp_number: string | null;
  contact_hidden?: boolean;
};

// Blanks the numbers server-side (so they never reach the browser) on any
// lead a Marketing Head can see only because they see all leads.
export async function maskLeadContacts<T extends LeadContactFields>(
  pool: Pool,
  viewer: { id: number; role: Role },
  leads: T[],
): Promise<T[]> {
  if (viewer.role !== "MARKETING_HEAD") return leads;
  const isMine = (l: T) => l.created_by === viewer.id || l.pre_sales_owner_id === viewer.id || l.salesperson_owner_id === viewer.id;
  const others = leads.filter((l) => !isMine(l)).map((l) => l.id);
  if (others.length === 0) return leads;
  const { rows } = await pool.query<{ lead_id: number }>(
    "SELECT lead_id FROM lead_shares WHERE user_id = $1 AND lead_id = ANY($2)",
    [viewer.id, others],
  );
  const shared = new Set(rows.map((r) => r.lead_id));
  return leads.map((l) =>
    isMine(l) || shared.has(l.id) ? l : { ...l, phone: "", phone_normalized: "", whatsapp_number: null, contact_hidden: true },
  );
}
