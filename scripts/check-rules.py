#!/usr/bin/env python3
"""Repo rule checks from .rules.json. git + stdlib only.

Usage: scripts/check-rules.py [--base REF] [--report]
  --report always exits 0 (CI). Default exits 1 on any finding.
  Net LOC, when enabled, calls sibling net-loc.py (never hand-count).

.rules.json keys (all optional):
  netloc, netlocCheck, run, forbid, require, css
"""
import json, os, re, subprocess, sys

SKIP_DIR = {".git", "node_modules", "dist", "build", ".svelte-kit", "coverage", ".next"}
NONE = {"", "none", "0", "0px", "hidden", "transparent"}


def root_dir():
    return subprocess.check_output(["git", "rev-parse", "--show-toplevel"], text=True).strip()


def load_cfg(root):
    path = os.path.join(root, ".rules.json")
    if not os.path.isfile(path):
        return {}
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def glob_re(pat):
    i, out = 0, []
    if "/" not in pat:
        pat = "**/" + pat
    while i < len(pat):
        if pat.startswith("**/", i):
            out.append("(?:.*/)?"); i += 3
        elif pat.startswith("**", i):
            out.append(".*"); i += 2
        elif pat[i] == "*":
            out.append("[^/]*"); i += 1
        elif pat[i] == "?":
            out.append("[^/]"); i += 1
        elif pat[i] == "{":
            j = pat.find("}", i)
            alts = pat[i + 1:j].split(",")
            out.append("(?:" + "|".join(re.escape(a) for a in alts) + ")")
            i = j + 1
        else:
            out.append(re.escape(pat[i])); i += 1
    return re.compile("^" + "".join(out) + "$")


def iter_files(root, globs):
    pats = [glob_re(g) for g in globs]
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIR]
        for name in filenames:
            full = os.path.join(dirpath, name)
            rel = os.path.relpath(full, root).replace(os.sep, "/")
            if any(p.match(rel) for p in pats):
                yield rel, full


def css_chunks(path, text):
    if path.endswith(".svelte"):
        return re.findall(r"<style[^>]*>([\s\S]*?)</style>", text, re.I)
    if path.endswith((".scss", ".css", ".sass")):
        return [text]
    return []


def strip_comments(css):
    css = re.sub(r"/\*[\s\S]*?\*/", "", css)
    return re.sub(r"(?m)//.*?$", "", css)


def parse_decls(body):
    out = {}
    for part in body.split(";"):
        if ":" not in part:
            continue
        k, v = part.split(":", 1)
        out[k.strip().lower()] = v.strip().lower()
    return out


def css_rules(css):
    css = strip_comments(css)
    rules, i, n = [], 0, len(css)
    while True:
        j = css.find("{", i)
        if j < 0:
            break
        sel = " ".join(css[i:j].split())
        depth, k = 1, j + 1
        while k < n and depth:
            depth += css[k] == "{"
            depth -= css[k] == "}"
            k += 1
        body = css[j + 1:k - 1]
        if sel.startswith("@"):
            rules.extend(css_rules(body))
        elif sel:
            rules.append((sel, parse_decls(body)))
        i = k
    return rules


def subject(selector):
    return selector.split()[-1].split(":")[0]


def sel_hit(selector, wanted):
    subj = subject(selector)
    return any(subject(w) == subj or subj.endswith(subject(w)) for w in wanted)


def stroke_on(decls):
    hits = []
    for prop, val in decls.items():
        if prop in ("border", "outline", "box-shadow") or prop.startswith(("border-", "outline-")):
            if prop in ("border-radius", "border-collapse", "border-spacing"):
                continue
            if val not in NONE and not val.startswith("0 ") and val not in ("0 none", "none 0"):
                hits.append(f"{prop}: {val}")
    return hits


def blur_on(decls):
    hits = []
    for prop in ("backdrop-filter", "-webkit-backdrop-filter"):
        val = decls.get(prop)
        if val and val not in NONE:
            hits.append(f"{prop}: {val}")
    return hits


def alpha_of(val):
    if not val or val in ("transparent",):
        return 0.0
    if val.startswith("var(") or re.fullmatch(r"#[0-9a-f]{3,8}", val) or re.fullmatch(r"[a-z]+", val):
        if val.startswith("#") and len(val) in (5, 9):
            return None
        return 1.0
    m = re.search(r"/\s*([0-9.]+%?)\s*\)", val)
    if m:
        a = m.group(1)
        return float(a[:-1]) / 100 if a.endswith("%") else float(a)
    m = re.search(r"(?:rgba|hsla)\((.*)\)", val)
    if m:
        parts = [p.strip() for p in m.group(1).split(",")]
        if len(parts) == 4:
            a = parts[3]
            return float(a[:-1]) / 100 if a.endswith("%") else float(a)
        return 1.0
    return None


