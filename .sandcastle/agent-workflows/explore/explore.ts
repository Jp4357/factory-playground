import * as path from "node:path";
import { Output } from "@ai-hero/sandcastle";
import { noSandbox } from "@ai-hero/sandcastle/sandboxes/no-sandbox";
import { claudeAgent, writeJson } from "../shared/common";
import { runThenAsk } from "../shared/structured";
import { planSchema } from "./plan-schema";

// Read-only. The plan is the only output; the workflow's apply job checks it,
// posts every comment and moves every label.
const result = await runThenAsk({
  name: "explore",
  agent: claudeAgent(),
  sandbox: noSandbox(),
  logging: { type: "stdout" },
  promptFile: path.join(import.meta.dirname, "prompt.md"),
  tag: "plan",
  schema: planSchema,
  output: Output.object({ tag: "plan", schema: planSchema }),
});

writeJson("plan.json", result.output);
