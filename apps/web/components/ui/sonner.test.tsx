import { act, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, describe, expect, it } from "vitest";
import { Toaster } from "./sonner";

const html = document.documentElement;

afterEach(() => {
  html.removeAttribute("data-theme");
});

describe("Toaster", () => {
  it("follows the page's theme when the toggle changes it", async () => {
    html.setAttribute("data-theme", "light");
    render(<Toaster />);
    act(() => {
      toast("Note added");
    });
    await screen.findByText("Note added");
    const toaster = () => document.querySelector("[data-sonner-toaster]");
    expect(toaster()).toHaveAttribute("data-sonner-theme", "light");

    await act(async () => {
      html.setAttribute("data-theme", "dark");
    });
    expect(toaster()).toHaveAttribute("data-sonner-theme", "dark");
  });
});
