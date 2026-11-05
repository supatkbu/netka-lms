# NLG-VP217 Course 146 — Supat coordination handoff

Scope: Course 146 only. User delegates LMS and Supat agents to finish corrective content, independent review, legitimate approval and publication. Course 147 is not included. No completion or publication is asserted by this handoff.

## Owners and acceptance criteria

| Work | Owner | Evidence required to close |
|---|---|---|
| Correct five lessons and upgrade assessment | lms-content-author | Source-grounded content; questions assessing VP-3; no guessed commands or version substitution |
| Source verification | researcher/main, with Supat source discovery | Verified screenshots 71–77, actual package/manifest/Makefile, approved install/upgrade/rollback, support matrix |
| Independent review | lms-qa-reviewer | Review exact corrected version and artifacts; do not treat author checks as independent review |
| Production metadata/files/release workflow | lms-lesson-importer | Backup/restore evidence, valid sources/skills/reviewer assignment, actual supported approval and readiness result |
| User test evidence | Supat/main | Exact source/target or fresh installation, package identity, redacted results including restore and post-upgrade checks |
| Central Supat task registration | SUPAT-AGENT-04 Follow-up | Update existing NLG parent task or add deduplicated child tasks; close only on evidence |

## Verified source discovery

Additional existing internal sources:

- `D:\LMS\lesson\NLG_รวม\D_lesson_NLG\_from_Z\OVA Official\v2.17.0\FullTest_RD_NLG-v2.17.0_Q2-2026.pdf` — 956799 bytes. Discovered, not yet reviewed here. Main notified for researcher inspection; a filename is not proof the specific course Lab passed.
- `D:\LMS\lesson\NLG_รวม\Z_OVA_Official_NLG\v2.17.0\FleetDM\fleetdm-plug-and-play\README.md` — 5183 bytes. Provides Lab/IP and Production/domain installer guidance. Read scoped sections only, excluding possible example secrets from output.
- Same folder `QUICK_START.txt` — 418 bytes. Present, not validated as executable package.

Inventory of local `Z_OVA_Official_NLG\v2.17.0` contains only the Transfer PPTX and these two FleetDM text files. Referenced installer, Compose and `.env.example` files do not exist in that local subtree. Therefore this discovery does not establish an authentic complete v2.17 installation package. Only C: and D: filesystem drives are mounted; original Z: share was not available through a mounted drive in this session. Do not substitute v2.18 files to close v2.17 gaps.

## Review and identity boundary

Importer was asked to verify actual existing eligible independent reviewer accounts and supported authenticated workflow read-only. No account/role creation, credential extraction, impersonation or approval as another user is authorized by agent delegation. Agent QA may supply an independent report, but this is not automatically an authenticated human review record. Owner `admin` cannot self-approve under current gate.

## Current state and next handoff

- Prior reports show Course146 draft, six files needing review, quiz draft, no source-registry links or skill weights, no review record and missing exact-version release dependencies.
- User reports tests passed; precise artifacts have been requested by main. Do not fabricate/relabel independent execution.
- Web checking was explicitly skipped by the user; retain NOT_TESTED rather than silently marking passed.
- No production changes, external messages, uploads, or central-backlog writes were performed by this coordination agent.
- `knowledge/backlog.md` has no literal VP217 entry. SUPAT-AGENT-04 should deduplicate against the existing general NLG task before adding a child record. This workspace handoff is not a substitute Supat knowledge store.

Pending: researcher findings, author outputs, importer reviewer check and independent QA outcome. Parent orchestrator owns consolidated final state and any further user decision. An external authenticated reviewer or missing package/test evidence may remain a genuine dependency; do not bypass the release gate.

## Connector and recording limits

Tool discovery in this agent session found no Microsoft 365/Outlook/SharePoint/Teams search connector. Therefore M365 package/guide search was not performed; this remains MISSING_DEPENDENCY, not a claim all internal repositories were searched. No external messages were sent to a Product Owner or other person. The non-secret source catalog with SHA256 values is `nlg-vp217-source-manifest-2026-11-04.json`.

Central registration is prepared as a handoff only, not registered. Learning-loop review found a new source-discovery fact and the recurring pitfall that document filenames do not prove executed Lab results. The actual Supat knowledge folder is accessible for reading but outside this session's write root; no `_inbox` write or replacement knowledge store was made.
