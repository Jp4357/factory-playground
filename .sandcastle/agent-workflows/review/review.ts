import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { Output } from "@ai-hero/sandcastle";
import { noSandbox } from "@ai-hero/sandcastle/sandboxes/no-sandbox";
import { claudeAgent, required, writeJson } from "../shared/common";
import { runThenAsk } from "../shared/structured";
import { appendOpenFindings, commentableLines, findingsSchema } from "./findings";

const BASE_REF = required("BASE_REF");
const VERDICT = "/tmp/review-verdict.md";

// The agent fixes and commits, writes the verdict, and returns the findings it
// left. This script sorts those into inline comments and verdict entries; the
// workflow pushes, posts and marks the PR ready.
const result = await runThenAsk({
  name: "review",
  agent: claudeAgent(),
  sandbox: noSandbox(),
  logging: { type: "stdout" },
  promptFile: path.join(import.meta.dirname, "prompt.md"),
  promptArgs: {
    PR_NUMBER: required("PR_NUMBER"),
    BRANCH: required("BRANCH"),
    BASE_REF,
  },
  tag: "findings",
  schema: findingsSchema,
  output: Output.object({ tag: "findings", schema: findingsSchema }),
});

const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

// GitHub rejects a whole review if one comment is off the diff, so only
// commentable lines go inline; the rest go into the verdict in full.
const lines = commentableLines(git("diff", `origin/${BASE_REF}...HEAD`));
const { findings } = result.output;
const onDiff = (p: string, l: number) => lines.get(p)?.has(l) ?? false;
const inline = findings.filter((f) => onDiff(f.path, f.line));
const notInline = findings.filter((f) => !onDiff(f.path, f.line));

const verdict = fs.existsSync(VERDICT)
  ? fs.readFileSync(VERDICT, "utf8")
  : "The review run wrote no verdict. See the logs, and re-add `agent:review` to retry.\n";
fs.writeFileSync(VERDICT, appendOpenFindings(verdict, inline, notInline));

// Body for POST /repos/{owner}/{repo}/pulls/{n}/reviews.
writeJson("review-comments.json", {
  commit_id: git("rev-parse", "HEAD").trim(),
  event: "COMMENT",
  body: "Findings the review left for a person, on their lines. The verdict is its own comment.",
  comments: inline.map((f) => ({ path: f.path, line: f.line, side: "RIGHT", body: f.body })),
});
