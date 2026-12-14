// Counts the tokens an agent job spent. Each agent workflow runs this after
// its agent step, success or not. It writes:
//   $OUTPUT_DIR/usage.json     the run's usage, kept as an artifact for the rollup
//   $OUTPUT_DIR/usage-line.md  one line for the status comment
//   $GITHUB_STEP_SUMMARY       a table on the run's summary page
//
// Env: FACTORY_STAGE (explore, implement, review, decompose), FACTORY_ISSUES
// (comma-separated issue numbers), FACTORY_PR, GITHUB_RUN_ID, RUN_URL.
// CLAUDE_PROJECTS_DIR overrides where the session files are read from.
//
// It never fails the job: a missing count is not worth a red run.
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { collectCalls, summarize, usageLine, usageTable, type RunUsage } from "./usage.js";

const projectsDir = (): string =>
  process.env.CLAUDE_PROJECTS_DIR ??
  path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude"), "projects");

const sessionFiles = (dir: string): string[] => {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith(".jsonl"))
    .map((e) => path.join(e.parentPath, e.name));
};

const numbers = (s: string | undefined): number[] =>
  (s ?? "")
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map(Number);

try {
  const files = sessionFiles(projectsDir());
  const calls = new Map();
  for (const f of files) collectCalls(fs.readFileSync(f, "utf8"), calls);
  const { models, total } = summarize(calls);

  const usage: RunUsage = {
    stage: process.env.FACTORY_STAGE ?? "unknown",
    issues: numbers(process.env.FACTORY_ISSUES),
    pr: numbers(process.env.FACTORY_PR)[0] ?? null,
    runId: process.env.GITHUB_RUN_ID ?? "local",
    runUrl: process.env.RUN_URL ?? "",
    recordedAt: new Date().toISOString(),
    sessionFiles: files.length,
    models,
    total,
  };

  const out = process.env.OUTPUT_DIR ?? "/tmp";
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "usage.json"), JSON.stringify(usage, null, 2));
  fs.writeFileSync(path.join(out, "usage-line.md"), usageLine(usage));
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, usageTable(usage));
  }
  console.log(usageTable(usage));
} catch (err) {
  console.error("Could not count the tokens:", err);
}
