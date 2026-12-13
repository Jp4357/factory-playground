# AGENTS.md

How to work in this repo, for every coding agent (Claude Code reads it through
CLAUDE.md).

## Stack

A small notes app: list notes, add a note, open a note, delete it.

- `apps/web`: Next.js 16 (App Router, `cacheComponents` on), React 19, TypeScript, Vitest.
  This Next.js is newer than most training data: read `apps/web/AGENTS.md` and
  `apps/web/node_modules/next/dist/docs/` before using an API you're unsure of.
  Pages that load data wrap the loading component in `<Suspense>`.
- `apps/api`: FastAPI, Python 3.11+, Pydantic v2, uv, ruff, mypy (strict), pytest.
- Database: SQLite through the standard `sqlite3` module (`apps/api/app/db.py`).
  The schema is created on connect (`CREATE TABLE IF NOT EXISTS`); there are no migrations yet.
- LLM providers: none yet. When the first AI feature arrives, OpenAI and Gemini
  are called only through `apps/api/app/llm/`.

Run it locally:

```bash
cd apps/api && uv run uvicorn app.main:app --reload --port 8000
cd apps/web && npm run dev            # http://localhost:3000, talks to API_URL (default http://localhost:8000)
```

## Checks

Run before you say a change is done. The factory's gate runs exactly this:

```bash
bash factory/checks.sh                           # everything: web, api, notebooks, data files, touched evals
CHECKS_SKIP=build,evals bash factory/checks.sh   # faster while iterating; run the full one last
```

## Workflow

- **Isolate.** Every editing task gets its own worktree and branch under
  `.claude/worktrees/` (`/new-feature`). Never commit to `main`.
- **Think before building.** For anything non-trivial: `/grill-with-docs`
  (or `/grilling`) -> `/to-spec` -> `/to-tickets`. Keep those in one context window.
- **Build test-first.** `/tdd`: agree the seams, one red-green slice at a time.
- **Prove it.** Run the checks. For changed runtime behaviour, capture evidence
  before and after (`/evidence-driven-testing`). For AI behaviour, run the evals (`/llm-evals`).
- **Review.** `/code-review` against the spec and CODING_STANDARDS.md.
- **Ship.** A PR with evidence; `/unslop` the title, body and commit messages.
- **Learn.** After a build that went sideways, `/retro`: turn mechanical
  mistakes into checks and judgement calls into coding standards.
- **Hand off.** Long session or switching context: `/handoff`.
- **The factory.** On GitHub, the `agent:explore`, `agent:implement`,
  `agent:review` and `agent:implement-spec` labels run the factory's workflows
  (`docs/factory.md`). Locally, `/factory run`. Bug files from the testing
  team come in with `/factory ingest <file>`.

## Conventions

### Next.js (`apps/web`)

- Server components by default; `"use client"` only for interactivity, and as
  low in the tree as possible.
- Secrets and server-only modules never reach a client component. Only
  `NEXT_PUBLIC_*` variables are visible in the browser, so nothing secret gets that prefix.
- The browser never calls FastAPI directly. Server components and server
  actions (`apps/web/app/actions.ts`) call it through the typed client in
  `apps/web/lib/api.ts`, at `API_URL`. Don't call model providers from the web app.
- Every data-loading UI has loading, empty and error states. Streamed LLM
  output can be cancelled and shows an error instead of hanging.

### FastAPI (`apps/api`)

- Routers per feature in `app/<feature>/router.py`; business logic in
  `service.py`; Pydantic request and response models in `schemas.py`.
- Auth and DB sessions come from dependencies, never from globals.
- `async def` routes never make blocking calls (use async clients, or
  `run_in_threadpool`).
- Settings come from one `pydantic-settings` class in `app/config.py`, not from
  `os.environ` scattered through the code.
- Errors raise `HTTPException` (or a project exception with a handler); don't
  return error dicts with status 200.

### LLM and AI code

- Every model call goes through `apps/api/app/llm/`. Feature code asks for a
  capability ("summarize", "classify"); the LLM module owns the provider, model
  id, timeouts, retries and logging. OpenAI and Gemini differences (system
  prompt placement, JSON mode, safety blocks, finish reasons) are handled there.
- Model ids come from settings (`LLM_MODEL_FAST`, `LLM_MODEL_SMART`...), never
  string literals in feature code.
- Prompts live in files (`apps/api/app/prompts/`), not inline f-strings, so
  evals can watch them.
- Every call sets a timeout, bounded retries with backoff, and an output token limit.
- Structured output is validated with a Pydantic model; validation failure
  has a defined path (re-ask once, then a clean error).
- Untrusted text (user input, documents, web pages, tool results) goes into
  prompts inside clear delimiters, and model output is never executed or used
  as a URL, path, query or command without validation.
- Don't send secrets, credentials or unnecessary PII to providers, and don't log them.
- Every prompt or AI behaviour that matters has an eval suite in
  `factory/evals/suites/`. Change the behaviour, run the suite.
- Unit tests never call a real model: fake the LLM module at its interface.

### ML and data

- Notebooks are for exploration; code that matters moves into modules with
  tests. Notebooks are committed without outputs (`nbstripout`).
- Datasets, model weights and checkpoints never go in git (object storage, DVC or LFS when needed).
- Experiments record their config, seed, data version and metrics.
- Keep train and eval data separate; no leakage through preprocessing fit on everything.

### Database

- Tables live in `SCHEMA` in `apps/api/app/db.py`. A new column on an existing
  table needs an `ALTER TABLE` path for databases that already exist, not just
  a changed `CREATE TABLE`; say in the PR how old databases are upgraded.
- SQL stays in `service.py` files, always with `?` parameters, never string formatting.

## Secrets

Never read `.env` files or print secret values (hooks block it). Key names are
in `.env.example`. To check whether a key is set: `scripts/env-check.sh KEY`.

## Protected files

The factory's graders: `factory/config.json`, `factory/checks.sh`,
`factory/bin/`, the eval harness, suites and baselines, `.claude/agents/`,
`.claude/hooks/`, `.claude/settings.json`, CI workflows (`.github/`), the
factory's agents (`.sandcastle/`) and the pre-commit hook (`.githooks/`). Agents don't edit
them. If one seems wrong, stop and say so.

## When something breaks

| Symptom | Cause |
|---|---|
| `next build` fails with a "blocking route" error | Uncached data or `params` read outside a `<Suspense>` boundary |
| mypy `DLL load failed ... filename is too long` (Windows) | The checkout path is too long; set `UV_PROJECT_ENVIRONMENT` to a short path |
