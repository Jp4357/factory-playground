#!/usr/bin/env bash
# factory/checks.sh: the repo's checks. Exit 0 only when the branch is fit to review.
#
# The gate runs this in a job's worktree. Keep it deterministic and
# non-interactive: no watch modes, no prompts, nothing that rewrites files.
# A known command is code, not an agent: everything here runs as a plain script.
#
# Layout comes from factory/config.json (layout.web_dir, layout.api_dir).
# A side that doesn't exist is skipped, so this works for web-only, api-only
# and monorepo projects. Steps a project hasn't set up yet (no "test" script,
# no mypy config) are skipped with a note, not failed. Tighten that once the
# project has them: delete the skip branches you no longer need.
#
# Env:
#   FACTORY_BASE   base ref for "what changed" (default origin/<base_branch>)
#   CHECKS_SKIP    comma list of steps to skip: web,api,build,evals
set -euo pipefail

ROOT="$(pwd -W 2>/dev/null || pwd)"   # pwd -W: a path Windows Python can open (Git Bash)
PY=python3; python3 -c '' >/dev/null 2>&1 || PY=python   # Windows often has only `python`
CONFIG="$ROOT/factory/config.json"
cfg() { $PY -c "import json,sys;d=json.load(open('$CONFIG'));
for k in '$1'.split('.'): d=d.get(k,{}) if isinstance(d,dict) else {}
print(d if isinstance(d,str) else '')"; }

WEB_DIR="$(cfg layout.web_dir)"; WEB_DIR="${WEB_DIR:-apps/web}"
API_DIR="$(cfg layout.api_dir)"; API_DIR="${API_DIR:-apps/api}"
BASE_BRANCH="$(cfg base_branch)"; BASE_BRANCH="${BASE_BRANCH:-main}"
REMOTE="$(cfg remote)"; REMOTE="${REMOTE:-origin}"
FACTORY_BASE="${FACTORY_BASE:-$REMOTE/$BASE_BRANCH}"
SKIP=",${CHECKS_SKIP:-},"

step() { printf '\n==> %s\n' "$*"; }
skip() { printf '    (skipped: %s)\n' "$*"; }
want() { [[ "$SKIP" != *",$1,"* ]]; }

# ---------------------------------------------------------------- web (Next.js)
if want web && [ -f "$WEB_DIR/package.json" ]; then
  cd "$ROOT/$WEB_DIR"
  if   [ -f pnpm-lock.yaml ] || [ -f "$ROOT/pnpm-lock.yaml" ]; then PM=pnpm; INSTALL="pnpm install --frozen-lockfile"
  elif [ -f yarn.lock ]      || [ -f "$ROOT/yarn.lock" ];      then PM=yarn; INSTALL="yarn install --frozen-lockfile"
  elif [ -f bun.lockb ] || [ -f bun.lock ];                     then PM=bun;  INSTALL="bun install --frozen-lockfile"
  else PM=npm; INSTALL="npm ci --prefer-offline --no-audit --no-fund"; fi
  has_script() { node -e "process.exit(require('./package.json').scripts?.['$1']?0:1)"; }

  step "web: install ($PM)";  [ -d node_modules ] || $INSTALL
  step "web: lint";           if has_script lint; then $PM run lint; else skip "no lint script"; fi
  step "web: typecheck";      if has_script typecheck; then $PM run typecheck; else npx --no-install tsc --noEmit; fi
  step "web: test";           if has_script test; then CI=1 $PM run test; else skip "no test script"; fi
  if want build; then
    step "web: build";        NEXT_TELEMETRY_DISABLED=1 $PM run build
  fi
  cd "$ROOT"
fi

# ---------------------------------------------------------------- api (FastAPI)
if want api && { [ -f "$API_DIR/pyproject.toml" ] || [ -f "$API_DIR/requirements.txt" ]; }; then
  cd "$ROOT/$API_DIR"
  if command -v uv >/dev/null 2>&1 && [ -f pyproject.toml ]; then
    step "api: sync (uv)"; uv sync --frozen 2>/dev/null || uv sync
    RUN="uv run"
  else
    step "api: venv (pip)"
    [ -d .venv ] || $PY -m venv .venv
    # shellcheck disable=SC1091
    if [ -f .venv/bin/activate ]; then . .venv/bin/activate; else . .venv/Scripts/activate; fi
    if [ -f requirements.txt ]; then pip install -q -r requirements.txt; else pip install -q -e ".[dev]" 2>/dev/null || pip install -q -e .; fi
    RUN=""
  fi
  step "api: ruff lint";      $RUN ruff check .
  step "api: ruff format";    $RUN ruff format --check .
  step "api: types"
  if grep -qs "\[tool.mypy\]" pyproject.toml || [ -f mypy.ini ]; then $RUN mypy .
  elif grep -qs "\[tool.pyright\]" pyproject.toml || [ -f pyrightconfig.json ]; then $RUN pyright
  else skip "no mypy or pyright config"; fi
  step "api: tests"
  # Unit tests must never call a real model: tests run with the keys unset.
  # LLM behaviour is checked by the eval step below, which is metered.
  if [ -d tests ] || grep -qs "\[tool.pytest" pyproject.toml; then
    env -u OPENAI_API_KEY -u GEMINI_API_KEY -u GOOGLE_API_KEY $RUN pytest -q
  else skip "no tests yet"; fi
  cd "$ROOT"
fi

# ---------------------------------------------------------------- notebooks
step "notebooks: no committed outputs"
nb_dirty=0
while IFS= read -r nb; do
  [ -n "$nb" ] || continue
  if $PY - "$nb" <<'PY'
import json, sys
nb = json.load(open(sys.argv[1]))
dirty = any(c.get("outputs") or c.get("execution_count") for c in nb.get("cells", []) if c.get("cell_type") == "code")
sys.exit(1 if dirty else 0)
PY
  then :; else echo "    $nb has outputs; run: nbstripout $nb"; nb_dirty=1; fi
done < <(git ls-files '*.ipynb')
[ "$nb_dirty" -eq 0 ] || exit 1

# ---------------------------------------------------------------- large / data files
step "repo: no data or model blobs"
big=$(git diff --name-only --diff-filter=AM "$FACTORY_BASE"...HEAD 2>/dev/null \
  | grep -Ei '\.(pt|pth|ckpt|safetensors|onnx|h5|pkl|joblib|parquet|feather|npy|npz)$' || true)
if [ -n "$big" ]; then echo "    model/data files added; keep them out of git (object storage, DVC, LFS):"; echo "$big" | sed 's/^/      /'; exit 1; fi

# ---------------------------------------------------------------- LLM evals
if want evals && [ -d factory/evals/suites ] && ls factory/evals/suites/*/suite.json >/dev/null 2>&1; then
  step "evals: suites touched by this branch"
  $PY factory/evals/run.py --gate --include-proposed --base "$FACTORY_BASE"
fi

printf '\nALL CHECKS PASSED\n'
