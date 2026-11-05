// Ranking for the admin command palette (Ctrl/Cmd+K): menu pages, courses and people.
// Pure and synchronous so it can be tested; the component loads the data.

export type PaletteKind = "menu" | "course" | "user";

export interface PaletteItem {
  kind: PaletteKind;
  key: string;
  label: string;
  sub?: string;
  href: string;
}

export interface PaletteSources {
  menu: { label: string; href: string; group?: string }[];
  courses: { courseId: string; code: string; title: string }[];
  users: { userId: string; userDisplayName: string; roleTier?: string }[];
}

export const KIND_LABEL: Record<PaletteKind, string> = { menu: "เมนู", course: "รายวิชา", user: "ผู้ใช้" };
export const PER_KIND_LIMIT = 6;

const norm = (s: string) => s.normalize("NFC").toLowerCase().trim();

// -1 = exactly the query (a full course code), 0 = starts with it, 1 = a word inside starts with it,
// 2 = appears anywhere, null = no match
function score(haystack: string, q: string): number | null {
  const h = norm(haystack);
  if (h === q) return -1;
  if (h.startsWith(q)) return 0;
  const i = h.indexOf(q);
  if (i < 0) return null;
  return /[\s\-_/.(]/.test(h[i - 1] ?? "") ? 1 : 2;
}

function rank<T>(items: T[], q: string, text: (t: T) => string[]): T[] {
  return items
    .map((item, index) => {
      const scores = text(item).map((t) => score(t, q)).filter((s): s is number => s !== null);
      return { item, index, best: scores.length ? Math.min(...scores) : null };
    })
    .filter((x) => x.best !== null)
    .sort((a, b) => (a.best as number) - (b.best as number) || a.index - b.index)
    .map((x) => x.item);
}

export function searchPalette(query: string, src: PaletteSources): PaletteItem[] {
  const q = norm(query);
  if (!q) {
    // Nothing typed yet: show the menu so the palette doubles as a quick navigator.
    return src.menu.slice(0, PER_KIND_LIMIT * 2).map((m) => ({ kind: "menu", key: `m:${m.href}`, label: m.label, sub: m.group, href: m.href }));
  }
  const menu = rank(src.menu, q, (m) => [m.label, m.group ?? ""]).slice(0, PER_KIND_LIMIT).map((m): PaletteItem => ({ kind: "menu", key: `m:${m.href}`, label: m.label, sub: m.group, href: m.href }));
  const courses = rank(src.courses, q, (c) => [c.code, c.title]).slice(0, PER_KIND_LIMIT).map((c): PaletteItem => ({
    kind: "course", key: `c:${c.courseId}`, label: `${c.code} · ${c.title}`, href: `/admin/courses?q=${encodeURIComponent(c.code)}`,
  }));
  const users = rank(src.users, q, (u) => [u.userDisplayName]).slice(0, PER_KIND_LIMIT).map((u): PaletteItem => ({
    kind: "user", key: `u:${u.userId}`, label: u.userDisplayName, sub: u.roleTier, href: `/admin/users?q=${encodeURIComponent(u.userDisplayName)}`,
  }));
  return [...menu, ...courses, ...users];
}
