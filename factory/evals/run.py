#!/usr/bin/env python3
"""LLM eval runner: the factory's check for prompts, model choices and AI behaviour.

Unit tests can't tell you whether a prompt change made answers worse. Evals can:
a fixed set of cases, scored the same way every time, compared to a baseline.

  run.py                         run every suite
  run.py --suite NAME [...]      run named suites
  run.py --gate --base REF       run only suites whose `watch` globs match files changed since REF
                                 (this is what factory/checks.sh calls)
  run.py --include-proposed      also run suites in factory/evals/proposed/ (builder drafts)
  run.py --update-baseline       record the current scores as the baseline (humans only)
  run.py --new NAME              scaffold a suite in factory/evals/proposed/NAME/

A suite is a folder with suite.json and cases.jsonl. See factory/evals/README.md.
Python 3.9+, stdlib only. Loads .env and <api_dir>/.env without printing them.
"""
import argparse
import asyncio
import datetime
import fnmatch
import hashlib
import importlib
import inspect
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from providers import MissingKey, ProviderError, complete, has_key, required_key  # noqa: E402
from scorers import SCORERS  # noqa: E402


# Text files are UTF-8 everywhere (Windows would otherwise use its legacy code page and
# crash on the emoji in checks.md), and so is our output.
import builtins as _builtins

def open(file, mode="r", *args, **kwargs):  # noqa: A001
    if "b" not in mode and not args and "encoding" not in kwargs:
        kwargs["encoding"] = "utf-8"
    return _builtins.open(file, mode, *args, **kwargs)

for _s in (sys.stdout, sys.stderr):
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass


ROOT = os.path.dirname(os.path.dirname(HERE))
CONFIG = json.load(open(os.path.join(ROOT, "factory", "config.json")))
ECFG = CONFIG.get("evals", {})
SUITES = os.path.join(HERE, "suites")
PROPOSED = os.path.join(HERE, "proposed")
BASELINES = os.path.join(HERE, "baselines")
CACHE = os.path.join(ROOT, ".factory-cache", "evals")
REPORTS = os.path.join(HERE, "reports")


class BudgetExceeded(Exception):
    pass


def load_dotenv(path):
    try:
        for line in open(path):
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.replace("export ", "").strip()
            v = v.strip().strip('"').strip("'")
            os.environ.setdefault(k, v)
    except OSError:
        pass


class Meter:
    def __init__(self, cap):
        self.cap, self.usd, self.calls = cap, 0.0, 0
        self.prices = ECFG.get("prices_usd_per_mtok", {})

    def charge(self, model, usage):
        p = self.prices.get(model, {})
        self.usd += usage.get("input", 0) / 1e6 * p.get("input", 0) + usage.get("output", 0) / 1e6 * p.get("output", 0)
        self.calls += 1
        if self.cap and self.usd > self.cap:
            raise BudgetExceeded(f"eval spend ${self.usd:.2f} passed the cap of ${self.cap:.2f} "
                                 "(evals.max_cost_usd_per_run in factory/config.json)")


# ------------------------------------------------------------------ suites

def find_suites(include_proposed=False, extra_dir=None):
    out = []
    bases = [extra_dir] if extra_dir else [SUITES] + ([PROPOSED] if include_proposed else [])
    for base in bases:
        if os.path.isdir(base):
            for name in sorted(os.listdir(base)):
                if os.path.isfile(os.path.join(base, name, "suite.json")):
                    out.append(os.path.join(base, name))
    return out


def load_suite(d):
    s = json.load(open(os.path.join(d, "suite.json")))
    s.setdefault("name", os.path.basename(d))
    s["dir"] = d
    s["proposed"] = d.startswith(PROPOSED)
    cases = []
    with open(os.path.join(d, s.get("dataset", "cases.jsonl"))) as f:
        for n, line in enumerate(f, 1):
            if line.strip():
                c = json.loads(line)
                c.setdefault("id", f"case-{n}")
                cases.append(c)
    s["cases"] = cases
    return s


