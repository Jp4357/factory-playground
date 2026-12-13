# Coding standards

Judgement calls that checks can't make. `/retro` adds to this list when the
same mistake shows up twice. The mechanical rules live in `AGENTS.md`.

- Small, boring code beats clever code. Name things for what they mean to a user of the notes app.
- One behaviour change, one test that would fail without it. Test through the
  public seam (the API route, the `lib/api.ts` function), not private helpers.
- Validate at the edge (Pydantic models, form handling); trust data inside.
- User-visible states are part of the feature: loading, empty, no results, error.
- No dead code, commented-out code or TODOs without an issue number.
- Keep PRs to what the issue asked for. Spotted something else? Say so in the PR, don't fix it there.
