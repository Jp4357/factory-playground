# factory-playground

A small notes app that the software factory builds and grows. It starts basic
on purpose: new features, bugs and fixes arrive as GitHub issues and the
factory turns them into reviewed pull requests.

- `apps/web`: Next.js 16 notes UI, styled with Tailwind v4 and shadcn/ui
  components.
- `apps/api`: FastAPI + SQLite notes API (`/notes`, `/health`).
- `.github/workflows/agent-*.yml`, `.sandcastle/`: the software factory. See
  [docs/factory.md](docs/factory.md).

## What the app does

- The home page has a form to add a note, a search box, the note count and
  the notes as cards (title, preview, relative date), newest first.
- Opening a note shows it in a card. Deleting it asks for confirmation first.
- Adding or deleting a note shows a toast.
- While notes load, placeholder cards show in their place. With no notes, or
  no notes matching the search, the list says so. If the API does not answer,
  an error page offers to try again.
- A toggle in the header switches between light and dark mode. The choice is
  saved in the browser; until you pick one, the OS setting is used.

## Run it

```bash
cd apps/api && uv run uvicorn app.main:app --reload --port 8000
cd apps/web && npm install && npm run dev      # http://localhost:3000
```

The web app calls the API at `API_URL` (default `http://localhost:8000`).
The API stores notes in the SQLite file at `DATABASE_PATH` (default
`notes.db`, in the directory you start it from).

## Checks

```bash
bash factory/checks.sh
git config core.hooksPath .githooks    # run them on every commit
```

## Give the factory work

Open an issue and add a label:

- `agent:explore` to have it checked first (bugs, vague requests). Easy ones
  go straight on to be built.
- `agent:implement` to have it built now.
- `agent:implement-spec` on a larger spec, to have it cut into tickets and
  built one PR at a time.

Every PR the factory opens is reviewed by a second agent (the `agent:review`
label) and waits for you to merge it. Add `agent:review` to a PR yourself for
another review pass.

Each agent run reports the tokens it spent. `npm run usage --prefix .sandcastle`
totals them by stage and by issue; see
[What it spends](docs/factory.md#what-it-spends).
