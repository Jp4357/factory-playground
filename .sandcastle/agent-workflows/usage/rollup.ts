// What has the factory spent? Downloads the usage.json every agent run keeps
// as a `factory-usage-*` artifact (GitHub keeps them 90 days) and totals them
// by stage and by issue.
//
//   npm run usage --prefix .sandcastle                  # this repo, every run
//   npm run usage --prefix .sandcastle -- --since 2026-12-01 --json
//
// Needs `gh`, signed in. Downloads are cached in .sandcastle/.usage-cache/.
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { rollup, rollupReport } from "./rollup-lib.js";
import type { RunUsage } from "./usage.js";

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const since = flag("--since");
const asJson = args.includes("--json");

const gh = (...a: string[]): string =>
  execFileSync("gh", a, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

const here = path.dirname(fileURLToPath(import.meta.url));
const cacheDir = path.resolve(here, "..", "..", ".usage-cache");
fs.mkdirSync(cacheDir, { recursive: true });

const listed = gh(
  "api",
  "--paginate",
  "repos/{owner}/{repo}/actions/artifacts?per_page=100",
  "--jq",
  '.artifacts[] | select(.name | startswith("factory-usage-")) | select(.expired | not) | [.id, .name, .workflow_run.id, .created_at] | @tsv'
)
  .split("\n")
  .filter(Boolean)
  .map((line) => {
    const [id, name, runId, createdAt] = line.split("\t");
    return { id, name, runId, createdAt };
  })
  .filter((a) => !since || a.createdAt >= since);

const runs: RunUsage[] = [];
for (const a of listed) {
  const cached = path.join(cacheDir, `${a.id}.json`);
  if (!fs.existsSync(cached)) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "factory-usage-"));
    try {
      gh("run", "download", a.runId, "--name", a.name, "--dir", tmp);
      fs.copyFileSync(path.join(tmp, "usage.json"), cached);
    } catch (err) {
      console.error(`Skipped ${a.name}: ${(err as Error).message.split("\n")[0]}`);
      continue;
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
  runs.push(JSON.parse(fs.readFileSync(cached, "utf8")));
}

const result = rollup(runs);
console.log(asJson ? JSON.stringify(result, null, 2) : rollupReport(result));
