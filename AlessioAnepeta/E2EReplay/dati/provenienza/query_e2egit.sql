-- Query 1: quanti repository con file Playwright ci sono in tutto nel database?
-- Se il totale e 186, il bacino Playwright del dataset e gia tutto nei candidati; se e di piu, la query iniziale aveva altri filtri.
SELECT COUNT(*) AS repo_con_playwright,
       SUM(IFNULL(number_files_playwright_js,0) + IFNULL(number_files_playwright_ts,0) > 0)  AS con_js_ts,
       SUM(IFNULL(number_files_playwright_java,0) > 0) AS con_java,
       SUM(IFNULL(number_files_playwright_py,0) > 0)   AS con_python
FROM gui_testing_repo_details
WHERE IFNULL(number_files_playwright_java,0) + IFNULL(number_files_playwright_js,0)
    + IFNULL(number_files_playwright_ts,0)   + IFNULL(number_files_playwright_py,0) > 0;

-- Query 2: un repository per riga (esportare il risultato in JSON o CSV e allegarlo).
-- Serve a incrociare le caratteristiche del dataset con gli esiti delle prove (chi ha dato una baseline valida, chi no).
SELECT g.repository_name AS name,
       r.main_language, r.commits, r.created_at, r.pushed_at, r.last_commit, r.last_commit_sha,
       r.stargazers, r.contributors, r.size, r.is_fork, r.is_archived,
       g.number_of_tests, g.number_of_files,
       IFNULL(g.number_files_playwright_js,0) + IFNULL(g.number_files_playwright_ts,0)   AS pw_file_js_ts,
       IFNULL(g.number_files_playwright_java,0) + IFNULL(g.number_files_playwright_py,0) AS pw_file_java_py,
       -- file Playwright JS/TS che usano anche jest, mocha o jasmine: probabilmente Playwright come libreria, non @playwright/test
       (SELECT COUNT(*) FROM gui_testing_test_details t
         WHERE t.repository_name = g.repository_name AND (t.is_playwright_js OR t.is_playwright_ts)
           AND (t.with_jest OR t.with_mocha OR t.with_jasmine)) AS pw_file_con_jest_mocha_jasmine,
       -- test contati solo nei file Playwright (number_of_tests del repository conta forse tutti i framework GUI)
       (SELECT IFNULL(SUM(t.number_of_tests),0) FROM gui_testing_test_details t
         WHERE t.repository_name = g.repository_name
           AND (t.is_playwright_js OR t.is_playwright_ts OR t.is_playwright_java OR t.is_playwright_py)) AS test_solo_playwright,
       IFNULL(g.number_files_selenium_java,0) + IFNULL(g.number_files_selenium_js,0) + IFNULL(g.number_files_selenium_ts,0) + IFNULL(g.number_files_selenium_py,0)
         + IFNULL(g.number_files_puppeteer_js,0) + IFNULL(g.number_files_puppeteer_ts,0) + IFNULL(g.number_files_puppeteer_py,0)
         + IFNULL(g.number_files_cypress_js,0) + IFNULL(g.number_files_cypress_ts,0) AS file_altri_framework_gui,
       n.web_dependencies
FROM gui_testing_repo_details g
JOIN repository r ON r.name = g.repository_name
JOIN non_trivial_repository n ON n.name = g.repository_name
WHERE IFNULL(g.number_files_playwright_java,0) + IFNULL(g.number_files_playwright_js,0)
    + IFNULL(g.number_files_playwright_ts,0)   + IFNULL(g.number_files_playwright_py,0) > 0
ORDER BY g.repository_name;
