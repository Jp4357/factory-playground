import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { themeScript } from "@/lib/theme";
import { ThemeToggle } from "./theme-toggle";

const html = document.documentElement;
const originalMatchMedia = window.matchMedia;

afterEach(() => {
  localStorage.clear();
  html.removeAttribute("data-theme");
  window.matchMedia = originalMatchMedia;
});

describe("ThemeToggle", () => {
  it("offers dark mode while the page is light", () => {
    html.setAttribute("data-theme", "light");
    render(<ThemeToggle />);
    expect(screen.getByRole("button", { name: "Switch to dark mode" })).toBeInTheDocument();
  });

  it("switches to dark mode and remembers the choice", async () => {
    html.setAttribute("data-theme", "light");
    render(<ThemeToggle />);
    await userEvent.click(screen.getByRole("button", { name: "Switch to dark mode" }));
    expect(html).toHaveAttribute("data-theme", "dark");
    expect(localStorage.getItem("theme")).toBe("dark");
    expect(screen.getByRole("button", { name: "Switch to light mode" })).toBeInTheDocument();
  });

  it("switches back to light mode", async () => {
    html.setAttribute("data-theme", "dark");
    render(<ThemeToggle />);
    await userEvent.click(screen.getByRole("button", { name: "Switch to light mode" }));
    expect(html).toHaveAttribute("data-theme", "light");
    expect(localStorage.getItem("theme")).toBe("light");
  });

  it("puts a saved choice back on the page when it mounts", () => {
    localStorage.setItem("theme", "dark");
    render(<ThemeToggle />);
    expect(html).toHaveAttribute("data-theme", "dark");
    expect(screen.getByRole("button", { name: "Switch to light mode" })).toBeInTheDocument();
  });
});

describe("themeScript", () => {
  function runThemeScript() {
    new Function(themeScript)();
  }

  it("applies the saved theme before the page paints", () => {
    localStorage.setItem("theme", "dark");
    runThemeScript();
    expect(html).toHaveAttribute("data-theme", "dark");
  });

  it("falls back to the operating system when nothing is saved", () => {
    window.matchMedia = (query: string) =>
      ({ matches: query === "(prefers-color-scheme: dark)" }) as MediaQueryList;
    runThemeScript();
    expect(html).toHaveAttribute("data-theme", "dark");
  });

  it("ignores a saved value that isn't a theme", () => {
    localStorage.setItem("theme", "purple");
    window.matchMedia = () => ({ matches: false }) as MediaQueryList;
    runThemeScript();
    expect(html).toHaveAttribute("data-theme", "light");
  });
});
