# Admin approval: production preflight evidence

Source report: D:/LMS/.Codex/backups/admin-course-approval/preflight-20261104T100115Z-940/preflight.log. User executed the read-only helper from Supat's Git Bash; parent read the resulting local report.

- Release commit: 59af0edcce2526aa9c08e7a573fc8f960b26722d.
- Current backend: netka-lms-backend:health-0652a65, running on nks-lms-app, Docker healthy. Reported image ID: sha256:5e875b19dcf521631e56967c240ee4e2a86ea4ae2ffeeae589a88873ddcfd477.
- Current frontend: netka-lms-frontend:nlg-adminpreview4-20261104, running on nks-lms-app, Docker healthy. Reported image ID: sha256:7db0febf42ba7a97d61b4dca61b2e4da01bc826accaba21939a33f9803cc3b9f.
- Selected backend source directory: /home/netka/build/health-0652a65-backend. All six application files changed by this release match normalized SHA256 of release parent sources.
- Selected frontend source directory: /home/netka/build/nlg-adminpreview4-20261104-frontend. ContentReviewStep.tsx and Dockerfile match normalized SHA256 of release parent sources. Verification compared 8 hashes, not every file in either build tree.
- Daily backup 2026-11-04: actual size and SHA256 match the supplied manifest for all six files (Keycloak, MinIO, Moodle data, Moodle HTML, Moodle DB, reporting DB).

No image was built, tagged, deleted or updated in this preflight; no migrations or publication occurred. Existing images are present but a deliberate rollback-retention operation has not yet been performed. Source-tree names and selected-file hashes alone do not prove whole-image parity.

Next gates: fresh reporting snapshot and isolated restore with matching public-table row counts, full build context/runtime parity checks (including migration files and preserved frontend build arguments), retained rollback images, traceable release image builds, and controlled rollout. Daily backup hash success is not restore proof.

## Fresh reporting backup/restore helper preparation

Prepared scripts/backup-restore-admin-approval.sh for Supat's authenticated terminal. It is not executed by the sandbox. It discovers the reporting container on the data node, checks the expected pinned PostgreSQL image, dumps a fresh consistent custom-format snapshot and checks public-table row counts before/after. Transfers to the local designated backup tree and ops are SHA256-verified.

The test restore uses a unique ID/label, --network none, no published ports, explicit PGDATA and a matching tmpfs mount, and a generated throwaway password that is not printed or placed in the command arguments. Only the owned test container is stopped; no deletion of containers, volumes or existing backups is performed. pg_restore errors are not ignored; potentially sensitive failure diagnostics remain private on ops.

Independent read-only review found one Important: source PGDATA override was not passed into the test environment. Regression reproduced the failure (missing explicit PGDATA), then explicit environment propagation and target environment/tmpfs assertions fixed it. Offline fake-Docker tests now pass 5/5: success, restore error, wrong network, wrong PGDATA, and count mismatch. bash -n passes. These are offline control-flow checks, not actual PostgreSQL/SSH integration proof.

Review limitations/rulings:

- Endpoint count equality and restored row counts are the intended gate, not proof of unchanged row contents or absence of concurrent writes. pg_dump supplies its own consistent snapshot; before/after counts changing aborts the helper.
- Actual SSH aliases, privileges, pinned-image presence, host disk/memory and restore timing remain runtime checks. The script fails rather than pulling a substitute image or assuming success. The tmpfs budget is 1 GiB and readiness allows 60 seconds.
- Local backups inherit Windows ACLs; the helper also requests restrictive modes, but no claim of Windows ACL verification is made.
- Restore deliberately omits original owners/ACLs. This is application-data restore validation, not full disaster-recovery or role/privilege fidelity certification.
- Minor deferred: EXIT cleanup cannot guarantee cleanup after host/process loss or every terminating signal. If interrupted, identify the exact test container by its netka.release-restore label matching the unique run ID, confirm it is the test target, then stop only that container. Never delete or stop a live service target. Stopped test metadata and all snapshots are retained for audit.

No release build or rollout is authorized by a test pass alone. Preserve migration parity, rollback images and the remaining release gates. No course review or publication is fabricated by this helper.

## Actual fresh backup / isolated restore result

User executed the helper. Audit directory: D:/LMS/.Codex/backups/admin-course-approval/admin-approval-20261104T101217Z-1616. Parent read backup-restore.log and restore-summary.txt and compared the three local count-artifact SHA256 values.

- Fresh reporting backup created on data, copied to the designated local backup tree and ops; transfer hashes pass at both destinations.
- Isolated target: restore-admin-approval-20261104T101217Z-1616, container ID d5b22a2aa2937e07da222ccf08417fb3f6ac6558dcaf475bcf5ca5672616cff9.
- Network none and no published ports verified by the helper; explicit PGDATA/tmpfs checks passed before restore.
- pg_restore returned zero errors; all 97 public-table counts match source before/after and restored database. Local source-before.tsv, source-after.tsv and restored-counts.tsv have identical SHA256 values.
- Owned test container was stopped by the EXIT cleanup before the helper completed. Snapshot and metadata remain retained. No production rows, migrations, service configuration or course publication changed.

Next: inspect exact existing public frontend settings/compiled rewrites/security headers, preserve current images, build from committed application sources using the verified baseline directories, compare compiled migration/runtime parity, then consider rollout. Merely using runtime settings as guessed build-time values is not acceptable; compare the existing generated configuration too.
