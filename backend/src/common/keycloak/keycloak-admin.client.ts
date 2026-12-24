import { Injectable } from "@nestjs/common";
import { randomBytes } from "crypto";

export interface KeycloakUser {
  id: string;
  username: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  // Keycloak's own login-gate flag — false means the account exists (and
  // keeps every historical foreign-keyed row: enrollments, quiz attempts,
  // certificates, audit trail) but can no longer authenticate. This is the
  // "offboard an employee" flag (see setUserEnabled below); Keycloak
  // already returns it on every user representation, this just types it.
  enabled?: boolean;
  // Unix ms epoch Keycloak sets when the account is created — already
  // present on every user representation returned by listAllUsers()/
  // getUser(), just not typed until the pending-SSO-user admin queue
  // (BulkImportService.listPendingSsoUsers) needed to sort "who signed up
  // most recently" first.
  createdTimestamp?: number;
}

// Charset avoids visually-ambiguous glyphs (0/O, 1/l/I) and stays within a
// range that's always safe inside a JSON string body (no quotes/backslashes)
// — this still has to survive being read once and typed in by a new hire,
// even though UPDATE_PASSWORD forces them to replace it on first login.
const TEMP_PASSWORD_CHARSET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*";

// Generates ONE cryptographically random temporary password per call
// (crypto.randomBytes — never Math.random, never derived from the username).
// This replaces the old `temporaryPasswordFor(username)` template
// (`Netka-${username}-${year}!`), which let anyone who knew/guessed a
// username compute the exact password Keycloak had set for them before the
// real owner ever logged in — confirmed exploitable against real accounts.
// Callers that need to *show* the password to an admin (create-employee
// response, the CLI import script's console output) must capture the value
// returned by createUser() below rather than recomputing it — there is no
// deterministic way to reconstruct a password after the fact anymore, by
// design.
export function generateTemporaryPassword(length = 20): string {
  const bytes = randomBytes(length);
  let password = "";
  for (let i = 0; i < length; i++) {
    password += TEMP_PASSWORD_CHARSET[bytes[i] % TEMP_PASSWORD_CHARSET.length];
  }
  return password;
}

/**
 * Thin client around Keycloak's Admin REST API. This app has no local
 * "Users" table (see user-department.entity.ts) — Keycloak is the only
 * real source of employee display names and role membership, so the
 * Executive Dashboard's employee/manager lists go through here rather
 * than fabricating names from userId UUIDs.
 */
@Injectable()
export class KeycloakAdminClient {
  private readonly issuer = process.env.KEYCLOAK_ISSUER || "http://localhost:8081/realms/netka-academy";
  // Token issuer is browser-facing and must match the JWT `iss` claim, while
  // Admin REST calls originate inside Docker and must use the network-local
  // Keycloak address. Never derive server-to-server reachability from issuer.
  private readonly baseUrl = (process.env.KEYCLOAK_INTERNAL_URL || this.issuer.split("/realms/")[0]).replace(/\/+$/, "");
  private readonly realm = this.issuer.split("/realms/")[1];
  private readonly adminUser = process.env.KEYCLOAK_ADMIN_USERNAME || "admin";
  private readonly adminPassword = process.env.KEYCLOAK_ADMIN_PASSWORD || "";

  private tokenCache: { token: string; expiresAt: number } | null = null;

  private async getToken(): Promise<string> {
    if (this.tokenCache && this.tokenCache.expiresAt > Date.now()) return this.tokenCache.token;
    const res = await fetch(`${this.baseUrl}/realms/master/protocol/openid-connect/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: "admin-cli",
        username: this.adminUser,
        password: this.adminPassword,
        grant_type: "password",
      }),
    });
    if (!res.ok) throw new Error(`Keycloak admin token request failed (${res.status})`);
    const data = (await res.json()) as { access_token: string; expires_in: number };
    this.tokenCache = { token: data.access_token, expiresAt: Date.now() + Math.max(0, data.expires_in - 10) * 1000 };
    return this.tokenCache.token;
  }

  // Keycloak's list endpoints are paginated (`first`/`max`) — a single
  // `?max=500` call silently drops everyone past the first page once the
  // realm grows, so every list read goes through this page-walker instead.
  private async fetchAllPages(path: string): Promise<KeycloakUser[]> {
    const token = await this.getToken();
    const pageSize = 200;
    const all: KeycloakUser[] = [];
    for (let first = 0; ; first += pageSize) {
      const sep = path.includes("?") ? "&" : "?";
      const res = await fetch(`${this.baseUrl}/admin/realms/${this.realm}${path}${sep}first=${first}&max=${pageSize}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return all;
      const page = (await res.json()) as KeycloakUser[];
      all.push(...page);
      if (page.length < pageSize) return all;
    }
  }

  /** All users in the realm, every page. */
  async listAllUsers(): Promise<KeycloakUser[]> {
    return this.fetchAllPages("/users");
  }

