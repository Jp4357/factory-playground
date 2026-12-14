import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Children, isValidElement, Suspense, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listNotes, type Note } from "@/lib/api";
import { createNoteAction } from "@/app/actions";
import { renderServer } from "@/test/render-server";
import Home from "./page";

vi.mock("@/lib/api", () => ({ listNotes: vi.fn() }));
vi.mock("@/app/actions", () => ({ createNoteAction: vi.fn() }));

const milk: Note = { id: 3, title: "Milk", body: "2 litres", created_at: "2026-12-01T09:00:00Z" };
const eggs: Note = { id: 7, title: "Eggs", body: "", created_at: "2026-12-02T09:00:00Z" };

function renderHome(q?: string) {
  return renderServer(Home({ searchParams: Promise.resolve(q === undefined ? {} : { q }) }));
}

// What each <Suspense> on the page shows while its data loads.
function loadingFallbacks(page: ReactElement<{ children: ReactNode }>): ReactNode[] {
  return Children.toArray(page.props.children)
    .filter((child) => isValidElement(child) && child.type === Suspense)
    .map((child) => (child as ReactElement<{ fallback: ReactNode }>).props.fallback);
}

beforeEach(() => {
  vi.mocked(listNotes).mockReset().mockResolvedValue([]);
  vi.mocked(createNoteAction).mockReset();
});

describe("home page", () => {
  it("has a new-note form with a required title of at most 200 characters", async () => {
    await renderHome();
    const title = screen.getByLabelText("Title");
    expect(title).toBeRequired();
    expect(title).toHaveAttribute("maxLength", "200");
    expect(screen.getByLabelText("Note").tagName).toBe("TEXTAREA");
    expect(screen.getByRole("button", { name: "Add note" })).toBeInTheDocument();
  });

  it("sends the new note to the create action", async () => {
    await renderHome();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Title"), "Milk");
    await user.type(screen.getByLabelText("Note"), "2 litres");
    await user.click(screen.getByRole("button", { name: "Add note" }));

    expect(createNoteAction).toHaveBeenCalledTimes(1);
    const formData = vi.mocked(createNoteAction).mock.calls[0][0];
    expect(formData.get("title")).toBe("Milk");
    expect(formData.get("body")).toBe("2 litres");
  });

  it("has a search form that keeps the query", async () => {
    await renderHome("milk");
    const search = screen.getByRole("search");
    expect(search).toHaveAttribute("action", "/");
    const query = screen.getByLabelText("Search notes");
    expect(query).toHaveAttribute("name", "q");
    expect(query).toHaveValue("milk");
    expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();
    expect(listNotes).toHaveBeenCalledWith("milk");
  });

  it("lists notes, each linking to its page", async () => {
    vi.mocked(listNotes).mockResolvedValue([eggs, milk]);
    await renderHome();
    const links = screen.getAllByRole("listitem").map((item) => item.querySelector("a"));
    expect(links.map((a) => a?.textContent)).toEqual(["Eggs", "Milk"]);
    expect(links.map((a) => a?.getAttribute("href"))).toEqual(["/notes/7", "/notes/3"]);
  });

  it("says how many notes there are", async () => {
    vi.mocked(listNotes).mockResolvedValue([eggs, milk]);
    await renderHome();
    expect(screen.getByText("2 notes")).toBeInTheDocument();
  });

  it("says how many notes match a search", async () => {
    vi.mocked(listNotes).mockResolvedValue([milk]);
    await renderHome("milk");
    expect(screen.getByText("1 result for “milk”")).toBeInTheDocument();
  });

  it("says there are no notes yet when the list is empty", async () => {
    await renderHome();
    expect(screen.getByText(/No notes yet/)).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("says nothing matched a search and offers to clear it", async () => {
    await renderHome("cheese");
    expect(screen.getByText(/No matching notes for “cheese”/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clear search" })).toHaveAttribute("href", "/");
    expect(screen.queryByText(/No notes yet/)).not.toBeInTheDocument();
  });

  it("shows skeleton cards while the notes load", () => {
    const page = Home({ searchParams: Promise.resolve({}) });
    const notesFallback = loadingFallbacks(page).at(-1);
    render(<>{notesFallback}</>);
    expect(screen.getByRole("status", { name: "Loading notes" })).toHaveTextContent(
      "Loading notes…",
    );
  });

  it("names the empty and no-results states with a heading", async () => {
    const { unmount } = await renderHome();
    expect(screen.getByRole("heading", { name: "No notes yet" })).toBeInTheDocument();
    unmount();
    await renderHome("cheese");
    expect(
      screen.getByRole("heading", { name: "No matching notes for “cheese”" }),
    ).toBeInTheDocument();
  });
});
