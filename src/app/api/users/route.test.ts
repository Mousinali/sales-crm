import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { pool } from "@/lib/db";
import { runMigrations } from "@/lib/migrate";
import { seedSuperAdmin } from "@/lib/auth/seed";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { createUser } from "@/lib/users/create";
import { POST, GET } from "./route";
import { POST as RESTORE } from "./[id]/restore/route";

const superAdminEmail = `route-create-admin-${Date.now()}@example.com`;
let superAdminId: number;
let superAdminToken: string;
const createdEmails: string[] = [];

beforeAll(async () => {
  await runMigrations(pool, path.join(__dirname, "../../../../migrations"));
  superAdminId = (await seedSuperAdmin(pool, { email: superAdminEmail, name: "Admin", password: "1234" })).id;
  superAdminToken = (await createSession(superAdminId)).token;
});

afterAll(async () => {
  // Route-created audit log rows reference superAdminId as actor_user_id
  // (FK, no cascade), so they must go before the users themselves.
  await pool.query("DELETE FROM audit_logs WHERE actor_user_id = $1", [superAdminId]);
  await pool.query(
    "DELETE FROM sessions WHERE user_id = $1 OR user_id IN (SELECT id FROM users WHERE email = ANY($2))",
    [superAdminId, createdEmails],
  );
  await pool.query("DELETE FROM users WHERE email = ANY($1)", [[...createdEmails, superAdminEmail]]);
});

function postUsers(body: unknown, cookie?: string) {
  return POST(
    new Request("http://localhost/api/users", {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /api/users", () => {
  it("rejects an unauthenticated request", async () => {
    const res = await postUsers({ role: "MARKETING_HEAD", name: "X", email: "x@example.com" });
    expect(res.status).toBe(401);
  });

  it("lets an authenticated SUPER_ADMIN create a MARKETING_HEAD", async () => {
    const email = `route-mh-${Date.now()}@example.com`;
    createdEmails.push(email);

    const res = await postUsers(
      { role: "MARKETING_HEAD", name: "Route MH", email, employeeId: "E-1", phone: "9876543210" },
      `${SESSION_COOKIE_NAME}=${superAdminToken}`,
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.email).toBe(email);
    expect(typeof body.tempPassword).toBe("string");
  });

  it("returns 403 (not 500) when the role can't be created by this actor", async () => {
    const mhEmail = `route-mh-actor-${Date.now()}@example.com`;
    createdEmails.push(mhEmail);
    const mhCreateRes = await postUsers(
      { role: "MARKETING_HEAD", name: "MH Actor", email: mhEmail, employeeId: "E-2", phone: "9876543210" },
      `${SESSION_COOKIE_NAME}=${superAdminToken}`,
    );
    const mh = await mhCreateRes.json();
    const mhToken = (await createSession(mh.id)).token;
    await pool.query("UPDATE users SET must_change_password = false WHERE id = $1", [mh.id]);

    // A Marketing Head can create Pre-sales/Salesperson, but not HR.
    const res = await postUsers(
      { role: "HR", name: "Should Fail", email: `route-fail-${Date.now()}@example.com`, employeeId: "E-3", phone: "9876543210" },
      `${SESSION_COOKIE_NAME}=${mhToken}`,
    );
    expect(res.status).toBe(403);
  });

  it("rejects a create without employee ID or phone", async () => {
    const cookie = `${SESSION_COOKIE_NAME}=${superAdminToken}`;
    const base = { role: "MARKETING_HEAD", name: "No Ids", email: `route-noid-${Date.now()}@example.com` };
    expect((await postUsers({ ...base, phone: "9876543210" }, cookie)).status).toBe(400);
    expect((await postUsers({ ...base, employeeId: "E-4" }, cookie)).status).toBe(400);
  });
});

function getUsers(query: string, cookie?: string) {
  return GET(
    new Request(`http://localhost/api/users${query}`, {
      headers: cookie ? { cookie } : {},
    }),
  );
}

describe("GET /api/users", () => {
  it("rejects an unauthenticated request", async () => {
    expect((await getUsers("")).status).toBe(401);
  });

  it("returns the role-scoped list for an authenticated SUPER_ADMIN", async () => {
    const res = await getUsers("", `${SESSION_COOKIE_NAME}=${superAdminToken}`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.users)).toBe(true);
  });
  it("shows archived users to ACCOUNTANT (read-only) and HR (can restore), not the Team list to ACCOUNTANT", async () => {
    const stamp = Date.now();
    const make = async (role: "ACCOUNTANT" | "HR" | "SALESPERSON", tag: string) => {
      const email = `route-${tag}-${stamp}@example.com`;
      createdEmails.push(email);
      const u = await createUser(pool, { creatorId: superAdminId, creatorRole: "SUPER_ADMIN", role, name: tag, email, employeeId: `E-${tag}`, phone: "9876543211" });
      await pool.query("UPDATE users SET must_change_password = false WHERE id = $1", [u.id]);
      return u;
    };
    const accountant = await make("ACCOUNTANT", "acc");
    const hr = await make("HR", "hr");
    const gone = await make("SALESPERSON", "gone");
    await pool.query("UPDATE users SET status = 'INACTIVE', archived_at = now() WHERE id = $1", [gone.id]);
    const accCookie = `${SESSION_COOKIE_NAME}=${(await createSession(accountant.id)).token}`;
    const hrCookie = `${SESSION_COOKIE_NAME}=${(await createSession(hr.id)).token}`;
    const archivedIds = async (cookie: string) => {
      const res = await getUsers("?archived=true&pageSize=100", cookie);
      expect(res.status).toBe(200);
      return ((await res.json()).users as { id: number }[]).map((u) => u.id);
    };

    expect(await archivedIds(accCookie)).toContain(gone.id);
    expect(await archivedIds(hrCookie)).toContain(gone.id);
    expect((await getUsers("", accCookie)).status).toBe(403);

    const restore = (cookie: string) => RESTORE(new Request(`http://localhost/api/users/${gone.id}/restore`, { method: "POST", headers: { cookie } }), { params: Promise.resolve({ id: String(gone.id) }) });
    expect((await restore(accCookie)).status).toBe(403);
    expect((await restore(hrCookie)).status).toBe(200);
    const { rows } = await pool.query("SELECT archived_at FROM users WHERE id = $1", [gone.id]);
    expect(rows[0].archived_at).toBeNull();
  });
});