  /** Single user by id — used by the PDPA data-subject access export to get real name/email. */
  async getUser(userId: string): Promise<KeycloakUser | undefined> {
    const token = await this.getToken();
    const res = await fetch(`${this.baseUrl}/admin/realms/${this.realm}/users/${userId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return undefined;
    return (await res.json()) as KeycloakUser;
  }

  /**
   * Federated-identity links for this user — e.g. the "microsoft" broker
   * link Keycloak creates automatically the first time someone logs in via
   * the Entra ID SSO connection (see BulkImportService.listPendingSsoUsers,
   * which uses this to tell an admin a pending account actually came from
   * SSO rather than some other path). Empty array — not an error — for a
   * user with no federated identity, same as Keycloak's own API behavior.
   */
  async getUserFederatedIdentities(
    userId: string
  ): Promise<{ identityProvider: string; userId: string; userName: string }[]> {
    const token = await this.getToken();
    const res = await fetch(`${this.baseUrl}/admin/realms/${this.realm}/users/${userId}/federated-identity`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    return (await res.json()) as { identityProvider: string; userId: string; userName: string }[];
  }

  /**
   * How this user can sign in: linked identity providers (e.g. "microsoft")
   * and whether a Keycloak password credential exists. Unlike
   * getUserFederatedIdentities this throws on any non-OK response, so a
   * caller can tell "no links" apart from "could not check" (2FA setup must
   * not fail open for Microsoft-only accounts).
   */
  async getUserLoginMethods(userId: string): Promise<{ identityProviders: string[]; hasPassword: boolean }> {
    const token = await this.getToken();
    const headers = { Authorization: `Bearer ${token}` };
    const base = `${this.baseUrl}/admin/realms/${this.realm}/users/${encodeURIComponent(userId)}`;
    const [linksRes, credsRes] = await Promise.all([
      fetch(`${base}/federated-identity`, { headers }),
      fetch(`${base}/credentials`, { headers }),
    ]);
    if (!linksRes.ok) throw new Error(`Keycloak federated-identity lookup failed (${linksRes.status})`);
    if (!credsRes.ok) throw new Error(`Keycloak credentials lookup failed (${credsRes.status})`);
    const links = (await linksRes.json()) as { identityProvider: string }[];
    const creds = (await credsRes.json()) as { type?: string }[];
    return {
      identityProviders: links.map((l) => l.identityProvider),
      hasPassword: creds.some((c) => c.type === "password"),
    };
  }

  /** Users holding a given realm role (e.g. "manager") — real role membership, not a guess. */
  async listUsersWithRole(role: string): Promise<KeycloakUser[]> {
    return this.fetchAllPages(`/roles/${role}/users`);
  }

  /** This user's real realm-role names (excludes the built-in `default-roles-*` mapping). */
  async getUserRealmRoles(userId: string): Promise<string[]> {
    const token = await this.getToken();
    const res = await fetch(`${this.baseUrl}/admin/realms/${this.realm}/users/${userId}/role-mappings/realm`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const roles = (await res.json()) as { name: string }[];
    return roles.map((r) => r.name).filter((name) => !name.startsWith("default-roles-"));
  }

  /**
   * Creates a new realm user with a fresh, cryptographically random
   * temporary password (UPDATE_PASSWORD required action forces a real reset
   * on first login — same pattern as import-employees.script.ts, now
   * reusable from an HTTP endpoint instead of only a one-off CLI script).
   *
   * Returns the password alongside the new userId — this is the ONLY place
   * the password is generated (generateTemporaryPassword() above), so
   * callers that need to display it to the creating admin must use this
   * return value instead of recomputing it separately.
   */
  async createUser(
    user: { username: string; firstName?: string; lastName?: string; email?: string }
  ): Promise<{ userId: string; temporaryPassword: string }> {
    const token = await this.getToken();
    const temporaryPassword = generateTemporaryPassword();
    const res = await fetch(`${this.baseUrl}/admin/realms/${this.realm}/users`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        emailVerified: false,
        enabled: true,
        requiredActions: ["UPDATE_PASSWORD"],
        credentials: [
          {
            type: "password",
            value: temporaryPassword,
            temporary: true,
          },
        ],
      }),
    });
    if (res.status === 409) throw new Error(`username "${user.username}" มีอยู่แล้วใน Keycloak`);
    if (res.status !== 201) throw new Error(`สร้างผู้ใช้ "${user.username}" ไม่สำเร็จ (${res.status}): ${await res.text()}`);
    const location = res.headers.get("Location") || "";
    const userId = location.split("/").pop();
    if (!userId) throw new Error(`ไม่พบ userId ของ "${user.username}" ใน response header`);
    return { userId, temporaryPassword };
  }

  /**
   * Admin password reset: sets a fresh cryptographically random TEMPORARY
   * password on an existing account (Keycloak adds UPDATE_PASSWORD, so the
   * owner must replace it at the next login — for a Microsoft SSO first
   * login this is the "verify existing account" password). Nothing else on
   * the account (roles, enrollments, team, federated links) is touched.
   * Returns the password so the calling endpoint can show it ONCE to the
   * admin; it is never stored or logged.
   */
  async resetPassword(userId: string): Promise<{ temporaryPassword: string }> {
    const token = await this.getToken();
    const temporaryPassword = generateTemporaryPassword();
    const res = await fetch(`${this.baseUrl}/admin/realms/${this.realm}/users/${userId}/reset-password`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "password", value: temporaryPassword, temporary: true }),
    });
    if (res.status === 404) throw new Error(`ไม่พบผู้ใช้ Keycloak (userId: ${userId})`);
    if (!res.ok) throw new Error(`รีเซ็ตรหัสผ่านไม่สำเร็จ (${res.status})`);
    return { temporaryPassword };
  }

  /**
   * Rollback path for the single-user create endpoint: if role/department/
   * org-unit provisioning fails *after* the Keycloak account already exists,
   * this removes it rather than leaving a half-provisioned account with no
   * role and no reporting linkage (invisible everywhere, but still a live
   * login). 404 is treated as success (already gone / never existed).
   */
  async deleteUser(userId: string): Promise<void> {
    const token = await this.getToken();
    const res = await fetch(`${this.baseUrl}/admin/realms/${this.realm}/users/${userId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`ลบผู้ใช้ Keycloak (userId: ${userId}) ไม่สำเร็จ (${res.status}): ${await res.text()}`);
    }
  }

