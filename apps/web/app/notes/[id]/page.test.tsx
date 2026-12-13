import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { notFound } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
});

describe("note page", () => {
  it("shows the note's title, created date and body", async () => {
    await renderNotePage("3");
    expect(getNote).toHaveBeenCalledWith(3);
    expect(screen.getByRole("heading", { level: 1, name: "Milk" })).toBeInTheDocument();
    const created = new Date(milk.created_at).toLocaleString("en-GB");
    expect(screen.getByText(`Created ${created}`)).toBeInTheDocument();
    expect(screen.getByText("2 litres")).toBeInTheDocument();
    expect(screen.queryByText("(no text)")).not.toBeInTheDocument();
  });

  it("shows (no text) when the body is empty", async () => {
    vi.mocked(getNote).mockResolvedValue({ ...milk, body: "" });
    await renderNotePage("3");
    expect(screen.getByText("(no text)")).toBeInTheDocument();
  });

  it("deletes the note through the delete action", async () => {
    await renderNotePage("3");
    await userEvent.setup().click(screen.getByRole("button", { name: "Delete note" }));
    expect(deleteNoteAction).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deleteNoteAction).mock.calls[0][0]).toBe(3);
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
});
