# Prod snapshot 2026-11-05 (nks-lms-app 10.1.1.181)

- frontend/: exact copy of /home/netka/build/nlg-adminpreview4-20261104-frontend (image netka-lms-frontend:nlg-adminpreview4-20261104). .env*, node_modules, .next excluded.
- backend/: commit 0652a65 (image netka-lms-backend:health-0652a65). Prod build dir is identical except *.spec.ts files.
- Diff vs branch fix/ui-test-2026-10-19 is intentional: prod carries dark-mode contrast fixes (globals.css, theme-tokens.css, Pill, courseStatus) that git lacks.
