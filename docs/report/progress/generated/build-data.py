"""Build the progress-report data from git history, the plan and gh (read-only dumps).

Usage, from the repository root:
  gh issue list --state all --limit 300 --json number,title,state,milestone,closedAt,createdAt,stateReason > DIR/gh-issues.json
  gh pr list --state all --limit 300 --json number,title,state,mergedAt,closedAt,headRefName,closingIssuesReferences > DIR/gh-prs.json
  python3 DIR/build-data.py . DIR DIR
Outputs LaTeX snippets into DIR and prints a summary.
"""
import json, re, subprocess, sys, datetime as dt
from collections import Counter, defaultdict

REPO = sys.argv[1]
OUT = sys.argv[2]
SCR = sys.argv[3]

plan = json.load(open(f"{REPO}/docs/plan/issues.json"))
issues = {x["number"]: x for x in json.load(open(f"{SCR}/gh-issues.json"))}
prs = {x["number"]: x for x in json.load(open(f"{SCR}/gh-prs.json"))}
plan_ms = {m["title"]: m for m in plan["milestones"]}
plan_issue_ms = {i["number"]: i["milestone"] for i in plan["issues"]}

log = subprocess.run(
    ["git", "-C", REPO, "log", "--first-parent", "origin/main", "--reverse",
     "--format=%h|%cd|%s", "--date=short"],
    capture_output=True, text=True, check=True).stdout.strip().splitlines()

# Issues closed by hand right after a PR merged (no closing keyword); see facts.md.
MANUAL = {72: [5], 78: [8], 79: [6]}

rows = []
for line in log:
    h, d, s = line.split("|", 2)
    m = re.search(r"\(#(\d+)\)$", s)
    n = int(m.group(1)) if m else None
    if n is None or n < 65:  # issue numbers end at 64; PR numbers start at 65
        continue
    closing = sorted(c["number"] for c in prs[n]["closingIssuesReferences"])
    manual = MANUAL.get(n, [])
    title = re.sub(r"\s*\(#\d+\)$", "", s)
    title = re.sub(r"\s*\(#\d+\)$", "", title)
    rows.append(dict(n=n, h=h, d=d, title=title, closes=closing, manual=manual))

print("merged PRs on main:", len(rows))

def tex(s):
    return (s.replace("\\", "\\textbackslash{}").replace("_", "\\_").replace("&", "\\&")
             .replace("#", "\\#").replace("%", "\\%").replace("'", "'"))

with open(f"{OUT}/pr-table.tex", "w") as f:
    for r in rows:
        cl = ", ".join(f"\\#{c}" for c in r["closes"])
        if r["manual"]:
            cl = ", ".join(f"(\\#{c})" for c in r["manual"])
        f.write(f"\\#{r['n']} & {r['d']} & {tex(r['title'])} & {cl or 'none'} \\\\\n")

# Merged PRs per ISO week (Monday start).
weeks = Counter()
for r in rows:
    d = dt.date.fromisoformat(r["d"])
    monday = d - dt.timedelta(days=d.weekday())
    weeks[monday] += 1
first = min(weeks); last = max(weeks)
w = first
coords = []
while w <= last:
    coords.append((w, weeks.get(w, 0)))
    w += dt.timedelta(days=7)
with open(f"{OUT}/prs-per-week.tex", "w") as f:
    f.write("% week (Monday), merged PRs\n")
    for i, (wk, c) in enumerate(coords):
        f.write(f"({wk.isoformat()},{c})\n")
print("weeks:", [(w.isoformat(), c) for w, c in coords])

# Milestone actual date: merge date of the last PR that closed one of its issues.
issue_pr = {}
for r in rows:
    for c in r["closes"] + r["manual"]:
        issue_pr.setdefault(c, []).append(r)
ms_actual = {}
ms_lastpr = {}
for num, ms in plan_issue_ms.items():
    for r in issue_pr.get(num, []):
        if ms not in ms_actual or r["d"] > ms_actual[ms] or (r["d"] == ms_actual[ms] and r["n"] > ms_lastpr[ms]):
            ms_actual[ms] = r["d"]; ms_lastpr[ms] = r["n"]
no_pr = sorted(n for n in plan_issue_ms if n not in issue_pr)
print("issues with no merged PR:", no_pr)
for t, m in plan_ms.items():
    cnt = sum(1 for v in plan_issue_ms.values() if v == t)
    print(t, m["due_on"][:10], ms_actual.get(t), "#%s" % ms_lastpr.get(t), cnt, m["description"])

json.dump(dict(ms_actual=ms_actual, ms_lastpr=ms_lastpr, no_pr=no_pr,
               weeks=[(w.isoformat(), c) for w, c in coords]),
          open(f"{OUT}/summary.json", "w"), indent=1)

# Issue status table.
with open(f"{OUT}/issue-table.tex", "w") as f:
    for n in sorted(issues):
        x = issues[n]
        state = "closed, not planned" if x["stateReason"] == "NOT_PLANNED" else "closed, completed"
        by = ", ".join(f"\\#{r['n']}" for r in issue_pr.get(n, [])) or "none"
        f.write(f"\\#{n} & {plan_issue_ms[n]} & {tex(x['title'])} & {state} & {by} \\\\\n")
print("issues:", Counter(x["stateReason"] for x in issues.values()))
