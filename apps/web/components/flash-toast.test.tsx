import { render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "@/components/ui/sonner";
import { FlashToast } from "./flash-toast";

function renderFlash(flash?: string) {
  return render(
    <>
      <Toaster />
      <FlashToast flash={flash} />
    </>,
  );
}

afterEach(() => {
  document.cookie = "flash=; path=/; max-age=0";
});

describe("FlashToast", () => {
  it("says Note added after a note is created", async () => {
    renderFlash("note-added:1");
    expect(await screen.findByText("Note added")).toBeInTheDocument();
  });

  it("says Note deleted after a note is deleted", async () => {
    renderFlash("note-deleted:1");
    expect(await screen.findByText("Note deleted")).toBeInTheDocument();
  });

  it("clears the flash cookie once the toast is shown", async () => {
    document.cookie = "flash=note-added:1; path=/";
    renderFlash("note-added:1");
    await screen.findByText("Note added");
    expect(document.cookie).not.toContain("flash=");
  });

  it("shows nothing without a flash or for one it doesn't know", () => {
    const success = vi.spyOn(toast, "success");
    const { rerender } = render(<FlashToast />);
    rerender(<FlashToast flash="something-else:1" />);
    expect(success).not.toHaveBeenCalled();
    success.mockRestore();
  });
});
