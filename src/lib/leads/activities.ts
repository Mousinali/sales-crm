import type { Pool } from "pg";
import type { Role } from "@/lib/auth/roles";
import { assertLeadVisible } from "./guard";

export type LeadActivityType = "NOTE" | "CALL" | "MEETING" | "OTHER" | "STATUS_CHANGE" | "ASSIGNMENT" | "TRANSFER" | "CLIENT_VISIT" | "ARCHIVED" | "RESTORED";

export type LeadActivityRow = {
  id: number;
  lead_id: number;
  actor_user_id: number;
  type: LeadActivityType;
  notes: string | null;
  created_at: Date;
  // Only present on rows from listLeadActivities (joined in there) — who
  // performed it, for the lead detail page's timeline.
  actor_name?: string;
  // TRANSFER rows only: who the lead moved from/to, e.g. "Salesperson: A → B".
  transfer_summary?: string | null;
};

// For a TRANSFER activity `la`, who the lead moved from and to. The activity
// row doesn't store owners, so it's matched to its lead_transfer_history row
// (written in the same transfer: same lead, actor and reason, nearest in
// time) — which also covers every transfer recorded before this existed.
export const TRANSFER_SUMMARY_SQL = `(
  SELECT NULLIF(concat_ws(' · ',
    CASE WHEN h.new_salesperson_owner_id IS DISTINCT FROM h.previous_salesperson_owner_id THEN
      'Salesperson: ' || COALESCE((SELECT name FROM users WHERE id = h.previous_salesperson_owner_id), '—') || ' → ' || COALESCE((SELECT name FROM users WHERE id = h.new_salesperson_owner_id), '—') END,
    CASE WHEN h.new_pre_sales_owner_id IS DISTINCT FROM h.previous_pre_sales_owner_id THEN
      'Pre-sales: ' || COALESCE((SELECT name FROM users WHERE id = h.previous_pre_sales_owner_id), '—') || ' → ' || COALESCE((SELECT name FROM users WHERE id = h.new_pre_sales_owner_id), '—') END
  ), '')
  FROM lead_transfer_history h
  WHERE la.type = 'TRANSFER' AND h.lead_id = la.lead_id AND h.transferred_by = la.actor_user_id AND h.reason = la.notes
  ORDER BY abs(extract(epoch FROM h.transferred_at - la.created_at))
  LIMIT 1
)`;

export async function recordLeadActivity(
  pool: Pool,
  input: { leadId: number; actorId: number; type: LeadActivityType; notes?: string },
): Promise<void> {
  await pool.query(
    `INSERT INTO lead_activities (lead_id, actor_user_id, type, notes) VALUES ($1, $2, $3, $4)`,
    [input.leadId, input.actorId, input.type, input.notes ?? null],
  );
}

export async function listLeadActivities(
  pool: Pool,
  viewer: { id: number; role: Role },
  leadId: number,
): Promise<LeadActivityRow[]> {
  await assertLeadVisible(pool, viewer, leadId, { viewOnly: true });

  const { rows } = await pool.query<LeadActivityRow>(
    `SELECT la.*, u.name AS actor_name, ${TRANSFER_SUMMARY_SQL} AS transfer_summary FROM lead_activities la
     JOIN users u ON u.id = la.actor_user_id
     WHERE la.lead_id = $1 ORDER BY la.created_at DESC`,
    [leadId],
  );
  return rows;
}
