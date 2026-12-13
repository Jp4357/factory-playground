import { z } from "zod/v4";

// Findings the reviewer left for a person. Each is posted inline on its line
// and listed by title in the verdict.
export const findingsSchema = z
  .strictObject({
    findings: z
      .array(
        z.strictObject({
          section: z
            .enum(["standards", "spec"])
            .describe("Which verdict section it belongs under."),
          title: z.string().min(1).describe("A few plain words naming it."),
          path: z.string().min(1).describe("File path from the repo root."),
          line: z
            .number()
            .int()
            .positive()
            .describe(
              "A line number in the file's current version, on a line the PR changed or shows as context."
            ),
          body: z
            .string()
            .min(1)
            .describe(
              "Markdown: what is wrong, which rule or ticket line it breaks, and the decision a person has to make."
            ),
        })
      )
      .describe("Every finding you did not fix. May be empty."),
  })
  .describe("The review's open findings.");

export type Finding = z.infer<typeof findingsSchema>["findings"][number];

// For each file in a unified diff, the new-side line numbers GitHub accepts a
// review comment on: added lines and context lines inside a hunk.
export function commentableLines(diff: string): Map<string, Set<number>> {
  const result = new Map<string, Set<number>>();
  let current: Set<number> | null = null;
  let next = 0;
  let inHunk = false;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) {
      current = null;
      inHunk = false;
    } else if (!inHunk && line.startsWith("+++ ")) {
      current = line === "+++ /dev/null" ? null : new Set();
      if (current) result.set(line.replace(/^\+\+\+ b\//, ""), current);
    } else if (line.startsWith("@@")) {
      const m = /^@@ -\S+ \+(\d+)/.exec(line);
      next = m ? Number(m[1]) : 0;
      inHunk = true;
    } else if (inHunk && current) {
      if (line.startsWith("+") || line.startsWith(" ")) current.add(next++);
    }
  }
  return result;
}

// Adds a "Still open" list under each verdict section that has findings.
// Inline findings get one line (the comment holds the detail); findings that
// could not go inline get their full body, since the verdict is their only home.
export function appendOpenFindings(
  verdict: string,
  inline: Finding[],
  notInline: Finding[]
): string {
  const parts = verdict.split(/^(?=## )/m);
  for (const section of ["standards", "spec"] as const) {
    const mine = (f: Finding) => f.section === section;
    const lines = [
      ...inline.filter(mine).map((f) => `- **${f.title}** (\`${f.path}:${f.line}\`)`),
      ...notInline
        .filter(mine)
        .map((f) => `- **${f.title}** (\`${f.path}:${f.line}\`)\n\n${f.body.replace(/^/gm, "  ")}`),
    ];
    if (lines.length === 0) continue;
    const block = `**Still open**\n\n${lines.join("\n")}`;
    const heading = section === "standards" ? "## Standards" : "## Spec";
    const at = parts.findIndex((p) => p.startsWith(heading));
    if (at === -1) parts.push(`\n${heading}\n\n${block}\n`);
    else parts[at] = `${parts[at].trimEnd()}\n\n${block}\n\n`;
  }
  return `${parts.join("").trimEnd()}\n`;
}
