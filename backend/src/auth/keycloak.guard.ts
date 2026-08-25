import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import * as jwt from "jsonwebtoken";
import { JwksClient } from "jwks-rsa";
import { IS_PUBLIC_KEY } from "./public.decorator";

export interface KeycloakJwtConfig {
  issuer: string;
  audience: string;
  jwksUri: string;
}

export function resolveKeycloakJwtConfig(env: NodeJS.ProcessEnv = process.env): KeycloakJwtConfig {
  const rawIssuer = env.KEYCLOAK_ISSUER?.trim();
  const audience = env.KEYCLOAK_AUDIENCE?.trim();
  const jwksUri = env.KEYCLOAK_JWKS_URI?.trim();
  if (!rawIssuer) throw new Error("KEYCLOAK_ISSUER is required for JWT verification");
  if (!audience) throw new Error("KEYCLOAK_AUDIENCE is required for JWT verification");
  if (!jwksUri) throw new Error("KEYCLOAK_JWKS_URI is required for JWT verification");

  let issuerUrl: URL;
  try {
    issuerUrl = new URL(rawIssuer);
  } catch {
    throw new Error("KEYCLOAK_ISSUER must be a valid absolute URL");
  }
  if (issuerUrl.protocol !== "http:" && issuerUrl.protocol !== "https:") {
    throw new Error("KEYCLOAK_ISSUER must use http or https");
  }

  let jwksUrl: URL;
  try {
    jwksUrl = new URL(jwksUri);
  } catch {
    throw new Error("KEYCLOAK_JWKS_URI must be a valid absolute URL");
  }
  if (jwksUrl.protocol !== "http:" && jwksUrl.protocol !== "https:") {
    throw new Error("KEYCLOAK_JWKS_URI must use http or https");
  }

  const issuer = rawIssuer.replace(/\/+$/, "");
  return {
    issuer,
    audience,
    jwksUri,
  };
}

/**
 * Verifies the Bearer token attached by the frontend (see frontend/lib/api.ts)
 * against Keycloak's public signing keys — this is what actually enforces
 * Login in Section 1 of the workflow at the API level, not just the UI level.
 *
 * Applied globally in main.ts. Routes marked with @Public() (e.g. health
 * checks) skip verification entirely.
 */
@Injectable()
export class KeycloakGuard implements CanActivate {
  private readonly jwtConfig: KeycloakJwtConfig;
  private readonly client: JwksClient;

  constructor(private reflector: Reflector) {
    this.jwtConfig = resolveKeycloakJwtConfig();
    this.client = new JwksClient({ jwksUri: this.jwtConfig.jwksUri });
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith("Bearer ")) {
      throw new UnauthorizedException("Missing bearer token");
    }
    const token = authHeader.slice("Bearer ".length);

    const decoded = await this.verify(token);
    // Attach the decoded user onto the request so controllers/services
    // can read req.user.sub (Keycloak user id) and req.user.roles.
    req.user = {
      sub: decoded.sub,
      email: decoded.email,
      roles: decoded.realm_access?.roles?.filter((r: string) =>
        ["employee", "manager", "executive", "admin"].includes(r)
      ) ?? [],
    };
    return true;
  }

  private verify(token: string): Promise<any> {
    return new Promise((resolve, reject) => {
      jwt.verify(
        token,
        (header, callback) => {
          this.client.getSigningKey(header.kid, (err, key) => {
            if (err) return callback(err);
            callback(null, key.getPublicKey());
          });
        },
        {
          algorithms: ["RS256"],
          issuer: this.jwtConfig.issuer,
          audience: this.jwtConfig.audience,
        },
        (err, decoded) => {
          if (err) return reject(new UnauthorizedException("Invalid token"));
          resolve(decoded);
        }
      );
    });
  }
}
