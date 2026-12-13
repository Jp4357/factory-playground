import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Note } from "@/lib/api";
import { NoteCard } from "./note-card";

const now = new Date("2026-12-13T12:00:00Z");
const milk: Note = {
  id: 3,
  title: "Milk",
  body: "2 litres of semi-skimmed",
  created_at: "2026-12-13T09:00:00Z",
};

describe("NoteCard", () => {
  it("links the title to the note's page", () => {
    render(<NoteCard note={milk} now={now} />);
    expect(screen.getByRole("link", { name: "Milk" })).toHaveAttribute("href", "/notes/3");
  });

  it("shows a preview of the body", () => {
    render(<NoteCard note={milk} now={now} />);
    expect(screen.getByText("2 litres of semi-skimmed")).toBeInTheDocument();
  });

  it("shows when the note was written, relative to now", () => {
    render(<NoteCard note={milk} now={now} />);
    const time = screen.getByText("3 hours ago");
    expect(time.tagName).toBe("TIME");
    expect(time).toHaveAttribute("dateTime", "2026-12-13T09:00:00Z");
  });

  it("leaves the preview out when the note has no text", () => {
    const { container } = render(<NoteCard note={{ ...milk, body: "" }} now={now} />);
    expect(container.querySelectorAll("p")).toHaveLength(0);
  });
});
