# NLG101 source upload approval manifest — Production Course 127

## Requested destination and purpose

- Destination: internal Production MinIO bucket `netka-content`.
- Prefix: `library/NLG/course-127/sources/<sourceDocumentId>/<fileName>`.
- Purpose: make the exact authored sources behind NLG101 available to the admin-only source library and replace Windows-local-only catalog references with verifiable Production objects.
- Course must remain `draft/pending`; these uploads do not publish the course or approve review.
- Every upload must be verified by object size and SHA-256 before changing the SourceDocument row from `cataloged` to `uploaded`.

## Exact payload

| Code/use | Local source path | Bytes | SHA-256 | SourceDocument ID | Intended link |
|---|---|---:|---|---|---|
| Data Dictionary / RES-B context | `D:\LMS\lesson\NLG_รวม\D_lesson_NLG\01_Manuals\NLG_Data_Dictionary_v2.1.0_20220805.xlsx` | 339,897 | `EDB592CBB4BF567A0AA2D647F46A6BCB73FABC5DFD5CB0C0F40575C4300943BF` | existing `de64afc5-a7b3-4f5c-a2bc-4bac750f04cc` | existing `b6c90b9a-e3d3-46f1-af8e-e95af132aa73` |
| MET | `D:\LMS\lesson\NLG_รวม\D_lesson_NLG\01_Manuals\NLG_Metric_Log_Support_Document.pdf` | 160,058 | `1555F5828001FA604375A82C8BD0B002760C6F18F507A8A7C5A5DC387DE32068` | existing `cc1cee63-4c6d-4eed-a62a-e8211bca0c1a` | existing `17e40f8b-48a4-4dab-86b5-5a726b4ae6da` |
| SLIDE | `D:\LMS\lesson\NLG_รวม\D_lesson_NLG\02_Slides\NLG_Slide training_V.1.0.0.pptx` | 32,586,046 | `A0714571C6D933F827FD5FB679519A42DEC72767591DDC43B94DA3821B19D73E` | existing `085e707e-9e77-43f9-9400-46a97735a185` | existing `98559f5a-5ea2-4852-b727-23cf55930c5b` |
| SO217 | `D:\LMS\lesson\NLG_รวม\D_lesson_NLG\NLGv2.17.0\NLGv2.17.0\Presentation_SO_NLG-v2.17.0_Q3-2026.pptx` | 259,997,746 | `4856AC4825DBDFFE24ED35FD58409133E2960145E3AE5022EBE2F1595ACAFBA3` | proposed `ede72519-95ce-467c-a2e5-0a79191cafae` | proposed `a944d464-ba80-4b26-b1a7-a6c49c5d6041` |
| IG280 | `D:\LMS\lesson\NLG_รวม\D_lesson_NLG\_from_Z\OVA Official\3.InstallationGuide_NLG_v2.8.0_Revise.pdf` | 2,672,928 | `4130A51DA14F84545FE481F8F6473B180AD81385D407D00D0C9D44F48A4A3AA2` | proposed `0f1b6058-eae0-426d-93b2-6fb209319a3b` | proposed `49500400-58ec-4dd4-b234-ff0c002e05b8` |
| MAN260 | `D:\LMS\lesson\NLG_รวม\D_lesson_NLG\_from_Z\OVA Official\Support Documents\Documents\NLG_Manual_v2.6.0 - Copy.pdf` | 19,531,704 | `C9D1EC9692D20D6600913481FB188D1F7E87986D036FA88B3A21AF6FBA51F4F5` | existing `2e10e668-86b0-44bd-941d-92bd9dd00986` | existing `24ba7c6d-8b23-4a47-801c-ee4cf586fe80` |
| NTS | `D:\LMS\lesson\NLG_รวม\D_lesson_NLG-NTS4003.1\Document\NTS4003.1-2560_Manual_TH_v2.1.0.docx` | 7,694,770 | `2311FE34C63D7C52CEF079D9F5CFE13D0E30549B5DC0D819BBE70C2AC3EFD3EC` | existing `762fba54-8164-4472-8597-608e0bbb8fbf` | existing `9ac4f80b-9da0-4d69-8187-1404ff94ed24` |
| RES-A | `D:\LMS\lesson\NLG_รวม\_research_2026-10-20\A_version_changes.md` | 56,244 | `C732766D1B439A3DA67AC90B155EA362A203979C6C29CCB94F651D4F0E0E3BA1` | proposed `64c482f5-9322-45e5-ba49-9859cd50d697` | proposed `02d38a35-d411-432c-9105-49a47cac1671` |
| RES-B | `D:\LMS\lesson\NLG_รวม\_research_2026-10-20\B_apm_security_capacity.md` | 80,380 | `D03760E3E4C51058B7C914B3263F33B77716A83B4FC2325DDCA1C081B80E5F9E` | proposed `83db8f32-72c4-4338-8630-165659e536ab` | proposed `df517ad6-3aa9-4b02-9f0f-af6810ea42e2` |

## Classification and controls

- Treat all nine files as internal product/training material; SO217 is an internal sales/solution presentation and should receive the strictest admin-only access.
- The current catalog rows say `containsSensitiveData=false`, but upload approval should include authorization to inspect for secrets, personal data, customer identifiers and confidential distribution markings before committing `status=uploaded`.
- If inspection finds sensitive content, stop that individual file, retain `cataloged`, set `containsSensitiveData=true` with a non-secret note, and do not create its CourseSourceLink until a redacted asset exists.
- No public URL is intended. Access should use the existing authenticated admin library/presigned-object path only.

## Rejected action

The attempted transfer was rejected with: “This uploads nine potentially sensitive internal source files, including large manuals and presentations, to a Production host; the user did not explicitly authorize that exact payload and destination.” No file was transferred and no workaround was attempted.
