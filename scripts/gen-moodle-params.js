// Generates a curl --data-urlencode argument list (one per line) for
// core_course_create_courses, one course per curriculum category.
const fs = require("fs");
const data = JSON.parse(fs.readFileSync(__dirname + "/ndpp-curriculum.json", "utf8"));

function levelFor(index) {
  // index is 0-based (0..19) matching categories 1..20
  if (index < 4) return "101";
  if (index < 8) return "201";
  if (index < 11) return "301";
  if (index < 15) return "401";
  return "501";
}

const lines = [];
data.children.forEach((cat, i) => {
  const shortname = `NDPP-M${String(i + 1).padStart(2, "0")}`;
  const fullname = `NDPP: ${cat.name}`;
  const summary = (cat.meta && cat.meta.goal) || "";
  lines.push(`--data-urlencode`, `courses[${i}][shortname]=${shortname}`);
  lines.push(`--data-urlencode`, `courses[${i}][fullname]=${fullname}`);
  lines.push(`--data-urlencode`, `courses[${i}][categoryid]=1`);
  lines.push(`--data-urlencode`, `courses[${i}][summary]=${summary.replace(/\n/g, " ")}`);
});
fs.writeFileSync(__dirname + "/moodle-create-args.txt", lines.join("\n"));
console.log("wrote", lines.length / 4, "courses to moodle-create-args.txt");
