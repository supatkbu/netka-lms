import { describe, expect, it } from "vitest";
import { authCookiesToClear } from "./auth-cookies";

describe("authCookiesToClear", () => {
  it("clears plain next-auth cookies, including the chunked session token (http / localhost)", () => {
    const names = ["next-auth.session-token.0", "next-auth.session-token.1", "next-auth.csrf-token", "unrelated"];
    expect(authCookiesToClear(names)).toEqual([
      { name: "next-auth.session-token.0", secure: false },
      { name: "next-auth.session-token.1", secure: false },
      { name: "next-auth.csrf-token", secure: false },
    ]);
  });

  it("also clears the __Secure-/__Host- variants next-auth uses when NEXTAUTH_URL is https (production)", () => {
    // Before the fix only names starting with "next-auth." were cleared, so on https the
    // session survived logout and the user was still signed in.
    const names = ["__Secure-next-auth.session-token.0", "__Secure-next-auth.session-token.1", "__Host-next-auth.csrf-token", "__Secure-next-auth.callback-url"];
    expect(authCookiesToClear(names)).toEqual(names.map((name) => ({ name, secure: true })));
  });

  it("leaves other cookies alone", () => {
    expect(authCookiesToClear(["theme", "__Secure-other", "my-next-auth.x"])).toEqual([]);
  });
});
