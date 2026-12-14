"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createNote, deleteNote } from "@/lib/api";
import { FLASH_COOKIE, type FlashKind } from "@/lib/flash";

async function flash(kind: FlashKind) {
  // Readable by the browser so FlashToast can clear it once shown; the short
  // max-age covers a page that never gets to run that script.
  (await cookies()).set(FLASH_COOKIE, `${kind}:${crypto.randomUUID()}`, {
    path: "/",
    maxAge: 10,
    sameSite: "lax",
  });
}

export async function createNoteAction(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!title) {
    return;
  }
  await createNote({ title, body });
  await flash("note-added");
  refresh();
}

export async function deleteNoteAction(id: number) {
  await deleteNote(id);
  await flash("note-deleted");
  redirect("/");
}
