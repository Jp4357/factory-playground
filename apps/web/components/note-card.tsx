import Link from "next/link";
import { Card } from "@/components/ui/card";
import type { Note } from "@/lib/api";
import { relativeDate } from "@/lib/relative-date";

// The title link stretches over the whole card, so the card is one tap target
// and the link's name stays the title.
export function NoteCard({ note, now }: { note: Note; now?: Date }) {
  return (
    <Card className="relative gap-1.5 p-4 transition-colors hover:bg-accent/50 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring">
      <h2 className="font-semibold leading-snug">
        <Link
          href={`/notes/${note.id}`}
          data-slot="note-card-link"
          className="text-card-foreground outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none"
        >
          {note.title}
        </Link>
      </h2>
      {note.body && (
        <p className="line-clamp-2 text-sm text-muted-foreground">{note.body}</p>
      )}
      <time dateTime={note.created_at} className="font-mono text-xs text-muted-foreground">
        {relativeDate(note.created_at, now)}
      </time>
    </Card>
  );
}
