# The software factory

Issues go in, reviewed pull requests come out. The factory is four GitHub
Actions workflows, each started by one label. Each does one job, then adds the
label that starts the next. GitHub is the only state: the labels, comments
and pull requests tell you where everything is. The merge is always yours.

```
issue ──agent:explore──▶ explore ──easy-call──▶ agent:implement ──▶ implement ──▶ draft PR
                            │                                                        │
                            └─needs-a-human──▶ you decide, then add agent:implement   agent:review
                                                                                      ▼
                                                     you merge ◀── ready PR ◀── review (fixes + verdict)

spec issue ──agent:implement-spec──▶ decompose into tickets ──▶ each ready ticket gets agent:implement
                                       (a merge starts the tickets that were waiting on it)
```

| Label | On | Workflow | What happens |
|---|---|---|---|
| `agent:explore` | issues | `agent-explore.yml` | Every labelled issue, as one batch: duplicates closed, claims checked against the code, one findings comment each. Easy calls go on to `agent:implement`; the rest get `needs-a-human`. |
| `agent:implement` | an issue | `agent-implement.yml` | Builds the ticket on `agent/issue-<n>-<run>`, runs the checks, opens a draft PR with before/after screenshots, adds `agent:review`. |
| `agent:review` | a PR | `agent-review.yml` | A fresh agent reviews against the ticket and the standards, fixes what is not a decision, posts a verdict and inline comments for the rest, marks the PR ready. |
| `agent:implement-spec` | a spec issue | `agent-implement-spec.yml` | Cuts the spec into `spec:<n>` tickets with `Position:` and `Depends on:`, then hands every ticket whose dependencies are closed to the implementer. Each merge starts the next. |

Labels the factory sets: `agent:in-progress` (a run is on it), `agent:blocked`
(a run failed: its comment links the logs and says how to retry),
`agent:pr-open` (its PR is open), `needs-a-human` (you decide next).

**Retry** = add the label again. **Send a PR back** = comment what to change,
then add `agent:implement` to the issue for a fresh build, or `agent:review`
to the PR for another review pass with your comment in mind.

## Setup, once

1. `secrets.CLAUDE_CODE_OAUTH_TOKEN`: from `claude setup-token`.
2. `secrets.FACTORY_PAT`: a fine-grained personal access token on this
   repository only, with **Issues, Pull requests, Contents, Workflows and
   Actions** set to read and write. The chain needs it: a label added with the
   built-in `GITHUB_TOKEN` starts no workflow, and `GITHUB_TOKEN` cannot open
   a pull request by default.
3. Create the starting labels (the workflows create the rest):
   ```bash
   gh label create agent:explore --color 5319E7 --description "Ask the explorer to check this issue"
   gh label create agent:implement --color 5319E7 --description "Hand this issue to the implementer agent"
   gh label create agent:review --color 5319E7 --description "Ask the review workflow to read this pull request"
   gh label create agent:implement-spec --color 5319E7 --description "Work this spec through the implement-spec queue"
   ```

## Where things live

- `.github/workflows/agent-*.yml`: the four workflows. Every step that writes
  to GitHub is here, where you can read it.
- `.github/actions/agent-setup/`: installs the apps, Claude Code and the browser.
- `.sandcastle/agent-workflows/<step>/`: each agent, a small
  [Sandcastle](https://github.com/ai-hero-dev/sandcastle) script and its
  `prompt.md`. Change how an agent behaves by editing its prompt.
- `.githooks/pre-commit`: runs `factory/checks.sh` (no build) on every commit
  an agent makes. Use it yourself with `git config core.hooksPath .githooks`.
- `docs/agents/browser.md`: how an agent drives the app for screenshots.

## What it spends

Every agent job ends with `.github/actions/agent-usage`, which totals the
tokens the job spent from the Claude Code session files on the runner (work
run, follow-ups, retries and subagents, whether the job passed or not):

- a table on the run's summary page, per model;
- one line in the implementer's comment and the review verdict, e.g.
  `Tokens: 4.1M in (96% from cache), 38k out, 112 model calls, about $2.10 at API prices.`;
- a `factory-usage-<stage>-<run>` artifact with `usage.json`, kept 90 days.

To see the totals by stage and by issue, and what one built ticket costs on
average:

```bash
npm run usage --prefix .sandcastle                     # needs gh, signed in
npm run usage --prefix .sandcastle -- --since 2026-12-01 --json
```

The dollar figure is the API list price of those tokens
(`.sandcastle/agent-workflows/usage/usage.ts`). With `CLAUDE_CODE_OAUTH_TOKEN`
nothing is billed per token: the same tokens count against the subscription's
usage limits. Use the figure to compare runs, and to see what the factory would
cost on an API key.

## Safety

- The agent steps hold no GitHub token. The checkout keeps none, and the token
  appears only in the steps that push, comment and label.
- Only collaborators' comments reach an agent, and only a collaborator can add
  a label, so the label is the approval.
- A branch that touches `.github/`, `.sandcastle/`, `.githooks/` or `factory/`
  is refused before it is pushed.
- PRs from forks are never reviewed with secrets.

## Locally

The same pipeline runs on your machine without the labels: `/factory run` in
Claude Code (`.claude/skills/factory/`).

## Credit

The design (one label per step, a PAT so each step can start the next, the
agent holding no token, explore → implement → review) follows the factory
Matt Pocock builds in his "Software Factories for Real Engineers" course
(ai-hero-dev/cohort-005-project). The code here is written for this repo.
