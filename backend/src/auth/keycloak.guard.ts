import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import * as jwt from "jsonwebtoken";
import { JwksClient } from "jwks-rsa";
import { IS_PUBLIC_KEY } from "./public.decorator";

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
  constructor(private reflector: Reflector) {}

  private client = new JwksClient({
    jwksUri: `${process.env.KEYCLOAK_ISSUER}/protocol/openid-connect/certs`,
  });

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
        { algorithms: ["RS256"] },
        (err, decoded) => {
          if (err) return reject(new UnauthorizedException("Invalid token"));
          resolve(decoded);
        }
      );
    });
  }
}
