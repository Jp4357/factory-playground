"use client";

import { useState, useTransition } from "react";
import { deleteNoteAction } from "@/app/actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";

// 44px tall on phones, the shadcn default from the sm breakpoint up.
const TAP_TARGET = "h-11 sm:h-9";

export function DeleteNoteButton({ noteId, title }: { noteId: number; title: string }) {
  const [open, setOpen] = useState(false);
  const [deleting, startDelete] = useTransition();

  function confirmDelete(event: React.MouseEvent) {
    // Keep the dialog open, showing "Deleting…", until the action redirects.
    event.preventDefault();
    startDelete(async () => {
      await deleteNoteAction(noteId);
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !deleting && setOpen(next)}>
      <AlertDialogTrigger
        className={buttonVariants({ variant: "destructive", className: TAP_TARGET })}
      >
        Delete note
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this note?</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">
            “{title}” will be deleted. This can’t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className={TAP_TARGET} disabled={deleting}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: "destructive", className: TAP_TARGET })}
            disabled={deleting}
            onClick={confirmDelete}
          >
            {deleting ? "Deleting…" : "Delete"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
