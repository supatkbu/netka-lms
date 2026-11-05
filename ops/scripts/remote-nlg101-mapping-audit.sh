#!/usr/bin/env bash
set -euo pipefail
db="$(docker ps -q --filter name=netka_reporting-db | head -n 1)"
test -n "$db"
docker exec -i "$db" psql -U lms -d lms_reporting -P pager=off -F '|' -At <<'SQL'
\echo === SOURCE_COLUMNS ===
SELECT column_name,data_type,is_nullable FROM information_schema.columns WHERE table_name='source_documents' ORDER BY ordinal_position;
\echo === NLG_SOURCE_DOCUMENTS ===
SELECT "sourceDocumentId","productId",category,title,"fileName",COALESCE(version,''),language,COALESCE("sourcePath",''),COALESCE("storageKey",''),status,"isLatestVersion","containsSensitiveData"
FROM source_documents
WHERE lower("productId") LIKE '%nlg%' OR lower(title) LIKE '%nlg%' OR lower("fileName") LIKE '%nlg%' OR lower("fileName") LIKE '%network%' OR lower("fileName") LIKE '%metric%'
ORDER BY "productId",category,title;
\echo === ACTIVE_COMPETENCIES ===
SELECT c."competencyId",c.name,c.status,s."skillId",s.name,COALESCE(s.description,'')
FROM competencies c LEFT JOIN competency_skills s ON s."competencyId"=c."competencyId"
WHERE c.status='active'
ORDER BY c.name,s.name;
\echo === EXISTING_NLG_SKILL_WEIGHTS ===
SELECT w."courseId",m."shortname",m."titleTh",w."skillName",w.weight
FROM course_skill_weights w JOIN course_meta m ON m."courseId"=w."courseId"
WHERE lower(m."shortname") LIKE '%nlg%' OR lower(m."titleTh") LIKE '%nlg%'
ORDER BY w."skillName",w."courseId";
\echo === ALL_DISTINCT_WEIGHT_SKILLS ===
SELECT "skillName",count(*),sum(weight) FROM course_skill_weights GROUP BY "skillName" ORDER BY "skillName";
SQL
