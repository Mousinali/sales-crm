import { requireRole } from "@/lib/auth/rbac";
import { pool } from "@/lib/db";
import { listLeadsPage } from "@/lib/leads/list";
import { listCompaniesPage, viewerScope } from "@/lib/companies/list";
import { listUsersPage } from "@/lib/users/list";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import PageHeading from "@/components/ui/PageHeading";
import ArchiveView from "./ArchiveView";

export default async function ArchivePage() {
  const user = await requireRole(["SUPER_ADMIN", "ACCOUNTANT", "HR"]);
  const firstPage = { page: 1, pageSize: DEFAULT_PAGE_SIZE };
  const empty = { items: [], total: 0, totalPages: 1 };
  // HR only gets the Users tab (no lead access). The tab that opens first
  // loads its rows; the others fetch only their count (a 1-row page — the
  // list queries already return the total), so every tab shows its count
  // up front but its rows still load only when it's opened.
  const usersOnly = user.role === "HR";
  const countOnly = { page: 1, pageSize: 1 };

  const [leads, companies, users] = await Promise.all([
    usersOnly ? empty : listLeadsPage(pool, user, { archivedOnly: true }, firstPage),
    usersOnly ? empty : listCompaniesPage(pool, { archivedOnly: true }, countOnly, viewerScope(user)),
    listUsersPage(pool, user.role, { archivedOnly: true }, usersOnly ? firstPage : countOnly),
  ]);

  return (
    <div>
      <PageHeading title="Archive" crumbs={[{ label: "Archive" }]} />
      <ArchiveView
        initialLeads={leads.items.map((lead) => ({ ...lead, archived_at: lead.archived_at?.toISOString() ?? null }))}
        initialLeadsTotal={leads.total}
        initialLeadsTotalPages={leads.totalPages}
        initialCompaniesTotal={companies.total}
        initialUsers={usersOnly ? users.items.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, archived_at: u.archived_at ? new Date(u.archived_at).toISOString() : null })) : []}
        initialUsersTotal={users.total}
        initialUsersTotalPages={usersOnly ? users.totalPages : 1}
        viewerRole={user.role}
      />
    </div>
  );
}
