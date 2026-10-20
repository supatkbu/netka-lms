// Single way to turn a course into display text. The same course used to read
// "PMP101: Foundations of Project Management" on the catalog but
// "PMP101 — การจัดการโครงการ: พื้นฐาน (PMP101)" on certificates/reports
// (English vs Thai title, and the code printed twice). Thai title first (the UI
// is Thai), English as fallback, with a redundant leading/trailing code removed.

type NamedCourse = { code?: string; title?: string; titleTh?: string };

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function courseName(c: NamedCourse): string {
  let name = (c.titleTh || c.title || "").trim();
  if (c.code) {
    const code = escapeRegExp(c.code);
    name = name
      .replace(new RegExp(`\\s*[(\\[]${code}[)\\]]\\s*$`, "i"), "")
      .replace(new RegExp(`^${code}\\s*[:\\-—–]\\s*`, "i"), "")
      .trim();
  }
  return name || c.code || "";
}

// Long titles ("NET201 เครือข่ายบนเครื่อง Linux (นอก Docker): Interface, Netplan, ...") do not fit a
// card, a row or a table cell. Split at the first ": " into a short headline and the detail line, so
// each view can clamp the detail and still show the full name on hover (title attribute).
export function courseNameParts(c: NamedCourse): { main: string; sub?: string; full: string } {
  const full = courseName(c);
  const m = full.match(/^(.{3,}?):\s+(\S.*)$/);
  return m ? { main: m[1].trim(), sub: m[2].trim(), full } : { main: full, full };
}

export function courseLabel(c: NamedCourse): string {
  return c.code ? `${c.code} — ${courseName(c)}` : courseName(c);
}
