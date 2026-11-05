#!/usr/bin/env bash
set -euo pipefail
db="$(docker ps -q --filter name=netka_reporting-db | head -n1)"
docker exec -i "$db" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
\echo === TAXONOMY_COLUMNS ===
SELECT table_name,column_name,data_type FROM information_schema.columns WHERE table_name IN ('competencies','competency_skills','course_meta') ORDER BY table_name,ordinal_position;
\echo === ACTIVE_TAXONOMY ===
SELECT c."competencyId",c.name,c.status,s."skillId",s.name,COALESCE(s.description,'') FROM competencies c LEFT JOIN competency_skills s ON s."competencyId"::text=c."competencyId"::text WHERE c.status='active' ORDER BY c.name,s.name;
\echo === EXACT_SOURCES ===
SELECT "sourceDocumentId","productId",category,title,"fileName",COALESCE(version,''),"sourcePath",status,"containsSensitiveData" FROM source_documents WHERE "fileName" IN ('NLG_Metric_Log_Support_Document.pdf','NTS4003.1-2560_Manual_TH_v2.1.0.docx','NLG_Slide training_V.1.0.0.pptx','3.InstallationGuide_NLG_v2.8.0_Revise.pdf','NLG_Data_Dictionary_v2.1.0_20220805.xlsx') ORDER BY "fileName";
\echo === NLG_COURSE_COLUMNS_AND_WEIGHTS ===
SELECT m."courseId",m."titleTh",w."skillName",w.weight FROM course_meta m JOIN course_skill_weights w ON w."courseId"=m."courseId" WHERE lower(m."titleTh") LIKE '%nlg%' ORDER BY m."courseId",w."skillName";
SQL
