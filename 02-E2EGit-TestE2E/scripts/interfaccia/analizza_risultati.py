#!/usr/bin/env python3
from collections import Counter
import json
from pathlib import Path
import sys


def analyze(path):
    data = json.loads(path.read_text())
    counts = Counter()
    failed = []

    def walk(suites, parents=()):
        for s in suites:
            titles = (*parents, s["title"])
            for spec in s.get("specs", []):
                name = " > ".join((*titles, spec["title"]))
                for t in spec["tests"]:
                    status = t["status"]
                    counts[status] += 1
                    if status == "unexpected":
                        failed.append(f"[{t['projectName']}] {name}")
            walk(s.get("suites", []), titles)

    walk(data["suites"])

    lines = [
        f"File: {path.name}",
        f"Totale: {sum(counts.values())} | OK: {counts['expected']} | Falliti: {counts['unexpected']} | Flaky: {counts['flaky']} | Skippati: {counts['skipped']}",
    ]
    if failed:
        lines.append("Test falliti:")
        lines.extend(f"  - {name}" for name in failed)

    out = path.with_suffix(".txt")
    out.write_text("\n".join(lines) + "\n")
    print(f"Creato: {out}")


target = Path(sys.argv[1])
files = sorted(target.glob("*.json")) if target.is_dir() else [target]
for p in files:
    analyze(p)

