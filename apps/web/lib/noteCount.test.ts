import { describe, expect, it } from "vitest";
import { noteCountLabel } from "./noteCount";

describe("noteCountLabel", () => {
  it("counts every note when there is no search", () => {
    expect(noteCountLabel(3, "")).toBe("3 notes");
    expect(noteCountLabel(1, "")).toBe("1 note");
  });

  it("counts the matches when a search is active", () => {
    expect(noteCountLabel(2, "milk")).toBe("2 notes match");
    expect(noteCountLabel(1, "milk")).toBe("1 note matches");
  });

  it("says nothing when there are no notes", () => {
    expect(noteCountLabel(0, "")).toBeNull();
    expect(noteCountLabel(0, "milk")).toBeNull();
  });
});
