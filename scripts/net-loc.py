#!/usr/bin/env python3
"""Net LOC from git numstat. Token-free: git + stdlib only.

Usage: scripts/net-loc.py [base] [--check]
  base defaults to origin/main (or "base" in .netloc.json). Diff is base...HEAD.
  Prints production/tests/total net and raw added/deleted. When the repo has
  scripts/ or .github/, also prints a tooling line. Skips binaries.
  --check exits 1 when production net > 0, unless NETLOC_ALLOW=1 or label loc-ok
  (set via NETLOC_LABELS=comma,separated or GITHUB labels JSON).

Config .netloc.json at the repo root (optional). Keys replace defaults when present:
  base, exclude, tests, tooling   — path globs (** / * / ?).
  Paths matching exclude (lockfiles, generated) are omitted. Else tests globs
  count as tests; tooling globs (default scripts/** and .github/**) count as
  tooling; everything else is production. --check still uses production only.
"""
import json, os, re, subprocess, sys

DEFAULTS = {
    "base": "origin/main",
    "exclude": [
        "**/*.lock", "**/package-lock.json", "**/pnpm-lock.yaml", "**/yarn.lock",
        "**/npm-shrinkwrap.json", "**/Cargo.lock", "**/go.sum", "**/poetry.lock",
        "**/Pipfile.lock", "**/composer.lock", "**/Gemfile.lock",
        "**/dist/**", "**/build/**", "**/.next/**", "**/out/**", "**/coverage/**",
        "**/generated/**", "**/*.min.js", "**/*.min.css", "**/*.map",
        "**/gradle/wrapper/gradle-wrapper.jar",
    ],
    "tests": [
        "**/src/test/**", "**/src/androidTest/**", "**/test/**", "**/tests/**",
        "**/__tests__/**", "**/*Test.java", "**/*Tests.java", "**/*Test.kt",
        "**/*Tests.kt", "**/*.test.js", "**/*.test.ts", "**/*.test.tsx",
        "**/*.test.mjs", "**/*.spec.js", "**/*.spec.ts", "**/*.spec.tsx",
        "**/testdata/**", "**/fixtures/**",
    ],
    "tooling": ["scripts/**", ".github/**"],
}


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
        else:
            out.append(re.escape(pat[i])); i += 1
    return re.compile("^" + "".join(out) + "$")


def matches(path, pats):
    return any(p.match(path) for p in pats)


def numstat_path(raw):
    raw = raw.strip().strip('"')
    if " => " not in raw:
        return raw
    if "{" in raw:
        pre, rest = raw.split("{", 1)
        mid, post = rest.split("}", 1)
        return pre + mid.split(" => ", 1)[1] + post
    return raw.split(" => ", 1)[1]


def load_cfg(root):
    cfg = {k: (list(v) if isinstance(v, list) else v) for k, v in DEFAULTS.items()}
    path = os.path.join(root, ".netloc.json")
    if os.path.isfile(path):
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        for k in ("base", "exclude", "tests", "tooling"):
            if k in data:
                cfg[k] = data[k]
    return cfg


def labels():
    names = [x.strip() for x in os.environ.get("NETLOC_LABELS", "").split(",") if x.strip()]
    ev = os.environ.get("GITHUB_EVENT_PATH")
    if ev and os.path.isfile(ev):
        with open(ev, encoding="utf-8") as f:
            pr = json.load(f).get("pull_request") or {}
        names += [lb.get("name", "") for lb in pr.get("labels") or []]
    return names


def fmt(n):
    return f"{n:+d}"


def main():
    args = [a for a in sys.argv[1:] if a != "--check"]
    check = "--check" in sys.argv[1:]
    if any(a.startswith("-") for a in args) or len(args) > 1:
        sys.stderr.write(__doc__)
        return 2
    root = subprocess.check_output(["git", "rev-parse", "--show-toplevel"], text=True).strip()
    os.chdir(root)
    cfg = load_cfg(root)
    base = args[0] if args else cfg["base"]
    excl = [glob_re(p) for p in cfg["exclude"]]
    tests = [glob_re(p) for p in cfg["tests"]]
    tooling = [glob_re(p) for p in cfg["tooling"]]
    buckets = {"production": [0, 0], "tests": [0, 0], "tooling": [0, 0]}
    diff = subprocess.check_output(
        ["git", "diff", "--numstat", f"{base}...HEAD"], text=True, errors="replace"
    )
    for line in diff.splitlines():
        parts = line.split("\t")
        if len(parts) < 3 or parts[0] == "-":
            continue
        path = numstat_path(parts[2])
        if matches(path, excl):
            continue
        if matches(path, tests):
            kind = "tests"
        elif matches(path, tooling):
            kind = "tooling"
        else:
            kind = "production"
        buckets[kind][0] += int(parts[0])
        buckets[kind][1] += int(parts[1])
    pa, pd = buckets["production"]
    ta, td = buckets["tests"]
    ua, ud = buckets["tooling"]
    rows = [
        ("production", pa - pd, pa, pd),
        ("tests", ta - td, ta, td),
    ]
    if os.path.isdir("scripts") or os.path.isdir(".github"):
        rows.append(("tooling", ua - ud, ua, ud))
    rows.append(("total", (pa + ta + ua) - (pd + td + ud), pa + ta + ua, pd + td + ud))
    print(f"base {base}...HEAD")
    for name, net, add, delete in rows:
        print(f"{name:12} net {fmt(net):>6}  raw +{add}/-{delete}")
    prod_net = pa - pd
    if check and prod_net > 0:
        if os.environ.get("NETLOC_ALLOW") == "1" or "loc-ok" in labels():
            print("check: production net > 0 allowed by override")
            return 0
        print("check: production net > 0 (set NETLOC_ALLOW=1 or label loc-ok)", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
