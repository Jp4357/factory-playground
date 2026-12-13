import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiUrl, createNote, deleteNote, getNote, listNotes } from "./api";

function mockFetch(status: number, body?: unknown) {
  const fn = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("api client", () => {
  it("builds URLs from API_URL without double slashes", () => {
    vi.stubEnv("API_URL", "http://api:9000/");
    expect(apiUrl("/notes")).toBe("http://api:9000/notes");
  });

  it("lists notes", async () => {
    const notes = [{ id: 1, title: "a", body: "", created_at: "2026-01-01T00:00:00Z" }];
    const fetch = mockFetch(200, notes);
    await expect(listNotes()).resolves.toEqual(notes);
    expect(fetch.mock.calls[0][0]).toMatch(/\/notes$/);
  });

  it("returns null for a missing note", async () => {
    mockFetch(404);
    await expect(getNote(42)).resolves.toBeNull();
  });

  it("throws ApiError on server errors", async () => {
    mockFetch(500);
    await expect(getNote(1)).rejects.toBeInstanceOf(ApiError);
  });

  it("posts a new note as JSON", async () => {
    const fetch = mockFetch(201, { id: 2, title: "t", body: "b", created_at: "x" });
    await createNote({ title: "t", body: "b" });
    const init = fetch.mock.calls[0][1];
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ title: "t", body: "b" });
  });

  it("deletes a note", async () => {
    const fetch = mockFetch(204);
    await expect(deleteNote(3)).resolves.toBeUndefined();
    expect(fetch.mock.calls[0][1].method).toBe("DELETE");
  });
});
