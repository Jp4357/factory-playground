# factory-playground

A small notes app that the software factory builds and grows. It starts basic
on purpose: new features, bugs and fixes arrive as GitHub issues and the
factory turns them into pull requests.

- `apps/web`: Next.js notes UI (list, add, open, delete)
- `apps/api`: FastAPI + SQLite notes API
- `factory/`, `.claude/`: the software factory (see `AGENTS.md` for the rules agents follow)

## Run it

```bash
cd apps/api && uv run uvicorn app.main:app --reload --port 8000
cd apps/web && npm install && npm run dev      # http://localhost:3000
```

## Checks

```bash
bash factory/checks.sh
```

## Give the factory work

Open an issue, add the `factory` label. In cloud mode the `factory` workflow
picks it up on GitHub's servers; locally, run `/factory run` in Claude Code.
Comment `/factory <what to change>` on a PR it hands you to send it back.
