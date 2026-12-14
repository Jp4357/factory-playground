"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { FLASH_COOKIE, flashMessage } from "@/lib/flash";

// Shows the toast a server action left in the flash cookie, then clears it.
export function FlashToast({ flash }: { flash?: string }) {
  useEffect(() => {
    const message = flashMessage(flash);
    if (!message) {
      return;
    }
    toast.success(message, { id: flash });
    document.cookie = `${FLASH_COOKIE}=; path=/; max-age=0`;
  }, [flash]);
  return null;
}
