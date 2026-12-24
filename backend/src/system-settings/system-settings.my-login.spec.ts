import { SystemSettingsController } from "./system-settings.module";

describe("SystemSettingsController.myLogin", () => {
  const make = (getUserLoginMethods: jest.Mock) =>
    new SystemSettingsController({} as any, { getUserLoginMethods } as any);

  it("returns the identity providers and password flag from Keycloak", async () => {
    const kc = jest.fn().mockResolvedValue({ identityProviders: ["microsoft"], hasPassword: false });
    await expect(make(kc).myLogin({ user: { sub: "u1" } })).resolves.toEqual({
      identityProviders: ["microsoft"],
      hasPassword: false,
    });
    expect(kc).toHaveBeenCalledWith("u1");
  });

  it("returns null (unknown) instead of [] when the Keycloak lookup fails, so the 2FA button does not fail open", async () => {
    const kc = jest.fn().mockRejectedValue(new Error("Keycloak credentials lookup failed (503)"));
    await expect(make(kc).myLogin({ user: { sub: "u1" } })).resolves.toEqual({ identityProviders: null, hasPassword: null });
  });

  it("returns null without calling Keycloak when there is no signed-in user", async () => {
    const kc = jest.fn();
    await expect(make(kc).myLogin({})).resolves.toEqual({ identityProviders: null, hasPassword: null });
    expect(kc).not.toHaveBeenCalled();
  });
});