  /** Immediately invalidates every active Keycloak session for this user. */
  async logoutUser(userId: string): Promise<void> {
    const token = await this.getToken();
    const res = await fetch(`${this.baseUrl}/admin/realms/${this.realm}/users/${userId}/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`ยกเลิก session ของผู้ใช้ Keycloak (userId: ${userId}) ไม่สำเร็จ (${res.status})`);
    }
  }

  /**
   * Offboard/reinstate an employee's login WITHOUT deleting the Keycloak
   * account or anything foreign-keyed to their userId elsewhere in this app
   * (enrollments, quiz attempts, certificates, department/team assignment,
   * org_audit_logs, pii_access_logs, PDPA consent history — none of that is
   * keyed by anything Keycloak owns, so none of it is touched here). This is
   * the safe default for "remove an employee" — see deleteUser() above for
   * the separate, genuinely destructive hard-delete path, which this method
   * deliberately does NOT call.
   *
   * enabled: false immediately blocks login (Keycloak enforces this at
   * token-issuance time — an existing session's access token still works
   * until it naturally expires, same as any other Keycloak account change;
   * this app has no server-side session-revocation list).
   */
  async setUserEnabled(userId: string, enabled: boolean): Promise<void> {
    const token = await this.getToken();
    const res = await fetch(`${this.baseUrl}/admin/realms/${this.realm}/users/${userId}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    });
    if (!res.ok) {
      throw new Error(`${enabled ? "เปิด" : "ปิด"}ใช้งานบัญชี Keycloak (userId: ${userId}) ไม่สำเร็จ (${res.status}): ${await res.text()}`);
    }
  }

  private async getRoleRepresentation(roleName: string, token: string): Promise<{ id: string; name: string }> {
    const res = await fetch(`${this.baseUrl}/admin/realms/${this.realm}/roles/${roleName}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`ไม่พบ role "${roleName}" ใน Keycloak realm`);
    return (await res.json()) as { id: string; name: string };
  }

  /**
   * Reassigns this user's role tier — removes whichever of the 4 tier roles
   * they currently hold and adds the new one, via Keycloak's real
   * role-mappings API (not a local flag this app invents on its own). Only
   * the 4 tier roles are ever touched here; any other realm role a user
   * might hold is left alone.
   */
  async setUserRealmRole(userId: string, newRole: string, tierRoles: string[]): Promise<void> {
    const token = await this.getToken();
    const current = await this.getUserRealmRoles(userId);
    const toRemove = current.filter((r) => tierRoles.includes(r) && r !== newRole);
    if (toRemove.length > 0) {
      const reps = await Promise.all(toRemove.map((r) => this.getRoleRepresentation(r, token)));
      await fetch(`${this.baseUrl}/admin/realms/${this.realm}/users/${userId}/role-mappings/realm`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(reps),
      });
    }
    if (!current.includes(newRole)) {
      const rep = await this.getRoleRepresentation(newRole, token);
      await fetch(`${this.baseUrl}/admin/realms/${this.realm}/users/${userId}/role-mappings/realm`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify([rep]),
      });
    }
  }
}

export function displayName(u: KeycloakUser | undefined): string {
  if (!u) return "-";
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
  return name || u.username;
}
