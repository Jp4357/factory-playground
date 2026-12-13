import * as path from "node:path";
import { Output } from "@ai-hero/sandcastle";
import { noSandbox } from "@ai-hero/sandcastle/sandboxes/no-sandbox";
import { claudeAgent, writeJson } from "../shared/common";
import { runThenAsk } from "../shared/structured";
import { queueSchema } from "./queue-schema";

// Writes no code: the queue is the output, and the workflow files the issues.
const result = await runThenAsk({
  name: "decompose",
  agent: claudeAgent(),
  sandbox: noSandbox(),
  logging: { type: "stdout" },
  promptFile: path.join(import.meta.dirname, "decompose-prompt.md"),
  tag: "queue",
  schema: queueSchema,
  output: Output.object({ tag: "queue", schema: queueSchema }),
});

writeJson("queue.json", result.output);
