import { ReleaseControlError } from "./release-control.types";

export interface ReleaseControlActorGrant {
  readonly agentId: string;
  readonly permissions: readonly string[];
}

export interface ReleaseControlConfiguration {
  readonly finalOwner?: {
    readonly identity: string;
    readonly agentId: "AG31";
    readonly requiredPermission: string;
  };
  readonly actorsBySubject: Readonly<Record<string, ReleaseControlActorGrant>>;
}

export function resolveOptionalReleaseControlConfiguration(
  env: NodeJS.ProcessEnv = process.env,
): ReleaseControlConfiguration {
  try {
    return resolveReleaseControlConfiguration(env);
  } catch (error) {
    if (error instanceof ReleaseControlError && error.code === "MISSING_DEPENDENCY") {
      return Object.freeze({ actorsBySubject: Object.freeze({}) });
    }
    throw error;
  }
}

export const RELEASE_CONTROL_CONFIG = Symbol("RELEASE_CONTROL_CONFIG");

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new ReleaseControlError("MISSING_DEPENDENCY", `${name} is required`);
  return value;
}

export function resolveReleaseControlConfiguration(
  env: NodeJS.ProcessEnv = process.env,
): ReleaseControlConfiguration {
  const identity = required(env, "FINAL_RELEASE_OWNER_IDENTITY");
  const agentId = required(env, "FINAL_RELEASE_OWNER_AGENT_ID");
  const requiredPermission = required(env, "FINAL_RELEASE_OWNER_PERMISSION");
  if (agentId !== "AG31") {
    throw new ReleaseControlError("MISSING_DEPENDENCY", "FINAL_RELEASE_OWNER_AGENT_ID must be exactly AG31");
  }

  const rawMap = required(env, "RELEASE_CONTROL_ACTOR_MAP_JSON");
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawMap);
  } catch {
    throw new ReleaseControlError("MISSING_DEPENDENCY", "RELEASE_CONTROL_ACTOR_MAP_JSON must be valid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ReleaseControlError("MISSING_DEPENDENCY", "RELEASE_CONTROL_ACTOR_MAP_JSON must be a subject mapping");
  }

  const actorsBySubject: Record<string, ReleaseControlActorGrant> = {};
  for (const [subject, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!subject.trim() || !value || typeof value !== "object" || Array.isArray(value)) {
      throw new ReleaseControlError("MISSING_DEPENDENCY", "Every actor mapping requires a non-empty JWT subject and grant");
    }
    const grant = value as Record<string, unknown>;
    if (
      typeof grant.agentId !== "string" ||
      !grant.agentId.trim() ||
      !Array.isArray(grant.permissions) ||
      !grant.permissions.every((permission) => typeof permission === "string" && permission.trim())
    ) {
      throw new ReleaseControlError("MISSING_DEPENDENCY", `Invalid actor mapping for JWT subject ${subject}`);
    }
    actorsBySubject[subject] = Object.freeze({
      agentId: grant.agentId,
      permissions: Object.freeze([...grant.permissions]),
    });
  }
  const finalGrant = actorsBySubject[identity];
  if (
    !finalGrant ||
    finalGrant.agentId !== "AG31" ||
    !finalGrant.permissions.includes(requiredPermission)
  ) {
    throw new ReleaseControlError(
      "MISSING_DEPENDENCY",
      "Final Release Owner must have an exact JWT-subject actor mapping with AG31 and the configured permission",
    );
  }

  return Object.freeze({
    finalOwner: Object.freeze({ identity, agentId: "AG31" as const, requiredPermission }),
    actorsBySubject: Object.freeze(actorsBySubject),
  });
}
