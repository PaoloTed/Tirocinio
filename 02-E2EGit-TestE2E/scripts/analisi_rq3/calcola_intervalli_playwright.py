#!/usr/bin/env python3
"""Calcola gli intervalli disgiunti con almeno il 70% dei test Playwright non modificati."""

import csv
import math
import sqlite3
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).resolve().parents[3]
DB_PATH = BASE / "data/IST2025_Zenodo/E2EGit_e2e.db"
RQ3_DIR = BASE / "data/IST2025_Zenodo/RQ3/commit-analysis"
OUT_TXT = BASE / "02-E2EGit-TestE2E/repositories/nodejs/playwright/intervalli_playwright_70.txt"

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def col_idx(ref):
    n = 0
    for ch in ref:
        if ch.isalpha():
            n = n * 26 + ord(ch) - 64
    return n - 1


def read_only_gui(path):
    if path.suffix == ".csv":
        rows = list(csv.reader(path.open()))
        dates = {i: h.split("(")[1][:10] for i, h in enumerate(rows[0][1:], 1) if "(" in h}
        data = [(r[0], [(i, v) for i, v in enumerate(r[1:], 1) if v]) for r in rows[1:]]
        return dates, data

    with zipfile.ZipFile(path) as z:
        rows = ET.fromstring(z.read("xl/worksheets/sheet1.xml")).findall(f".//{NS}row")
    val = lambda c: "".join(c.itertext()).strip()
    dates = {col_idx(c.attrib["r"]): val(c).split("(")[1][:10] for c in rows[0].findall(f"{NS}c")[1:]}
    data = [
        (val(cells[0]), [(col_idx(c.attrib["r"]), val(c)) for c in cells[1:] if val(c)])
        for r in rows[1:]
        if (cells := r.findall(f"{NS}c"))
    ]
    return dates, data


def active_spans(events):
    spans, start = [], None
    for c, v in events:
        if v == "D":
            spans.append((start or 1, c))
            start = None
        elif start is None:
            start = c
    if start is not None:
        spans.append((start, None))
    return spans


def find_intervals(dates, tests):
    max_c = max(dates)
    spans = {p: active_spans(evs) for p, evs in tests.items()}
    ev_commits = {p: [c for c, _ in evs] for p, evs in tests.items()}
    starts = sorted({1, max_c, *(c for cs in ev_commits.values() for c in cs)})

    active_at = lambda c: [p for p, sp in spans.items() if any(s <= c and (e is None or c < e) for s, e in sp)]
    peak = max(len(active_at(c)) for c in starts)
    min_active = max(1, math.ceil(0.50 * peak))

    maximal = []
    for a in starts[:-1]:
        act = active_at(a)
        if len(act) < min_active:
            continue
        first_touches = sorted(t for p in act if (t := next((c for c in ev_commits[p] if c > a), None)))
        max_touched = len(act) * 3 // 10
        break_c = first_touches[max_touched] if len(first_touches) > max_touched else None
        b = break_c - 1 if break_c else max_c
        if b > a:
            touched = sum(t < break_c for t in first_touches) if break_c else len(first_touches)
            stabili = len(act) - touched
            days = (datetime.strptime(dates[b], "%Y-%m-%d") - datetime.strptime(dates[a], "%Y-%m-%d")).days
            motivo = f"rottura_soglia@C{break_c}" if break_c else "fine_storia_rq3"
            maximal.append((b - a, stabili / len(act) * 100, a, b, days, stabili, len(act), motivo))

    chosen = []
    for m in sorted(maximal, reverse=True):
        if any(not (m[3] < ch[2] or m[2] > ch[3]) for ch in chosen) or (chosen and m[0] < 15):
            continue
        chosen.append(m)
        if len(chosen) == 5:
            break
    return chosen, peak


conn = sqlite3.connect(DB_PATH)
repos = conn.execute("""
    SELECT r.name, r.stargazers
    FROM repository r
    JOIN gui_testing_test_details t ON lower(r.name) = lower(t.repository_name)
    WHERE r.main_language IN ('TypeScript', 'JavaScript')
      AND (t.is_playwright_js = 1 OR t.is_playwright_ts = 1)
    GROUP BY r.name ORDER BY r.stargazers DESC
""").fetchall()

lines = []
for i, (slug, stars) in enumerate(repos, 1):
    pw_db = {
        tp.lstrip("/").split("/", 1)[1]
        for (tp,) in conn.execute(
            "SELECT test_path FROM gui_testing_test_details WHERE lower(repository_name)=lower(?) AND (is_playwright_js=1 OR is_playwright_ts=1)",
            (slug,),
        )
    }
    file_path = next((RQ3_DIR / slug.replace("/", "_")).glob("*_only_gui.*"))
    dates, raw = read_only_gui(file_path)
    tests = {}
    for fp, evs in raw:
        if fp in pw_db and evs:
            tests.setdefault(fp, []).extend(evs)
    tests = {fp: sorted(evs) for fp, evs in tests.items()}
    if not tests:
        continue

    chosen, peak = find_intervals(dates, tests)
    lines.append(f"[Playwright #{i}] {slug} | Stelle: {stars} | Commit RQ3: {max(dates)} | File PW: {len(tests)} (DB: {len(pw_db)}, picco: {peak})")
    for rk, (dur, pct, a, b, days, stab, att, mot) in enumerate(chosen, 1):
        lines.append(f"  - Intervallo #{rk}: Commit {a} ({dates[a]}) -> Commit {b} ({dates[b]}) | durata: {dur} commit ({days} giorni) | stabili: {stab}/{att} ({pct:.1f}%) | fine: {mot}")
    lines.append("")

OUT_TXT.write_text("\n".join(lines) + "\n")
print(f"Salvato: {OUT_TXT}")