def changed_files(base):
    files = set()
    for args in (["git", "diff", "--name-only", f"{base}...HEAD"], ["git", "diff", "--name-only", "HEAD"],
                 ["git", "ls-files", "--others", "--exclude-standard"]):
        r = subprocess.run(args, cwd=ROOT, text=True, capture_output=True)
        files.update(l for l in r.stdout.splitlines() if l)
    return files


def touched(suite, files):
    rel_dir = os.path.relpath(suite["dir"], ROOT).replace(os.sep, "/") + "/"
    globs = suite.get("watch", [])
    for f in files:
        if f.startswith(rel_dir) or any(fnmatch.fnmatch(f, g) for g in globs):
            return True
    return False


# ------------------------------------------------------------------ targets

def models_for(suite):
    t = suite["target"]
    if t["kind"] == "prompt":
        return t.get("models") or [t["model"]]
    return [t.get("label", "app")]


def read_text(suite, path_or_text):
    """A prompt is a file path (repo-relative or suite-relative) or literal text."""
    if not path_or_text:
        return ""
    for p in (os.path.join(ROOT, path_or_text), os.path.join(suite["dir"], path_or_text)):
        if os.path.isfile(p):
            return open(p).read()
    if path_or_text.endswith((".md", ".txt", ".prompt", ".j2", ".jinja")):
        raise FileNotFoundError(f"prompt file {path_or_text} not found (suite {suite['name']})")
    return path_or_text


def render(template, inp):
    class Safe(dict):
        def __missing__(self, k):
            return "{" + k + "}"
    return template.format_map(Safe({k: (json.dumps(v) if isinstance(v, (dict, list)) else v) for k, v in inp.items()}))


def call_prompt(suite, model, case, meter):
    t = suite["target"]
    system = render(read_text(suite, t.get("system")), case["input"])
    user = render(read_text(suite, t.get("user", "{input}")), case["input"])
    params = t.get("params", {})
    key_src = json.dumps([model, system, user, params, t.get("json", False)], sort_keys=True)
    cpath = os.path.join(CACHE, hashlib.sha256(key_src.encode()).hexdigest() + ".json")
    use_cache = t.get("cache", True) and (params.get("temperature", 0) in (0, None))
    if use_cache and os.path.isfile(cpath):
        return json.load(open(cpath))["text"], True
    text, usage = complete(model, system, user, temperature=params.get("temperature", 0),
                           max_tokens=params.get("max_tokens", 1024), json_mode=t.get("json", False))
    meter.charge(model, usage)
    if use_cache:
        os.makedirs(CACHE, exist_ok=True)
        json.dump({"text": text}, open(cpath, "w"))
    return text, False


_callables = {}


def call_app(suite, case):
    t = suite["target"]
    ref = t["ref"]
    if ref not in _callables:
        api_dir = os.path.join(ROOT, t.get("path") or CONFIG.get("layout", {}).get("api_dir", "apps/api"))
        if api_dir not in sys.path:
            sys.path.insert(0, api_dir)
        mod, fn = ref.split(":")
        _callables[ref] = getattr(importlib.import_module(mod), fn)
    fn = _callables[ref]
    inp = case["input"]
    out = fn(**inp) if isinstance(inp, dict) else fn(inp)
    if inspect.isawaitable(out):
        out = asyncio.run(out)
    if hasattr(out, "model_dump"):
        out = out.model_dump()
    return out


def needed_keys(suite):
    models = list(models_for(suite)) if suite["target"]["kind"] == "prompt" else []
    models += suite["target"].get("uses_models", [])
    models += [s.get("model") or ECFG.get("default_judge", "") for s in suite.get("scorers", []) if s["type"] == "llm_judge"]
    return sorted({k for m in models if m and not has_key(m) for k in required_key(m)[:1]})


# ------------------------------------------------------------------ running

