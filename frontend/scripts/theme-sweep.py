# Codemod: legacy hex colours / bg-ink -> Netka Work theme tokens. Idempotent.
# Run from frontend/: python scripts/theme-sweep.py
import re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
V = lambda t: f"rgb(var(--c-{t}))"

# hex -> token (inline style / SVG attr strings)
INLINE = {
 "0f766e":"ok","15803d":"ok","e6f4f2":"okbg","e7f5f3":"okbg","ccfbf1":"okbg","dcfce7":"okbg",
 "c88a00":"amber","b45309":"amber","7a4a12":"amberfg","fbf1dc":"amberbg","fff7ed":"amberbg","ffedd5":"amberbg",
 "b3261e":"red","b83b3b":"red","dc2626":"red","b91c1c":"red","7a1f1f":"red",
 "fdecea":"redbg","fbeae9":"redbg","fdecec":"redbg","fee2e2":"redbg","fff4f6":"redbg","fbd8d5":"redbg",
 "14213d":"ink","f5f6f8":"surface","f4f5f7":"surface","f0f0ec":"line","eef0f3":"line","e5e7eb":"line","e7e5dc":"line",
 "6b7280":"muted","4b5563":"muted","9ca3af":"gray-400","d1d5db":"gray-300",
 "2563eb":"accent","eff6ff":"blue-50","eef2ff":"blue-50","ee291e":"primary",
}
# arbitrary-value tailwind classes: prefix-[#hex] -> prefix-token
CLASS = {
 "14213d":{"bg":"bg-primary","text":"text-ink","border":"border-ink"},
 "f5f6f8":"surface","f4f5f7":"surface","f0f0ec":"line","eef0f3":"line","e5e7eb":"line",
 "4b5563":"muted","6b7280":"muted","7a4a12":"amberfg","7a1f1f":"red",
 "1c2d54":"primary-dark","1e2f57":"primary-dark",
}
PREFIXES = "bg|text|border|ring|from|to|via|fill|stroke|divide|outline|placeholder|border-t|border-b|border-l|border-r"
PILL = re.compile(r'([?:] [`"][^`"\n]*?)bg-primary text-primary-fg')
PROGRESS = re.compile(r"h-full|h-1\.5 rounded-full|h-0\.5|h-1 rounded-full")
GLOBS = ("app/**/*.tsx", "components/**/*.tsx", "components/**/*.ts", "lib/**/*.ts", "hooks/**/*.ts", "app/**/*.ts")

n_files = 0
for p in [q for g in GLOBS for q in root.glob(g)]:
    if ".test." in p.name or p.name.endswith((".orig", ".PRODCOPY")) or p.name == "manifest.ts":
        continue
    s = p.read_text(encoding="utf-8"); o = s
    def cls(m):
        pre, hx = m.group(1), m.group(2).lower()
        t = CLASS.get(hx)
        if t is None: return m.group(0)
        if isinstance(t, dict): return t.get(pre.split("-")[0], m.group(0))
        return f"{pre}-{t}"
    s = re.sub(rf"\b({PREFIXES})-\[#([0-9a-fA-F]{{6}})\]", cls, s)
    # Filled ink buttons -> primary. Plain bg-ink / border-ink stay (neutral, flips with theme).
    s = re.sub(r"\bbg-ink(\s+)text-white\b", r"bg-primary\1text-primary-fg", s)
    s = s.replace("hover:bg-[#1c2d54]", "hover:bg-primary-dark")
    def inl(m):
        t = INLINE.get(m.group(2).lower())
        return f"{m.group(1)}{V(t)}{m.group(1)}" if t else m.group(0)
    s = re.sub(r"([\"'])#([0-9a-fA-F]{6})\1", inl, s)
    # selected pills -> neutral ink; thin progress fills -> ink; online dot -> ok
    s = PILL.sub(r"\1bg-ink text-page", s)
    out = []
    for ln in s.split("\n"):
        if "bg-teal" in ln and PROGRESS.search(ln):
            ln = re.sub(r"\bbg-teal\b", "bg-ink", ln)
        if "w-2 h-2 rounded-full" in ln:
            ln = re.sub(r"\bbg-teal\b", "bg-ok", ln)
        out.append(ln)
    s = "\n".join(out)
    if s != o:
        p.write_text(s, encoding="utf-8", newline=""); n_files += 1
print("files changed:", n_files)
