import Link from "next/link";
import { Suspense } from "react";
import { listNotes } from "@/lib/api";
import { createNoteAction } from "./actions";

async function NotesList() {
  const notes = await listNotes();
  if (notes.length === 0) {
    return <p className="muted">No notes yet. Write your first one above.</p>;
  }
  return (
    <ul className="notes">
      {notes.map((note) => (
        <li key={note.id}>
          <Link href={`/notes/${note.id}`}>{note.title}</Link>
        </li>
      ))}
    </ul>
  );
}

export default function Home() {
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
      <Suspense fallback={<p className="muted">Loading notes…</p>}>
        <NotesList />
      </Suspense>
    </>
  );
}
