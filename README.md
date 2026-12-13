# factory-playground

A small notes app that the software factory builds and grows. It starts basic
on purpose: new features, bugs and fixes arrive as GitHub issues and the
factory turns them into reviewed pull requests.

- `apps/web`: Next.js notes UI (list, search, add, open, delete)
- `apps/api`: FastAPI + SQLite notes API
- `.github/workflows/agent-*.yml`, `.sandcastle/`: the software factory. See
  [docs/factory.md](docs/factory.md).

## Run it

```bash
cd apps/api && uv run uvicorn app.main:app --reload --port 8000
cd apps/web && npm install && npm run dev      # http://localhost:3000
```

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

Every PR the factory opens is reviewed by a second agent and waits for you to
merge it.