def opaque(val):
    a = alpha_of(val)
    return a is not None and a >= 0.99


def findings_css(root, cfg):
    css = cfg.get("css") or {}
    files = css.get("files") or ["src/**/*.svelte", "src/**/*.scss", "src/**/*.css"]
    glass = css.get("glassSelectors") or []
    opaque_sels = css.get("opaqueSelectors") or []
    z_above = css.get("zAbove") or []
    forbid_blur_all = css.get("forbidBackdropBlur", True)
    out, zmap = [], {}
    for rel, path in iter_files(root, files):
        text = open(path, encoding="utf-8", errors="replace").read()
        for chunk in css_chunks(rel, text):
            for sel, decls in css_rules(chunk):
                if "z-index" in decls:
                    try:
                        zmap[sel] = int(re.sub(r"[^\d-]", "", decls["z-index"]) or "0")
                    except ValueError:
                        pass
                if forbid_blur_all:
                    for hit in blur_on(decls):
                        out.append(f"{rel}: backdrop blur on `{sel}` ({hit})")
                if glass and sel_hit(sel, glass):
                    for hit in stroke_on(decls):
                        out.append(f"{rel}: glass stroke on `{sel}` ({hit})")
                    for hit in blur_on(decls):
                        out.append(f"{rel}: glass blur on `{sel}` ({hit})")
                if opaque_sels and sel_hit(sel, opaque_sels) and "::" not in sel.split()[-1]:
                    bg = decls.get("background-color") or decls.get("background")
                    if bg and not opaque(bg):
                        out.append(f"{rel}: `{sel}` background is not opaque ({bg})")
    for pair in z_above:
        above, below = pair.get("above"), pair.get("below")
        za = next((z for s, z in zmap.items() if above and above in s), None)
        zb = next((z for s, z in zmap.items() if below and below in s), None)
        if za is None or zb is None:
            out.append(f"z-index: missing `{above}` ({za}) or `{below}` ({zb})")
        elif za <= zb:
            out.append(f"z-index: `{above}` ({za}) must be above `{below}` ({zb})")
    return out


def findings_text(root, cfg):
    out = []
    for rule in cfg.get("forbid") or []:
        cre = re.compile(rule["re"])
        for rel, path in iter_files(root, rule.get("glob") or ["**/*"]):
            for i, line in enumerate(open(path, encoding="utf-8", errors="replace"), 1):
                if cre.search(line):
                    out.append(f"{rel}:{i}: forbidden /{rule['re']}/")
    for rule in cfg.get("require") or []:
        path = os.path.join(root, rule["file"])
        if not os.path.isfile(path):
            out.append(f"{rule['file']}: missing")
            continue
        text = open(path, encoding="utf-8", errors="replace").read()
        if rule["text"] not in text:
            out.append(f"{rule['file']}: required {rule['text']!r} missing")
    return out


def run_cmds(root, cmds):
    out = []
    for cmd in cmds:
        print(f"run: {cmd}")
        r = subprocess.run(cmd, shell=True, cwd=root)
        if r.returncode:
            out.append(f"command failed ({r.returncode}): {cmd}")
    return out


def run_netloc(root, base, check):
    script = os.path.join(root, "scripts", "net-loc.py")
    if not os.path.isfile(script):
        script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "net-loc.py")
    args = [sys.executable, script]
    if base:
        args.append(base)
    if check:
        args.append("--check")
    print("run:", " ".join(args))
    r = subprocess.run(args, cwd=root)
    return [] if r.returncode == 0 else [f"net-loc.py exited {r.returncode}"]


def main():
    args = sys.argv[1:]
    report = "--report" in args
    args = [a for a in args if a != "--report"]
    base = None
    if "--base" in args:
        i = args.index("--base")
        if i + 1 >= len(args):
            sys.stderr.write(__doc__)
            return 2
        base = args[i + 1]
        del args[i:i + 2]
    if args:
        sys.stderr.write(__doc__)
        return 2
    root = root_dir()
    os.chdir(root)
    cfg = load_cfg(root)
    found = []
    if cfg.get("netloc", True):
        found += run_netloc(root, base, cfg.get("netlocCheck", False))
    found += run_cmds(root, cfg.get("run") or [])
    found += findings_text(root, cfg)
    found += findings_css(root, cfg)
    if found:
        print("findings:")
        for f in found:
            print(" -", f)
    else:
        print("check-rules: ok")
    if report:
        return 0
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
