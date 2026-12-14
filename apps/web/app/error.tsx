"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <Card role="alert">
      <CardHeader>
        <h1 className="mb-0">Something went wrong</h1>
        <p className="text-sm text-muted-foreground">
          The notes service did not answer. Is the API running?
        </p>
      </CardHeader>
      <CardContent>
        <Button type="button" className="h-11 sm:h-9" onClick={() => reset()}>
          Try again
        </Button>
      </CardContent>
    </Card>
  );
}
