import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createNote, deleteNote } from "@/lib/api";
import { createNoteAction, deleteNoteAction } from "./actions";

vi.mock("@/lib/api", () => ({ createNote: vi.fn(), deleteNote: vi.fn() }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));

const setCookie = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(cookies).mockResolvedValue({ set: setCookie } as never);
});

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe("createNoteAction", () => {
  it("creates the note and leaves a Note added toast for the next render", async () => {
    await createNoteAction(form({ title: " Milk ", body: "2 litres" }));
    expect(createNote).toHaveBeenCalledWith({ title: "Milk", body: "2 litres" });
    expect(setCookie).toHaveBeenCalledWith(
      "flash",
      expect.stringMatching(/^note-added:/),
      expect.objectContaining({ path: "/", maxAge: 10 }),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("gives each toast its own id, so two notes in a row both show one", async () => {
    await createNoteAction(form({ title: "Milk" }));
    await createNoteAction(form({ title: "Eggs" }));
    const [first, second] = setCookie.mock.calls.map((call) => call[1]);
    expect(first).not.toBe(second);
  });

  it("leaves no toast when the title is blank", async () => {
    await createNoteAction(form({ title: "  " }));
    expect(createNote).not.toHaveBeenCalled();
    expect(setCookie).not.toHaveBeenCalled();
  });
});

describe("deleteNoteAction", () => {
  it("deletes the note and leaves a Note deleted toast across the redirect", async () => {
    await deleteNoteAction(3);
    expect(deleteNote).toHaveBeenCalledWith(3);
    expect(setCookie).toHaveBeenCalledWith(
      "flash",
      expect.stringMatching(/^note-deleted:/),
      expect.objectContaining({ path: "/" }),
    );
    expect(redirect).toHaveBeenCalledWith("/");
  });

  it("leaves no toast when the delete fails", async () => {
    vi.mocked(deleteNote).mockRejectedValue(new Error("API down"));
    await expect(deleteNoteAction(3)).rejects.toThrow("API down");
    expect(setCookie).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
});
