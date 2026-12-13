import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "./button";

describe("Button", () => {
  it("renders a button marked as a ui component", () => {
    render(<Button>Add note</Button>);
    const button = screen.getByRole("button", { name: "Add note" });
    expect(button).toHaveAttribute("data-slot", "button");
    expect(button).toHaveClass("bg-primary");
  });

  it("uses the destructive colours for the destructive variant", () => {
    render(<Button variant="destructive">Delete note</Button>);
    expect(screen.getByRole("button", { name: "Delete note" })).toHaveClass("bg-destructive");
  });

  it("styles its child instead of a button when asChild is set", () => {
    render(
      <Button asChild>
        <a href="https://example.com">Example</a>
      </Button>,
    );
    expect(screen.getByRole("link", { name: "Example" })).toHaveClass("bg-primary");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
