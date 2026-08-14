const fs = require("fs");
const crypto = require("crypto");

const data = JSON.parse(fs.readFileSync(__dirname + "/ndpp-curriculum.json", "utf8"));
const idMapLines = fs.readFileSync(__dirname + "/moodle-course-ids.txt", "utf8").trim().split("\n");
const courseIdByShortname = {};
idMapLines.forEach((line) => {
  const [shortname, jsonPart] = line.split("|");
  const parsed = JSON.parse(jsonPart);
  courseIdByShortname[shortname] = String(parsed[0].id);
});

function levelFor(index) {
  if (index < 4) return "101";
  if (index < 8) return "201";
  if (index < 11) return "301";
  if (index < 15) return "401";
  return "501";
}

function esc(s) {
  return String(s == null ? "" : s).replace(/'/g, "''");
}

const sql = [];
const uploads = []; // { storageKey, html, mimeType }

sql.push("BEGIN;");

data.children.forEach((cat, i) => {
  const shortname = `NDPP-M${String(i + 1).padStart(2, "0")}`;
  const courseId = courseIdByShortname[shortname];
  if (!courseId) throw new Error("missing courseId for " + shortname);
  const level = levelFor(i);
  const hours = Math.max(2, Math.round(cat.children.length * 0.5));
  const tag = cat.name.replace(/^\d+\.\s*/, "");
  const titleTh = cat.name;

  sql.push(
    `INSERT INTO course_meta ("courseId", hours, tag, level, "titleTh", status, visibility, "durationUnit", origin) VALUES ` +
      `('${courseId}', ${hours}, '${esc(tag)}', '${level}', '${esc(titleTh)}', 'published', 'public', 'hours', 'internal');`
  );

  cat.children.forEach((topic, ti) => {
    const chapterId = crypto.randomUUID();
    const lessonId = crypto.randomUUID();
    const contentFileId = crypto.randomUUID();
    const storageKey = `${lessonId}/${crypto.randomUUID()}-content.html`;

    sql.push(
      `INSERT INTO chapters ("chapterId", "courseId", title, "order") VALUES ` +
        `('${chapterId}', '${courseId}', '${esc(topic.name)}', ${ti});`
    );
    sql.push(
      `INSERT INTO lessons ("lessonId", "chapterId", title, type, "durationMinutes", "completionRule", "order") VALUES ` +
        `('${lessonId}', '${chapterId}', '${esc(topic.name)}', 'Document', 15, 'manual', 0);`
    );
    sql.push(
      `INSERT INTO content_files ("contentFileId", "lessonId", "fileName", "contentType", language, title, description, "storageKey", "mimeType", status, published) VALUES ` +
        `('${contentFileId}', '${lessonId}', 'content.html', 'Document', 'TH', '${esc(topic.name)}', '${esc(topic.desc || "")}', '${storageKey}', 'text/html', 'ready', true);`
    );

    const html = `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>${escHtml(topic.name)}</title></head><body><h1>${escHtml(topic.name)}</h1><p>${escHtml(topic.desc || "")}</p></body></html>`;
    uploads.push({ storageKey, html });
  });
});

sql.push("COMMIT;");

function escHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

fs.writeFileSync(__dirname + "/seed.sql", sql.join("\n"));
fs.writeFileSync(__dirname + "/minio-manifest.json", JSON.stringify(uploads));
console.log("wrote seed.sql (", sql.length, "statements) and minio-manifest.json (", uploads.length, "files)");
