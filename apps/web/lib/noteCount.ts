/**
 * The line above the notes list: "3 notes", or "2 notes match" while searching.
 * Null at zero, because the empty and no-results messages already say so.
 */
export function noteCountLabel(count: number, q: string): string | null {
  if (count === 0) return null;
  const noun = count === 1 ? "note" : "notes";
  if (!q) return `${count} ${noun}`;
  return `${count} ${noun} ${count === 1 ? "matches" : "match"}`;
}
