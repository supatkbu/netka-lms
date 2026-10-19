# Tone pass (run after theme-sweep.py): one neutral base, red only for actions,
# semantic colours (ok / warn / bad) only on small status pills and icons.
# Idempotent. Run from frontend/: python scripts/theme-tone.py
import re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
GLOBS = ("app/**/*.tsx", "components/**/*.tsx")
ICON = re.compile(r'(<[A-Z][A-Za-z0-9]+ [^>]*className="[^"]*)\btext-amber\b')
changed = 0
for p in [q for g in GLOBS for q in root.glob(g)]:
    if ".test." in p.name:
        continue
    s = p.read_text(encoding="utf-8"); o = s
    # 1. amber filled buttons -> primary action colour
    s = re.sub(r"\bbg-amber(\s+)text-white\b", r"bg-primary\1text-primary-fg", s)
    s = s.replace('? "bg-teal" : "bg-amber"', '? "bg-primary" : "bg-primary"')
    out = []
    for ln in s.split("\n"):
        # 2. progress fills (tailwind) and inline progress widths -> neutral ink
        if "h-full" in ln and re.search(r"\bbg-amber\b", ln):
            ln = re.sub(r"\bbg-amber\b", "bg-ink", ln)
        if "width:" in ln and "--c-amber" in ln:
            ln = ln.replace("--c-amber", "--c-ink")
        out.append(ln)
    s = "\n".join(out)
    # 3. decorative amber icons -> muted
    s = ICON.sub(r"\1text-muted", s)
    if s != o:
        p.write_text(s, encoding="utf-8", newline=""); changed += 1
print("files changed:", changed)
