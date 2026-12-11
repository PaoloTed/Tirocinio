"use strict";
const fs = require("fs");

/**
 * Mini reporter Mocha per Cypress (compatibile con Cypress 10 / 12 / 13).
 * Scrive un JSON normalizzato nel file indicato da CYPRESS_JSON_OUTPUT_NAME,
 * evitando interferenze con i log/banner stampati su stdout da Cypress.
 */
class CypressJsonReporter {
  constructor(runner) {
    const tests = [];
    const startedAt = new WeakMap();

    const record = (test, status, err) => {
      const fullTitle = typeof test.fullTitle === "function" ? test.fullTitle() : (test.title || "");
      const msg = err && (err.message || String(err)) ? String(err.message || err).split("\n")[0].slice(0, 240) : "";
      tests.push({
        test_id: fullTitle,
        status,
        duration_ms: typeof test.duration === "number" ? test.duration : 0,
        start_time: startedAt.get(test) || new Date().toISOString(),
        error_summary: msg,
      });
    };

    runner.on("test", (test) => {
      startedAt.set(test, new Date().toISOString());
    });
    runner.on("pass", (test) => record(test, "passed", null));
    runner.on("fail", (test, err) => record(test, "failed", err));
    runner.on("pending", (test) => record(test, "skipped", null));

    runner.once("end", () => {
      const outPath = process.env.CYPRESS_JSON_OUTPUT_NAME;
      if (outPath) {
        fs.writeFileSync(outPath, JSON.stringify({ tests }, null, 2), "utf8");
      }
    });
  }
}

module.exports = CypressJsonReporter;
