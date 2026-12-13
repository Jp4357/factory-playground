import Link from "next/link";
import { Suspense } from "react";
import { listNotes } from "@/lib/api";
import { noteCountLabel } from "@/lib/noteCount";
import { createNoteAction } from "./actions";

type SearchParams = Promise<{ q?: string | string[] }>;

function readQuery(sp: { q?: string | string[] }): string {
  const q = Array.isArray(sp.q) ? sp.q[0] : sp.q;
  return (q ?? "").trim();
}

function SearchFormFields({ q }: { q?: string }) {
  return (
    <form action="/" role="search" className="search">
      <label htmlFor="q">Search notes</label>
      <input id="q" name="q" type="search" defaultValue={q} />
      <button type="submit">Search</button>
    </form>
  );
}

async function SearchForm({ searchParams }: { searchParams: SearchParams }) {
  const q = readQuery(await searchParams);
  return <SearchFormFields q={q} />;
}

async function NotesList({ searchParams }: { searchParams: SearchParams }) {
  const q = readQuery(await searchParams);
  const notes = await listNotes(q);
  if (notes.length === 0) {
    if (q) {
      return (
        <p className="muted">
          No matching notes for “{q}”. <Link href="/">Clear search</Link>
        </p>
      );
    }
    return <p className="muted">No notes yet. Write your first one above.</p>;
  }
  return (
    <>
      <p className="muted">{noteCountLabel(notes.length, q)}</p>
      <ul className="notes">
        {notes.map((note) => (
          <li key={note.id}>
            <Link href={`/notes/${note.id}`}>{note.title}</Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function Home({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <h1>Notes</h1>
      <form action={createNoteAction} className="new-note">
        <label htmlFor="title">Title</label>
        <input id="title" name="title" required maxLength={200} />
        <label htmlFor="body">Note</label>
        <textarea id="body" name="body" rows={4} />
        <button type="submit">Add note</button>
      </form>
      <Suspense fallback={<SearchFormFields />}>
        <SearchForm searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="muted">Loading notes…</p>}>
        <NotesList searchParams={searchParams} />
      </Suspense>
    </>
  );
}
