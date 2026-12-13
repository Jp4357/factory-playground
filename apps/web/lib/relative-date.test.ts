import { describe, expect, it } from "vitest";
import { relativeDate } from "./relative-date";

const now = new Date("2026-12-13T12:00:00Z");

function ago(seconds: number): string {
  return new Date(now.getTime() - seconds * 1000).toISOString();
}

describe("relativeDate", () => {
  it("says seconds ago under a minute", () => {
    expect(relativeDate(ago(1), now)).toBe("1 second ago");
    expect(relativeDate(ago(42), now)).toBe("42 seconds ago");
  });

  it("says minutes ago under an hour", () => {
    expect(relativeDate(ago(60), now)).toBe("1 minute ago");
    expect(relativeDate(ago(59 * 60 + 59), now)).toBe("59 minutes ago");
  });

  it("says hours ago under a day", () => {
    expect(relativeDate(ago(60 * 60), now)).toBe("1 hour ago");
    expect(relativeDate(ago(23 * 3600 + 3599), now)).toBe("23 hours ago");
  });

  it("says days ago from a day on", () => {
    expect(relativeDate(ago(24 * 3600), now)).toBe("1 day ago");
    expect(relativeDate(ago(12 * 24 * 3600), now)).toBe("12 days ago");
  });

  it("says just now for this second, or a time slightly ahead of the clock", () => {
    expect(relativeDate(ago(0), now)).toBe("just now");
    expect(relativeDate(ago(-5), now)).toBe("just now");
  });
});
