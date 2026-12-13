import { z } from "zod/v4";
import {
  run,
  type OutputObjectDefinition,
  type RunOptions,
  type RunResult,
} from "@ai-hero/sandcastle";

// The follow-up prompt that asks for the answer as JSON in a tag. The schema
// goes in as JSON Schema, so the zod schema is the only definition of it.
export const askForJson = (tag: string, schema: z.ZodType): string =>
  `Now give your answer as JSON inside a single <${tag}>...</${tag}> block, ` +
  `with no other text and no tool calls. It must validate against this JSON Schema:\n\n` +
  "```json\n" +
  JSON.stringify(z.toJSONSchema(schema), null, 2) +
  "\n```";

type Options<T> = Omit<RunOptions, "output"> & {
  readonly output: OutputObjectDefinition<T>;
  readonly tag: string;
  readonly schema: z.ZodType;
};

// Do the work with every tool, then resume the same session and ask only for
// the structured answer. Splitting the two keeps the work prompt free of JSON
// rules, and a malformed answer is retried without redoing the work.
export async function runThenAsk<T>(
  options: Options<T>
): Promise<RunResult & { output: T }> {
  const { output, tag, schema, ...work } = options;
  const worked = await run(work);
  const session = worked.iterations.at(-1)?.sessionId;
  if (!session) throw new Error("The work run returned no session to resume.");

  const { promptArgs: _unused, promptFile: _file, ...rest } = work;
  const asked = await run({
    ...rest,
    name: `${work.name ?? "agent"} (answer)`,
    prompt: askForJson(tag, schema),
    resumeSession: session,
    output: { ...output, maxRetries: 2 },
  });
  return { ...worked, output: asked.output };
}
