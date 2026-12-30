import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "vitest";
import { renderReport } from "./report";
import { runEvaluation } from "./run";

test("evaluate", async () => {
  const results = await runEvaluation((message) => console.log(message));
  const directory = process.env.EVALUATION_OUTPUT || "evaluation/reports";
  const name = results.meta.date.slice(0, 19).replaceAll(":", "-") + (results.meta.standIn ? "-stand-in" : "");
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, `${name}.md`), renderReport(results));
  writeFileSync(path.join(directory, `${name}.json`), JSON.stringify(results, null, 2) + "\n");
  console.log(`Report: ${path.join(directory, name)}.md`);
  if (results.failures.length > 0) throw new Error(`${results.failures.length} steps failed. They are listed at the end of the report.`);
});
