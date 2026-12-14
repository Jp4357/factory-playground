import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { notFound } from "next/navigation";
import { Children, isValidElement, Suspense, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getNote, type Note } from "@/lib/api";
import { deleteNoteAction } from "@/app/actions";
import { renderServer } from "@/test/render-server";
import NotePage from "./page";

vi.mock("@/lib/api", () => ({ getNote: vi.fn() }));
vi.mock("@/app/actions", () => ({ deleteNoteAction: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
}));

const milk: Note = { id: 3, title: "Milk", body: "2 litres", created_at: "2026-12-01T09:30:00Z" };

function renderNotePage(id: string) {
  return renderServer(NotePage({ params: Promise.resolve({ id }) }));
}

beforeEach(() => {
  vi.mocked(getNote).mockReset().mockResolvedValue(milk);
  vi.mocked(deleteNoteAction).mockReset();
  vi.mocked(notFound).mockClear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T09:30:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("note page", () => {
  it("shows the note's title, when it was written and its body", async () => {
    await renderNotePage("3");
    expect(getNote).toHaveBeenCalledWith(3);
    expect(screen.getByRole("heading", { level: 1, name: "Milk" })).toBeInTheDocument();
    const created = screen.getByText("2 days ago");
    expect(created.tagName).toBe("TIME");
    expect(created).toHaveAttribute("dateTime", milk.created_at);
    expect(screen.getByText("2 litres")).toBeInTheDocument();
    expect(screen.queryByText("(no text)")).not.toBeInTheDocument();
  });

  it("shows (no text) when the body is empty", async () => {
    vi.mocked(getNote).mockResolvedValue({ ...milk, body: "" });
    await renderNotePage("3");
    expect(screen.getByText("(no text)")).toBeInTheDocument();
  });

  it("deletes the note through the delete action once confirmed", async () => {
    await renderNotePage("3");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Delete note" }));
    expect(deleteNoteAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleteNoteAction).toHaveBeenCalledTimes(1);
    expect(deleteNoteAction).toHaveBeenCalledWith(3);
  });

  it("links back to all notes", async () => {
    await renderNotePage("3");
    expect(screen.getByRole("link", { name: "← All notes" })).toHaveAttribute("href", "/");
  });

  it.each(["abc", "0", "-1", "1.5"])("is not found for the id %s", async (id) => {
    await expect(renderNotePage(id)).rejects.toThrow("NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
    expect(getNote).not.toHaveBeenCalled();
  });

  it("is not found when the note doesn't exist", async () => {
    vi.mocked(getNote).mockResolvedValue(null);
    await expect(renderNotePage("99")).rejects.toThrow("NOT_FOUND");
    expect(getNote).toHaveBeenCalledWith(99);
  });

  it("shows a skeleton card while the note loads", () => {
    const page = NotePage({ params: Promise.resolve({ id: "3" }) });
    const suspense = Children.toArray(page.props.children).find(
      (child) => isValidElement(child) && child.type === Suspense,
    ) as ReactElement<{ fallback: ReactNode }>;
    render(<>{suspense.props.fallback}</>);
    expect(screen.getByRole("status", { name: "Loading note" })).toHaveTextContent(
      "Loading note…",
    );
  });
});
