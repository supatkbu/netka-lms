import { Injectable } from "@nestjs/common";
import * as http from "http";
import { randomUUID } from "crypto";

/**
 * Thin client around Moodle's Web Service REST API.
 * Every custom service in this backend goes through here instead of
 * touching Moodle's MariaDB directly — keeps us safe across Moodle upgrades.
 *
 * Requires a Moodle web service token with the right capabilities enabled
 * (Site administration > Server > Web services > Manage tokens).
 */
@Injectable()
export class MoodleClient {
  // MOODLE_URL (http://moodle:80) is the Docker-network address this
  // backend actually connects to. Moodle's config.php has
  // $CFG->wwwroot = http://localhost:8080 (the browser-facing address) —
  // Moodle's core bootstrap 303-redirects ("X-Redirect-By: Moodle") any
  // request whose Host header doesn't match wwwroot, straight back to
  // localhost:8080, which isn't reachable from inside this container. The
  // fix is to connect to MOODLE_URL but send a Host header matching
  // wwwroot, same dual-address trick used for Keycloak in lib/auth.ts.
  // fetch()/undici refuses to override the Host header (a forbidden header
  // per the Fetch spec), so this uses Node's http module directly instead.
  private readonly baseUrl = process.env.MOODLE_URL || "http://localhost:8080";
  private readonly wwwrootHost = process.env.MOODLE_WWWROOT_HOST || "localhost:8080";
  private readonly token = process.env.MOODLE_WS_TOKEN || "";

  private call<T>(wsfunction: string, params: Record<string, any> = {}): Promise<T> {
    const url = new URL(`${this.baseUrl}/webservice/rest/server.php`);
    url.searchParams.set("wstoken", this.token);
    url.searchParams.set("wsfunction", wsfunction);
    url.searchParams.set("moodlewsrestformat", "json");
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)));

    return new Promise<T>((resolve, reject) => {
      const req = http.request(
        url,
        { method: "POST", headers: { Host: this.wwwrootHost } },
        (res) => {
          // Buffer raw chunks and decode once at the end — `body += chunk`
          // implicitly calls chunk.toString("utf8") on each fragment
          // separately, corrupting any multi-byte UTF-8 character (e.g.
          // Thai course names/summaries) that lands across a chunk
          // boundary. Same bug class that corrupted 7 live lesson
          // documents during a MinIO upload/verify pass on 2026-08-17
          // (see agent-log.json log-94/95/96) — fixed the same way there.
          const chunks: Buffer[] = [];
          res.on("data", (chunk) => chunks.push(chunk));
          res.on("end", () => {
            const body = Buffer.concat(chunks).toString("utf8");
            if (res.statusCode !== 200) {
              reject(new Error(`Moodle WS call failed: ${wsfunction} (${res.statusCode})`));
              return;
            }
            const data = JSON.parse(body);
            if (data?.exception) {
              reject(new Error(`Moodle WS error: ${data.message}`));
              return;
            }
            resolve(data as T);
          });
        }
      );
      req.on("error", reject);
      req.end();
    });
  }

  getCourses() {
    return this.call<any[]>("core_course_get_courses");
  }

  getCourseById(courseId: string) {
    return this.call<any>("core_course_get_courses_by_field", { field: "id", value: courseId });
  }

  // Section 0 (Admin — Course & Content Management): "เผยแพร่รายวิชา" step of
  // the Admin course wizard. Only the fields Moodle's course object actually
  // has are sent here. Netka-specific metadata is persisted separately in
  // CourseMeta by CoursesService.create/updateSkillTags.
  createCourse(params: { shortname: string; fullname: string; categoryid?: number; summary?: string }) {
    return this.call<any[]>("core_course_create_courses", {
      "courses[0][shortname]": params.shortname,
      "courses[0][fullname]": params.fullname,
      "courses[0][categoryid]": params.categoryid ?? 1,
      "courses[0][summary]": params.summary ?? "",
    });
  }

  // Course title/summary and the course-wide availability window are native
  // Moodle fields. Keep updates on the supported Web Service boundary rather
  // than writing Moodle's MariaDB tables directly.
  updateCourse(
    courseId: string,
    params: { fullname?: string; summary?: string; startdate?: number; enddate?: number }
  ) {
    const payload: Record<string, string | number> = { "courses[0][id]": courseId };
    if (params.fullname !== undefined) payload["courses[0][fullname]"] = params.fullname;
    if (params.summary !== undefined) payload["courses[0][summary]"] = params.summary;
    if (params.startdate !== undefined) payload["courses[0][startdate]"] = params.startdate;
    if (params.enddate !== undefined) payload["courses[0][enddate]"] = params.enddate;
    return this.call<void>("core_course_update_courses", payload);
  }

  // moodleUserId is Moodle's own internal integer user id — NOT the
  // Keycloak UUID. Resolve one via MoodleUserProvisioningService first;
  // passing a Keycloak id here is exactly what used to make every call
  // fail with "Invalid parameter value detected".
  enrolUser(moodleUserId: number, courseId: string, roleId = 5 /* student */) {
    return this.call<void>("enrol_manual_enrol_users", {
      "enrolments[0][roleid]": roleId,
      "enrolments[0][userid]": moodleUserId,
      "enrolments[0][courseid]": courseId,
    });
  }

  // Part of the Keycloak↔Moodle user bridge (see MoodleUserLink) — looks up
  // an existing Moodle account by email or username before ever creating a
  // new one, so an admin who already provisioned Moodle users by hand
  // doesn't end up with duplicates.
  async getUserByField(field: "email" | "username", value: string): Promise<{ id: number } | undefined> {
    const users = await this.call<{ id: number }[]>("core_user_get_users_by_field", {
      field,
      "values[0]": value,
    });
    return users[0];
  }

  // Creates a Moodle "shadow" account for a Keycloak-identified user.
  // auth: "nologin" — this account is never meant to log in to Moodle
  // directly (Keycloak SSO owns real authentication); it exists purely so
  // Moodle's enrolment/completion/grade web services have a real userid to
  // attach to. The password is still required by the create-user WS call
  // even though nologin never checks it, so a random one-off value is fine.
  async createUser(params: { username: string; email: string; firstname: string; lastname: string }): Promise<number> {
    const randomPassword = `Netka-${randomUUID()}!A1`;
    const users = await this.call<{ id: number }[]>("core_user_create_users", {
      "users[0][username]": params.username,
      "users[0][email]": params.email,
      "users[0][firstname]": params.firstname,
      "users[0][lastname]": params.lastname,
      "users[0][auth]": "nologin",
      "users[0][password]": randomPassword,
    });
    return users[0].id;
  }

  // Not wired to any endpoint yet (see EnrollmentsService progressPercent
  // comment) — when it is, userId here needs the same moodleUserId
  // resolution as enrolUser above, not a raw Keycloak id.
  getUserCompletion(userId: string, courseId: string) {
    return this.call<any>("core_completion_get_course_completion_status", {
      courseid: courseId,
      userid: userId,
    });
  }
}
