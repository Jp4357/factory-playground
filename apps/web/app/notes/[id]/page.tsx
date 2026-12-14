import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeleteNoteButton } from "@/components/delete-note-button";
import { NoteSkeleton } from "@/components/note-skeletons";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { getNote } from "@/lib/api";
import { relativeDate } from "@/lib/relative-date";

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
    <Card>
      <CardHeader>
        <h1 className="mb-0 wrap-anywhere">{note.title}</h1>
        <time dateTime={note.created_at} className="font-mono text-xs text-muted-foreground">
          {relativeDate(note.created_at)}
        </time>
      </CardHeader>
      <CardContent>
        <p className="note-body break-words">
          {note.body || <span className="muted">(no text)</span>}
        </p>
      </CardContent>
      <CardFooter className="border-t pt-6">
        <DeleteNoteButton noteId={note.id} title={note.title} />
      </CardFooter>
    </Card>
  );
}

export default function NotePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <>
      <p className="mb-4">
        <Link href="/">← All notes</Link>
      </p>
      <Suspense fallback={<NoteSkeleton />}>
        <NoteView params={params} />
      </Suspense>
    </>
  );
}
