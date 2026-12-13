function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export function NoteCount({ count, query }: { count: number; query?: string }) {
  return (
    <p className="text-sm text-muted-foreground">
      {query ? `${plural(count, "result")} for “${query}”` : plural(count, "note")}
    </p>
  );
}
