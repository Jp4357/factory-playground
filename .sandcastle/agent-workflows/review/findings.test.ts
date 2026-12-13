import { describe, expect, it } from "vitest";
import { appendOpenFindings, commentableLines, type Finding } from "./findings";

const diff = [
  "diff --git a/apps/api/x.py b/apps/api/x.py",
  "index 1..2 100644",
  "--- a/apps/api/x.py",
  "+++ b/apps/api/x.py",
  "@@ -10,3 +10,4 @@ def f():",
  " keep",
  "-gone",
  "+new one",
  "+new two",
  " tail",
  "diff --git a/old.txt b/old.txt",
  "deleted file mode 100644",
  "--- a/old.txt",
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-bye",
  "diff --git a/b.ts b/b.ts",
  "new file mode 100644",
  "--- /dev/null",
  "+++ b/b.ts",
  "@@ -0,0 +1,2 @@",
  "+a",
  "+b",
].join("\n");

const f = (over: Partial<Finding>): Finding => ({
  section: "standards",
  title: "SQL built with an f-string",
  path: "apps/api/x.py",
  line: 11,
  body: "Use `?` parameters.\nSee AGENTS.md.",
  ...over,
});

describe("commentableLines", () => {
  it("maps added and context lines on the new side", () => {
    const lines = commentableLines(diff);
    expect([...(lines.get("apps/api/x.py") ?? [])]).toEqual([10, 11, 12, 13]);
    expect([...(lines.get("b.ts") ?? [])]).toEqual([1, 2]);
    expect(lines.has("old.txt")).toBe(false);
  });
});

describe("appendOpenFindings", () => {
  const verdict = "## Standards: CHANGES REQUESTED\nOne.\n\n## Spec: PASS\nMet.\n";

  it("lists an inline finding in one line under its section", () => {
    const out = appendOpenFindings(verdict, [f({})], []);
    expect(out).toContain("One.\n\n**Still open**\n\n- **SQL built with an f-string** (`apps/api/x.py:11`)\n\n## Spec");
    expect(out).not.toContain("Use `?` parameters");
  });

  it("gives a finding that could not go inline its full body", () => {
    const out = appendOpenFindings(verdict, [], [f({ section: "spec" })]);
    expect(out).toContain("Met.\n\n**Still open**");
    expect(out).toContain("  Use `?` parameters.\n  See AGENTS.md.");
  });

  it("adds a missing section rather than dropping a finding", () => {
    const out = appendOpenFindings("No verdict.\n", [f({ section: "spec" })], []);
    expect(out).toContain("## Spec\n\n**Still open**");
  });

  it("leaves a verdict with no findings unchanged", () => {
    expect(appendOpenFindings(verdict, [], [])).toBe(verdict);
  });
});
