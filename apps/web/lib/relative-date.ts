// "5 minutes ago", for showing when a note was written.

const format = new Intl.RelativeTimeFormat("en", { numeric: "always" });

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function relativeDate(date: string | Date, now: Date = new Date()): string {
  const seconds = Math.floor((now.getTime() - new Date(date).getTime()) / 1000);
  if (seconds < 1) {
    return "just now";
  }
  if (seconds < MINUTE) {
    return format.format(-seconds, "second");
  }
  if (seconds < HOUR) {
    return format.format(-Math.floor(seconds / MINUTE), "minute");
  }
  if (seconds < DAY) {
    return format.format(-Math.floor(seconds / HOUR), "hour");
  }
  return format.format(-Math.floor(seconds / DAY), "day");
}
