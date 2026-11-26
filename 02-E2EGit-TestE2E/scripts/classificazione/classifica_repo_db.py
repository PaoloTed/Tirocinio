#!/usr/bin/env python3
import csv
import os
import sqlite3

DB_PATH = "/home/paolo/Scrivania/Universita/Tirocinio/data/IST2025_Zenodo/E2EGit_e2e.db"
OUT_DIR = "/home/paolo/Scrivania/Universita/Tirocinio/02-E2EGit-TestE2E/results/classificazione_repo"
os.makedirs(OUT_DIR, exist_ok=True)

LANG_MAP = {"JavaScript": "nodejs", "TypeScript": "nodejs", "C++": "cpp", "C#": "csharp"}
FIELDS = [
    "repo", "gruppo_linguaggio", "linguaggio", "framework", "linguaggio_test",
    "stelle", "commits", "num_test", "num_file_test", "url",
]


def salva_csv(nome, righe):
    with open(f"{OUT_DIR}/{nome}.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(righe)


def chiave_ordine(r):
    return (r["gruppo_linguaggio"], r["framework"], -r["stelle"], -r["commits"], -r["num_test"])


# 1. Leggi le repository dal database
conn = sqlite3.connect(DB_PATH)
conn.row_factory = sqlite3.Row
rows = conn.execute("""
    SELECT r.name AS repo,
           r.main_language AS linguaggio,
           r.stargazers AS stelle,
           r.commits,
           g.number_of_tests AS num_test,
           g.number_of_files AS num_file_test,
           g.number_files_playwright_java + g.number_files_playwright_js + g.number_files_playwright_ts + g.number_files_playwright_py AS Playwright,
           g.number_files_cypress_js + g.number_files_cypress_ts AS Cypress,
           g.number_files_selenium_java + g.number_files_selenium_js + g.number_files_selenium_ts + g.number_files_selenium_py AS Selenium,
           g.number_files_puppeteer_js + g.number_files_puppeteer_ts + g.number_files_puppeteer_py AS Puppeteer,
           g.number_files_selenium_ts + g.number_files_playwright_ts + g.number_files_puppeteer_ts + g.number_files_cypress_ts AS TS,
           g.number_files_selenium_js + g.number_files_playwright_js + g.number_files_puppeteer_js + g.number_files_cypress_js AS JS,
           g.number_files_selenium_java + g.number_files_playwright_java AS Java,
           g.number_files_selenium_py + g.number_files_playwright_py + g.number_files_puppeteer_py AS Python
    FROM repository r
    JOIN gui_testing_repo_details g ON r.name = g.repository_name
""").fetchall()

# 2. Costruisci le righe del CSV
records = []
for r in rows:
    lang = r["linguaggio"] or "altro"
    gruppo = LANG_MAP.get(lang, lang.lower())

    frameworks = []
    for k in ("Playwright", "Cypress", "Selenium", "Puppeteer"):
        if r[k] > 0:
            frameworks.append(k)

    test_langs = []
    for k in ("TS", "JS", "Java", "Python"):
        if r[k] > 0:
            test_langs.append(k)

    records.append({
        "repo": r["repo"],
        "gruppo_linguaggio": gruppo,
        "linguaggio": lang,
        "framework": "+".join(frameworks),
        "linguaggio_test": "+".join(test_langs),
        "stelle": r["stelle"],
        "commits": r["commits"],
        "num_test": r["num_test"],
        "num_file_test": r["num_file_test"],
        "url": f"https://github.com/{r['repo']}",
    })

# 3. Ordina e salva il CSV generale
records.sort(key=chiave_ordine)
salva_csv("tutte_le_repo", records)

# 4. Raggruppa e salva un CSV per ogni linguaggio
per_linguaggio = {}
for r in records:
    g = r["gruppo_linguaggio"]
    if g not in per_linguaggio:
        per_linguaggio[g] = []
    per_linguaggio[g].append(r)

for gruppo in per_linguaggio:
    salva_csv(gruppo, per_linguaggio[gruppo])