def run_suite(suite, model, meter):
    ctx = {"suite_dir": suite["dir"], "default_judge": ECFG.get("default_judge", "openai/gpt-4.1-mini"),
           "charge": meter.charge}
    repeats = int(suite.get("repeats", 1))
    results, cached = [], 0
    for case in suite["cases"]:
        for r in range(repeats):
            try:
                if suite["target"]["kind"] == "prompt":
                    out, hit = call_prompt(suite, model, case, meter)
                    cached += hit
                else:
                    out = call_app(suite, case)
            except (BudgetExceeded, MissingKey):
                raise
            except Exception as e:  # an exception in the app is a failed case, not a crashed run
                results.append({"id": case["id"], "score": 0.0, "notes": [f"error: {type(e).__name__}: {e}"[:300]]})
                continue
            scores, notes = [], []
            for sc in suite.get("scorers", []):
                fn = SCORERS.get(sc["type"])
                if not fn:
                    raise ValueError(f"unknown scorer '{sc['type']}' in {suite['name']}")
                res = fn(out, case, sc, ctx)
                if res is None:
                    continue
                s, note = res
                w = sc.get("weight", 1.0)
                scores.append((s, w))
                if note and s < 1:
                    notes.append(f"{sc['type']}: {note}")
            score = sum(s * w for s, w in scores) / sum(w for _, w in scores) if scores else 1.0
            results.append({"id": case["id"], "score": round(score, 4), "notes": notes,
                            "output": (out if isinstance(out, str) else json.dumps(out))[:400]})
    mean = sum(r["score"] for r in results) / len(results) if results else 0.0
    return {"suite": suite["name"], "model": model, "cases": len(suite["cases"]), "repeats": repeats,
            "score": round(mean, 4), "cached": cached, "results": results}


def baseline_path(suite, model):
    return os.path.join(BASELINES, f"{suite['name']}__{model.replace('/', '_')}.json")


