"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { createNote, deleteNote } from "@/lib/api";

export async function createNoteAction(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!title) {
    return;
  }
  await createNote({ title, body });
  refresh();
}

export async function deleteNoteAction(id: number) {
  await deleteNote(id);
  redirect("/");
}
