import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteNoteAction } from "@/app/actions";
import { DeleteNoteButton } from "./delete-note-button";

vi.mock("@/app/actions", () => ({ deleteNoteAction: vi.fn() }));

beforeEach(() => {
  vi.mocked(deleteNoteAction).mockReset();
});

async function openDialog() {
  const user = userEvent.setup();
  render(<DeleteNoteButton noteId={3} title="Milk" />);
  await user.click(screen.getByRole("button", { name: "Delete note" }));
  return user;
}

describe("DeleteNoteButton", () => {
  it("asks for confirmation before deleting", async () => {
    await openDialog();
    const dialog = screen.getByRole("alertdialog", { name: "Delete this note?" });
    expect(dialog).toHaveTextContent("“Milk” will be deleted. This can’t be undone.");
    expect(deleteNoteAction).not.toHaveBeenCalled();
  });

  it("deletes the note when the user confirms", async () => {
    const user = await openDialog();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleteNoteAction).toHaveBeenCalledTimes(1);
    expect(deleteNoteAction).toHaveBeenCalledWith(3);
  });

  it("closes without deleting on Cancel", async () => {
    const user = await openDialog();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(deleteNoteAction).not.toHaveBeenCalled();
  });

  it("closes without deleting on Escape", async () => {
    const user = await openDialog();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(deleteNoteAction).not.toHaveBeenCalled();
  });
});
