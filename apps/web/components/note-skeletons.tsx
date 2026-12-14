import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// Placeholders shaped like the cards they stand in for. Screen readers hear the
// status text; the grey bars are hidden from them.

export function NoteListSkeleton() {
  return (
    <div role="status" aria-label="Loading notes" className="mt-3 grid gap-3">
      <span className="sr-only">Loading notes…</span>
      {[0, 1, 2].map((i) => (
        <Card key={i} aria-hidden="true" className="gap-2 p-4">
          <Skeleton className="h-5 w-2/5" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-3 w-20" />
        </Card>
      ))}
    </div>
  );
}

export function NoteSkeleton() {
  return (
    <div role="status" aria-label="Loading note">
      <span className="sr-only">Loading note…</span>
      <Card aria-hidden="true">
        <CardHeader>
          <Skeleton className="h-8 w-3/5" />
          <Skeleton className="h-3 w-24" />
        </CardHeader>
        <CardContent className="grid gap-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-2/3" />
        </CardContent>
        <CardFooter className="border-t pt-6">
          <Skeleton className="h-11 w-28 sm:h-9" />
        </CardFooter>
      </Card>
    </div>
  );
}
