// Typed client for the FastAPI backend (apps/api). Server-side only: the
// browser never calls the API directly, pages and server actions do.

export type Note = {
  id: number;
  title: string;
  body: string;
  created_at: string;
};

export type NewNote = {
  title: string;
  body: string;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function apiUrl(path: string): string {
  const base = (process.env.API_URL ?? "http://localhost:8000").replace(/\/+$/, "");
  return `${base}${path}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new ApiError(res.status, `${init?.method ?? "GET"} ${path} failed with ${res.status}`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export function listNotes(q?: string): Promise<Note[]> {
  const term = q?.trim();
  return request<Note[]>(term ? `/notes?${new URLSearchParams({ q: term })}` : "/notes");
}

export async function getNote(id: number): Promise<Note | null> {
  try {
    return await request<Note>(`/notes/${id}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export function createNote(note: NewNote): Promise<Note> {
  return request<Note>("/notes", { method: "POST", body: JSON.stringify(note) });
}

export function deleteNote(id: number): Promise<void> {
  return request<void>(`/notes/${id}`, { method: "DELETE" });
}
