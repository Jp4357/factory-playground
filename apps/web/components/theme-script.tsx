"use client";

import { themeScript } from "@/lib/theme";

// Runs during HTML parsing so the right theme paints first. On the client the type
// is text/plain, which keeps React from warning about rendering a <script>.
export function ThemeScript() {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: themeScript }}
    />
  );
}
