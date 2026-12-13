import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NoteCount } from "./note-count";

describe("NoteCount", () => {
  it("counts the notes", () => {
    render(<NoteCount count={3} />);
    expect(screen.getByText("3 notes")).toBeInTheDocument();
  });

  it("says note, not notes, for one", () => {
    render(<NoteCount count={1} />);
    expect(screen.getByText("1 note")).toBeInTheDocument();
  });

  it("counts the results of a search", () => {
    render(<NoteCount count={2} query="milk" />);
    expect(screen.getByText("2 results for “milk”")).toBeInTheDocument();
  });

  it("says result, not results, for one match", () => {
    render(<NoteCount count={1} query="milk" />);
    expect(screen.getByText("1 result for “milk”")).toBeInTheDocument();
  });
});
