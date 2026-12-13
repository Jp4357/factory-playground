---
name: llm-evals
description: Write, run and read LLM evals for prompts and AI features (OpenAI, Gemini). Use when adding or changing a prompt, model, tool schema, RAG retrieval or agent loop, when an AI feature's behaviour needs checking, when comparing models, or when the user mentions evals, golden sets, regressions in AI output, or "is the new prompt better".
---

# LLM evals

The harness is `factory/evals/`; its README has the full format. Read it
before writing a suite.

## When you change AI behaviour

1. Find the suites that cover it: `grep -l "<changed path fragment>" factory/evals/suites/*/suite.json`,
   or read each suite's `watch` globs.
2. Run them before and after your change:
   `python3 factory/evals/run.py --suite <name>`. Compare scores, and read the
   lowest cases, not only the total.
3. No suite covers the behaviour? Scaffold one:
   `python3 factory/evals/run.py --new <name>`, fill in
   `factory/evals/proposed/<name>/suite.json` and `cases.jsonl`, and run it
   with `--include-proposed --suite <name>`.
4. Say what you found in your report or build.md: suite, model, before and
   after scores, and any case that got worse.

## Writing a good suite

- **Target the real code** (`kind: callable`) once the feature exists, so
  prompt-building, parsing and settings are all tested. Use `kind: prompt` to
  iterate on a prompt or compare models before the code exists.
- **Cases:** 10 to 30. The common path; known edge cases; every bug that
  reached users; a few adversarial ones (prompt injection in the input,
  off-topic, empty or huge input, another language).
- **Scorers:** deterministic first (`contains`, `not_contains`, `json_keys`,
  `json_match`, `regex`, `max_chars`). Add `llm_judge` only for what a reader
  must judge, with a specific rubric and per-case `judge_notes`. A vague
  rubric ("is it good?") gives noisy scores.
- **Watch globs:** the prompt files, the LLM module, tool schemas, retrieval
  code. Too narrow and the gate misses changes; too broad and every branch
  pays for evals.
- **Threshold:** set it just under what the current version scores, so the
  suite catches regressions without failing on noise. Use `repeats: 3` for
  outputs that vary at temperature 0.

## Rules

- Live suites (`suites/`), golden cases, baselines and the harness are
  protected. Agents never edit them; propose changes in `proposed/` and say
  why. A failing case is a finding about the code, not about the case, unless
  a human agrees the expectation is wrong.
- Never weaken a scorer, lower a threshold or delete a case to make a suite pass.
- Unit tests never call real models. Evals do, and they're metered: keep
  suites small and let the cache work (temperature 0).
- Don't put real customer data or secrets in cases. Use realistic but made-up inputs.
