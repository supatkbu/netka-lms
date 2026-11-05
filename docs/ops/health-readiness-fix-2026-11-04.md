# Production health/readiness fix — 2026-11-04

## Scope

Backend readiness probe only. No frontend, LMS content, learner data, schema,
migration ledger, or reverse-proxy configuration was changed.

## Root cause

The backend health module used a generic fetch of the Moodle root URL. Moodle
correctly returned HTTP 303 to its canonical `localhost:8080` URL, but following
that redirect from the backend container caused `ECONNREFUSED`. Moodle web
service traffic itself was available.

## Change

- Commit: `0652a65` (`fix(health): probe Moodle with canonical host`)
- Files: `backend/src/health.module.ts`, `backend/src/health.module.spec.ts`
- Image: `netka-lms-backend:health-0652a65`
- Previous/rollback image retained: `netka-lms-backend:topicdel-20261027`
- New probe requests the internal Moodle login endpoint with the configured
  canonical `Host`, supports HTTP/HTTPS, uses an absolute deadline, and requires
  exact HTTP 200. Redirects and unavailable/stalled responses fail closed.

## Safety gates

- Targeted test suite: 9/9 passed.
- Old and new compiled migration counts: 15/15.
- Old and new compiled migration aggregate SHA-256:
  `350b2e0727b0f6b0dd5447228a7ad97cb6b25a6d126bda003069f8855e0f49e6`.
- No migration was executed and no migration ledger row was changed.
- Frontend remained `netka-lms-frontend:nlg-adminpreview4-20261104`.

## Production verification

- Backend service: 1/1, image `netka-lms-backend:health-0652a65`.
- Direct backend-container `GET http://127.0.0.1:4000/health`: HTTP 200,
  `{"status":"ok"}`.
- Moodle canonical-host probe: HTTP 200.
- MinIO live probe: HTTP 200.
- Keycloak JWKS: HTTP 200 with two keys.
- Reporting database is included in the aggregate backend health check.
- Backend log scan after deployment found no error, exception, connection
  refusal, or migration failure.

## External route clarification

`https://learn.netka.internal/api/health` returns HTTP 307 to login. This is not
the backend readiness endpoint: the production nginx configuration routes all
`learn.netka.internal` paths (except `/netka-content/`) to the Next.js frontend
at port 3000, whose authentication middleware protects `/api/health`. There is
no nginx `/api` route to the backend. Therefore the authoritative readiness
evidence is the direct backend-container endpoint used above; no claim is made
that public `/api/health` returns 200.

## Known unrelated test state

Repository-wide TypeScript checking remains red because of pre-existing errors
in removed AI assistant code and an unrelated org-structure spec. The targeted
health tests and production runtime verification passed.
