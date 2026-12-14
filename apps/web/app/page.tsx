import Link from "next/link";
import { Suspense } from "react";
import { NoteCard } from "@/components/note-card";
import { NoteCount } from "@/components/note-count";
import { NoteListSkeleton } from "@/components/note-skeletons";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { listNotes } from "@/lib/api";
import { createNoteAction } from "./actions";

type SearchParams = Promise<{ q?: string | string[] }>;

// 44px tall on phones, the shadcn default from the sm breakpoint up.
const TAP_TARGET = "h-11 sm:h-9";

function readQuery(sp: { q?: string | string[] }): string {
  const q = Array.isArray(sp.q) ? sp.q[0] : sp.q;
  return (q ?? "").trim();
}

function NewNoteForm() {
  return (
    <Card className="mb-8 gap-4">
      <CardHeader>
        <CardTitle>
          <h2>New note</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form action={createNoteAction} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor="title" className="text-sm font-medium">
              Title
            </label>
            <Input id="title" name="title" required maxLength={200} className={TAP_TARGET} />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="body" className="text-sm font-medium">
              Note
            </label>
            <Textarea id="body" name="body" rows={4} className="min-h-24" />
          </div>
          <Button type="submit" className={`${TAP_TARGET} w-full sm:w-auto sm:justify-self-start`}>
            Add note
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function SearchFormFields({ q }: { q?: string }) {
  return (
    <form action="/" role="search" className="mb-4 flex flex-col gap-2 sm:flex-row">
      <label htmlFor="q" className="sr-only">
        Search notes
      </label>
      <Input
        id="q"
        name="q"
        type="search"
        defaultValue={q}
        placeholder="Search notes"
        className={TAP_TARGET}
      />
      <Button type="submit" variant="outline" className={TAP_TARGET}>
        Search
      </Button>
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
        <Card className="gap-4 border-dashed text-center">
          <CardHeader>
            <CardTitle className="leading-snug wrap-anywhere">
              <h2>No matching notes for “{q}”</h2>
            </CardTitle>
            <CardDescription>Try another word, or see all your notes.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" className={TAP_TARGET}>
              <Link href="/">Clear search</Link>
            </Button>
          </CardContent>
        </Card>
      );
    }
    return (
      <Card className="border-dashed text-center">
        <CardHeader>
          <CardTitle>
            <h2>No notes yet</h2>
          </CardTitle>
          <CardDescription>Write your first one above.</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  const now = new Date();
  return (
    <>
      <NoteCount count={notes.length} query={q} />
      <ul role="list" className="mt-3 grid gap-3">
        {notes.map((note) => (
          <li key={note.id}>
            <NoteCard note={note} now={now} />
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
      <NewNoteForm />
      <Suspense fallback={<SearchFormFields />}>
        <SearchForm searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<NoteListSkeleton />}>
        <NotesList searchParams={searchParams} />
      </Suspense>
    </>
  );
}
