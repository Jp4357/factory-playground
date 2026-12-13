import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getNote } from "@/lib/api";
import { deleteNoteAction } from "../../actions";

async function NoteView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const noteId = Number(id);
  if (!Number.isInteger(noteId) || noteId < 1) {
    notFound();
  }
  const note = await getNote(noteId);
  if (!note) {
    notFound();
  }
  return (
    <article>
      <h1>{note.title}</h1>
      <p className="muted">Created {new Date(note.created_at).toLocaleString("en-GB")}</p>
      <p className="note-body">{note.body || <span className="muted">(no text)</span>}</p>
      <form action={deleteNoteAction.bind(null, note.id)}>
        <button type="submit" className="danger">
          Delete note
        </button>
      </form>
    </article>
  );
}

export default function NotePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <>
      <p>
        <Link href="/">← All notes</Link>
      </p>
      <Suspense fallback={<p className="muted">Loading note…</p>}>
        <NoteView params={params} />
      </Suspense>
    </>
  );
}
