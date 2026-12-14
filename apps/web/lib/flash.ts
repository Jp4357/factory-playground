// A one-shot message carried in a cookie, so a toast survives a server action's
// redirect or refresh. The value is "<kind>:<unique id>"; the id lets the same
// message show twice in a row.
export const FLASH_COOKIE = "flash";

export const FLASH_MESSAGES = {
  "note-added": "Note added",
  "note-deleted": "Note deleted",
} as const;

export type FlashKind = keyof typeof FLASH_MESSAGES;

export function flashMessage(value: string | undefined): string | undefined {
  const kind = value?.split(":")[0];
  return kind && Object.hasOwn(FLASH_MESSAGES, kind)
    ? FLASH_MESSAGES[kind as FlashKind]
    : undefined;
}
