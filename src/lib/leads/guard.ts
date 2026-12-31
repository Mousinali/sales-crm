import type { Pool } from "pg";
import type { Role } from "@/lib/auth/roles";
import { LeadNotFoundError, LeadNotAccessibleError } from "./errors";
import type { LeadRow } from "./types";

// A Super Admin sees every lead; everyone else sees the leads they created or
// own, plus ones an owner shared with them. Pass `viewOnly` from a caller that
// only reads the lead: a Marketing Head then passes for any lead (mask its
// numbers with maskLeadContacts), but still can't act on one that isn't theirs. A shared lead is
// read-only apart from its status (see setLeadStatus): pass `requireOwner` for
// anything else that changes it.
export async function assertLeadVisible(
  pool: Pool,
  viewer: { id: number; role: Role },
  leadId: number,
  options?: { requireOwner?: boolean; viewOnly?: boolean },
): Promise<LeadRow> {
  const { rows } = await pool.query<LeadRow>("SELECT * FROM leads WHERE id = $1", [leadId]);
  const lead = rows[0];
  if (!lead) {
    throw new LeadNotFoundError(`No lead with id ${leadId}`);
  }

  if (viewer.role === "SUPER_ADMIN" || viewer.role === "ACCOUNTANT") {
    return lead;
  }
  if (viewer.role === "HR") {
    throw new LeadNotAccessibleError(`${viewer.role} cannot access leads`);
  }

  if (lead.created_by === viewer.id || lead.pre_sales_owner_id === viewer.id || lead.salesperson_owner_id === viewer.id) {
    return lead;
  }
  // A Marketing Head can schedule a client visit for a salesperson on a
  // lead that salesperson doesn't (yet) own — e.g. introducing them to an
  // account before a formal transfer. That visit still needs to open to
  // somewhere, so having a visit on this lead also grants visibility.
  const { rows: visitRows } = await pool.query(
    "SELECT 1 FROM client_visits WHERE lead_id = $1 AND salesperson_id = $2 LIMIT 1",
    [leadId, viewer.id],
  );
  if (visitRows.length > 0) {
    return lead;
  }
  if (!options?.requireOwner) {
    const { rows: shareRows } = await pool.query("SELECT 1 FROM lead_shares WHERE lead_id = $1 AND user_id = $2", [leadId, viewer.id]);
    if (shareRows.length > 0) {
      return lead;
    }
    if (options?.viewOnly && viewer.role === "MARKETING_HEAD") {
      return lead;
    }
  }
  throw new LeadNotAccessibleError(`${viewer.role} ${viewer.id} cannot access lead ${leadId}`);
}
