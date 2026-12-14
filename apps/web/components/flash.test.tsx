import { screen } from "@testing-library/react";
import { cookies } from "next/headers";
import { describe, expect, it, vi } from "vitest";
import { Toaster } from "@/components/ui/sonner";
import { renderServer } from "@/test/render-server";
import { Flash } from "./flash";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

function withCookies(jar: Record<string, string>) {
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) => (name in jar ? { name, value: jar[name] } : undefined),
  } as never);
}

describe("Flash", () => {
  it("turns the cookie a server action left into a toast on the next render", async () => {
    withCookies({ flash: "note-deleted:abc" });
    await renderServer(
      <>
        <Toaster />
        <Flash />
      </>,
    );
    expect(await screen.findByText("Note deleted")).toBeInTheDocument();
  });
});