def judge(suite, res):
    thr = suite.get("threshold", 0.8)
    reg = suite.get("max_regression", 0.05)
    bp = baseline_path(suite, res["model"])
    base = json.load(open(bp))["score"] if os.path.isfile(bp) else None
    problems = []
    if res["score"] < thr:
        problems.append(f"score {res['score']:.2f} < threshold {thr:.2f}")
    if base is not None and res["score"] < base - reg:
        problems.append(f"regressed {base:.2f} -> {res['score']:.2f} (allowed drop {reg:.2f})")
    res.update(threshold=thr, baseline=base, passed=not problems, problems=problems)
    return res


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--suite", nargs="*")
    ap.add_argument("--gate", action="store_true")
    ap.add_argument("--base", default=f"{CONFIG.get('remote', 'origin')}/{CONFIG.get('base_branch', 'main')}")
    ap.add_argument("--include-proposed", action="store_true")
    ap.add_argument("--update-baseline", action="store_true")
    ap.add_argument("--new")
    ap.add_argument("--dir", help="run the suites in this folder instead (examples, self-test)")
    a = ap.parse_args()

    if a.new:
        return scaffold(a.new)

    load_dotenv(os.path.join(ROOT, ".env"))
    load_dotenv(os.path.join(ROOT, CONFIG.get("layout", {}).get("api_dir", "apps/api"), ".env"))

    suites = [load_suite(d) for d in find_suites(a.include_proposed, os.path.abspath(a.dir) if a.dir else None)]
    if a.suite:
        suites = [s for s in suites if s["name"] in a.suite]
    if a.gate:
        files = changed_files(a.base)
        suites = [s for s in suites if touched(s, files)]
        if not suites:
            print("    no eval suite watches the files this branch changed")
            return 0
    if not suites:
        print("no suites to run")
        return 0

    missing = {s["name"]: needed_keys(s) for s in suites}
    missing = {k: v for k, v in missing.items() if v}
    if missing:
        msg = "; ".join(f"{n} needs {', '.join(v)}" for n, v in missing.items())
        if ECFG.get("on_missing_key", "fail") == "fail":
            print(f"EVALS FAIL: missing API keys ({msg}). Put them in .env; the gate can't verify AI "
                  "behaviour without them.")
            return 1
        print(f"    skipping suites with missing keys: {msg}")
        suites = [s for s in suites if s["name"] not in missing]

    meter = Meter(ECFG.get("max_cost_usd_per_run", 0))
    report, ok = [], True
    t0 = time.time()
    try:
        for s in suites:
            for m in models_for(s):
                res = judge(s, run_suite(s, m, meter))
                res["proposed"] = s["proposed"]
                report.append(res)
                if not res["passed"] and not s["proposed"]:
                    ok = False
    except BudgetExceeded as e:
        print(f"EVALS FAIL: {e}")
        ok = False
    except MissingKey as e:
        print(f"EVALS FAIL: missing {e}")
        return 1

    print("\n| Suite | Model | Cases | Score | Baseline | Threshold | Result |")
    print("|---|---|---|---|---|---|---|")
    for r in report:
        base = f"{r['baseline']:.2f}" if r["baseline"] is not None else "-"
        tag = " (proposed)" if r["proposed"] else ""
        print(f"| {r['suite']}{tag} | {r['model']} | {r['cases']}x{r['repeats']} | {r['score']:.2f} | "
              f"{base} | {r['threshold']:.2f} | {'PASS' if r['passed'] else 'FAIL: ' + '; '.join(r['problems'])} |")
    print(f"\nspend ~${meter.usd:.3f} over {meter.calls} metered calls, {time.time() - t0:.0f}s"
          " (calls inside your app's own code aren't metered)")
    for r in report:
        worst = sorted((x for x in r["results"] if x["score"] < 1), key=lambda x: x["score"])[:5]
        if worst:
            print(f"\nlowest cases in {r['suite']} / {r['model']}:")
            for x in worst:
                print(f"  {x['id']}: {x['score']:.2f}  {'; '.join(x['notes'])[:200]}")

    os.makedirs(REPORTS, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    json.dump(report, open(os.path.join(REPORTS, f"{stamp}.json"), "w"), indent=2)

    if a.update_baseline:
        os.makedirs(BASELINES, exist_ok=True)
        head = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, text=True, capture_output=True).stdout.strip()
        for r in report:
            if r["proposed"]:
                continue
            s = next(x for x in suites if x["name"] == r["suite"])
            json.dump({"score": r["score"], "commit": head, "at": stamp}, open(baseline_path(s, r["model"]), "w"), indent=2)
            print(f"baseline {r['suite']} / {r['model']} = {r['score']:.2f}")
    print("\nEVALS PASS" if ok else "\nEVALS FAIL")
    return 0 if ok else 1


def scaffold(name):
    d = os.path.join(PROPOSED, name)
    if os.path.exists(d):
        sys.exit(f"{d} exists")
    os.makedirs(d)
    json.dump({
        "name": name,
        "description": "What behaviour this suite protects, in one sentence.",
        "watch": ["apps/api/app/llm/**", f"apps/api/app/prompts/{name}*"],
        "target": {"kind": "prompt", "models": ["openai/gpt-4.1-mini"],
                   "system": f"apps/api/app/prompts/{name}.system.md", "user": "{question}",
                   "params": {"temperature": 0, "max_tokens": 400}},
        "scorers": [{"type": "contains"}, {"type": "not_contains"},
                    {"type": "llm_judge", "rubric": "Describe what a good answer does."}],
        "threshold": 0.8, "max_regression": 0.05, "repeats": 1,
    }, open(os.path.join(d, "suite.json"), "w"), indent=2)
    with open(os.path.join(d, "cases.jsonl"), "w") as f:
        f.write(json.dumps({"id": "example-1", "input": {"question": "..."},
                            "expect": {"must_include": [], "must_not_include": [], "judge_notes": ""}}) + "\n")
    print(f"scaffolded {os.path.relpath(d, ROOT)}: edit suite.json and cases.jsonl, then "
          f"`python3 factory/evals/run.py --include-proposed --suite {name}`")
    return 0


if __name__ == "__main__":
    sys.exit(main())
