# Production verification: learning results

- Date: 2026-11-04 (Asia/Bangkok)
- URL: `https://learn.netka.internal/admin/learning-results`
- Scope: historical items T-20261016-01 (employee search dropdown) and T-20261016-03 (in-progress percentage)
- Safety: read-only UI/API/DB verification only; no enrollment, score, or progress records were changed.

## Browser evidence (actual interaction)

The employee search control was clicked in the live Production UI, `Sutasinee` was typed, and the visible dropdown option `Sutasinee Somsrisuk — sutasinee@netkasystem.com · Project Delivery` was selected with the keyboard.

After selection, the live page showed:

| Summary/row | Production UI result |
| --- | --- |
| Employee count | 1 |
| Enrollment count | 3 |
| Passed | 1 |
| In progress | 2 |
| Overdue | 0 |
| NDPP100 | Passed, 100% |
| NDPP200 | In progress, 20% |
| PMP101 | In progress, 0% |

All three visible rows belonged to `Sutasinee Somsrisuk`; no other employee row remained. This confirms the dropdown can be searched, an option can be selected, and the table is actually filtered on Production (not only exposed through accessibility markup or covered by a component test).

The temporary filter was then reset. The page returned to an empty employee search value with 14 employees and 51 enrollments. No form was submitted and no persistent data was modified.

## Progress and database comparison

Earlier in the same verification cycle, the unfiltered live UI showed real non-zero in-progress values including:

- Pichida Thakaewwong / NDPP700: 44%
- Patiphat Namrassee / NDPP600: 50%
- Sutasinee Somsrisuk / NDPP200: 13% at the earlier observation

A read-only Production database query joining enrollments, chapters, lessons, and lesson progress produced these samples:

| Learner | Course | Status | Stored enrollment progress | Total lessons | Completed lessons | Computed progress |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Pichida | course 81 | in-progress | 0 | 16 | 7 | 44% |
| Upsorn | course 76 | in-progress | 0 | 15 | 0 | 0% |
| Patiphat | course 80 | in-progress | 0 | 16 | 8 | 50% |
| Sutasinee | course 116 | in-progress | 0 | 21 | 0 | 0% |
| Sutasinee | course 76 | in-progress | 0 | 15 | 2 | 13% |

The final live dropdown check later showed Sutasinee / NDPP200 at 20%, indicating learner progress advanced after the earlier DB snapshot. The important behavior remains correct: the UI displays computed lesson progress for in-progress enrollments instead of blindly displaying the stored enrollment value of 0. Legitimate 0% values remain 0 when completed lessons are zero.

## Automated regression checks

- Frontend: `npm.cmd test -- --run "app/(app)/admin/learning-results/page.test.tsx"` — 3/3 tests passed, including employee selection and one-employee filtering.
- Backend: `npm.cmd test -- --runInBand src/learning-report/learning-report.module.spec.ts` — exit code 0.

## Conclusion

- T-20261016-01: verified on Production by actual dropdown search, option selection, and table filtering to one employee.
- T-20261016-03: verified on Production with live non-zero computed progress and read-only DB samples; legitimate zero-completion cases remain 0%.
- No code change or deployment was required for this verification. Historical fix commit: `58f6314`.

