# Production readiness fix — 4 November 2026

## Scope and cause

The Moodle readiness request followed a canonical-host redirect to `localhost:8080` inside the backend container. Moodle Web Service requests already used the internal network address with Moodle's configured canonical Host and continued to succeed.

The fix probes Moodle's read-only login page through that internal address with the canonical Host. Only HTTP 200 succeeds; redirects, connection errors, aborted responses and the absolute timeout fail readiness. Database, MinIO and Keycloak checks remain in place.

## Source and deployment

- Source commit: `0652a65` (`fix(health): probe Moodle with canonical host`).
- Changed source: `backend/src/health.module.ts` and its focused test file only.
- Production image: `netka-lms-backend:health-0652a65`.
- Rollback image retained: `netka-lms-backend:topicdel-20261027`.
- Old and new images contain the same 15 compiled migration files with matching aggregate content hash. No migration or ledger update was performed.
- Focused health tests: 9 passed. Repository-wide TypeScript checking still has unrelated existing errors; it is not reported as passing.

## Production verification

- Backend rollout converged to 1/1.
- Independent root-agent check found the new image running with Docker health `healthy`.
- Independent HTTP request inside the running backend returned `HTTP/1.1 200 OK` with `{"status":"ok"}` at `/health` on port 4000.
- Dependency checks reported Moodle HTTP 200, MinIO HTTP 200, and Keycloak JWKS HTTP 200 with two keys; database connectivity is included in the successful readiness result.
- Frontend image remains `netka-lms-frontend:nlg-adminpreview4-20261104`.

The frontend container's own unauthenticated `/api/health` request redirects to login. The actual external `https://learn.netka.internal/api/health` was also verified to return HTTP 307 to login. Nginx routes application paths through the frontend, not directly to the backend. The fixed readiness endpoint is the backend's internal port 4000 `/health`; the public frontend route is not reported as HTTP 200. No frontend authentication or proxy routing was changed.

No course publication, enrollment, learner progress, score, content file or source-document upload was performed for this fix.
