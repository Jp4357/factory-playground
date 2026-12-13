# LLM evals

Unit tests can't tell you whether a prompt change made answers worse. Evals
can: a fixed set of cases, scored the same way every time, compared to a
baseline. The factory's gate runs the suites a branch touches, so an agent
can't quietly degrade an AI feature while every unit test stays green.

```
factory/evals/
  run.py, providers.py, scorers.py   the harness (stdlib only; protected)
  suites/<name>/                     live suites: suite.json + cases.jsonl (protected)
  baselines/                         recorded scores per suite and model (protected)
  proposed/<name>/                   drafts from the builder or you; run, never block the gate
  examples/                          two worked suites to copy from
  selftest/                          offline suites that test the harness itself (mock provider)
  reports/                           JSON report of every run (gitignored)
```

## Commands

```bash
python3 factory/evals/run.py                         # every live suite
python3 factory/evals/run.py --suite support-reply   # one suite
python3 factory/evals/run.py --gate --base origin/main --include-proposed   # what checks.sh runs
python3 factory/evals/run.py --new chat-answer       # scaffold proposed/chat-answer/
python3 factory/evals/run.py --dir factory/evals/selftest                   # harness self-test, no keys needed
FACTORY_ALLOW_PROTECTED=1 python3 factory/evals/run.py --update-baseline    # record baselines (humans)
```

Keys come from `OPENAI_API_KEY` and `GEMINI_API_KEY` (or `GOOGLE_API_KEY`),
read from the environment, `.env`, or `apps/api/.env`. `OPENAI_BASE_URL` points
the OpenAI adapter at Azure or any OpenAI-compatible gateway.

## A suite

`suite.json`:

```json
{
  "name": "support-reply",
  "description": "What this protects, in one sentence.",
  "watch": ["apps/api/app/llm/**", "apps/api/app/prompts/support_reply*"],
  "target": { ... },
  "scorers": [ ... ],
  "threshold": 0.85,
  "max_regression": 0.05,
  "repeats": 1
}
```

`watch` decides when the gate runs the suite: any changed file matching a glob
(or anything inside the suite's own folder). Point it at the prompts, the LLM
module, tool schemas and retrieval code the behaviour depends on.

### Targets

**`prompt`**: the harness calls the model itself. Fast to set up, and the
best way to compare models: list several and each gets its own score and
baseline.

```json
"target": {
  "kind": "prompt",
  "models": ["openai/gpt-4.1-mini", "gemini/gemini-2.5-flash"],
  "system": "apps/api/app/prompts/support_reply.system.md",
  "user": "Customer message:\n<message>\n{message}\n</message>",
  "params": { "temperature": 0, "max_tokens": 400 },
  "json": false
}
```

`system` and `user` are file paths or literal text; `{field}` is filled from
each case's `input`. Results at temperature 0 are cached in `.factory-cache/`
so re-running an unchanged prompt costs nothing. For reasoning models that
reject `temperature`, set it to `null`.

**`callable`**: the harness imports and calls your app's own function, so the
real prompt-building, parsing and model settings are all under test. Prefer
this once the feature exists.

```json
"target": {
  "kind": "callable",
  "ref": "app.triage.service:classify_ticket",
  "path": "apps/api",
  "uses_models": ["openai/gpt-4.1-mini"]
}
```

The function gets the case's `input` as keyword arguments, may be `async`, and
may return a string, a dict, or a Pydantic model. `uses_models` only tells the
harness which keys to check for. Calls inside your code aren't metered by the
harness's cost cap.

### Cases

`cases.jsonl`, one per line:

```json
{"id": "refund-monthly", "input": {"message": "Refund my monthly plan"}, "expect": {"must_include": ["cancel"], "must_not_include": ["refund has been processed"], "judge_notes": "Monthly plans aren't refunded."}}
```

Start with 10 to 30 cases: the common path, the edge cases you know about,
every bug that reached users (add the case when you fix it), and a few
adversarial ones (prompt injection, off-topic, empty input).

### Scorers

| type | checks | from |
|---|---|---|
| `equals` | exact match | `expect.equals` |
| `contains` | fraction of phrases present | `expect.must_include` |
| `not_contains` | none of the phrases present | `expect.must_not_include` |
| `regex` | pattern matches | `expect.regex` |
| `json_valid` | output parses as JSON | |
| `json_keys` | required keys present | `expect.json_keys` or `"keys"` |
| `json_match` | key/value pairs match | `expect.json` |
| `max_chars` | length limit | `"value"` |
| `llm_judge` | a judge model grades 1 to 5 against `"rubric"` | `expect.judge_notes` |
| `python` | your own `fn(output, case) -> (score, note)` | `"ref": "file.py:fn"` |

Each scorer can take a `"weight"`. A case's score is the weighted mean of the
scorers that apply to it; the suite's score is the mean over cases. The suite
fails when it's below `threshold`, or more than `max_regression` below its
baseline.

Prefer deterministic scorers. Use `llm_judge` for what only a reader can
judge (tone, faithfulness, helpfulness), with a specific rubric, and set
`evals.default_judge` to a different provider than the one under test when you
can, so a model doesn't grade itself.

## Who can change what

Live suites, golden cases, baselines and the harness are protected: the
builder agent can't edit them, and the gate fails any branch that does. The
builder proposes new suites and cases in `proposed/`; those run in the gate
and show up in the report, but don't block. You promote a proposal by moving
it into `suites/` in your own commit and recording a baseline.

## Cost

`evals.max_cost_usd_per_run` caps one run's metered spend (harness-made calls
and judge calls), priced with `evals.prices_usd_per_mtok`. The prices in
config.json are examples: check your providers' current pricing. The gate runs
only touched suites, so most branches cost nothing.
