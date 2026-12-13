#!/usr/bin/env python3
"""PreToolUse guard: agents may not edit the files that grade their own work.

Protected paths come from `protected_paths` in factory/config.json: the checks
script, the factory config, the eval baselines and golden datasets, and the
reviewer agents. An agent that can rewrite its own grader will, sooner or later,
"fix" a failing gate by weakening it.

This hook is the early warning. The real enforcement is in factory/bin/gate,
which fails any branch whose diff touches a protected path, so a change that
slips past this hook (say, through a script the agent wrote) still cannot merge.

Edits by the human are allowed when Claude Code runs with
FACTORY_ALLOW_PROTECTED=1 in its environment, e.g.
    FACTORY_ALLOW_PROTECTED=1 claude
Agents cannot set that from inside a session: hooks read Claude Code's own
environment, not the environment of a Bash command.

Fails open on its own errors: a broken guard never blocks unrelated work.
"""
import fnmatch
import json
import os
import re
import sys

WRITE_TOOLS = {"Edit", "MultiEdit", "Write", "NotebookEdit"}
# A Bash command is flagged only when a protected path is the target of a write:
# a redirect or tee into it, or an in-place editor / mv / cp / rm / git checkout naming it.
def bash_write_res(needle):
    n = re.escape(needle)
    return [
        re.compile(r"(?:>>?|\btee\b(?:\s+-a)?)\s*[\"']?[^\s;&|]*" + n),
        re.compile(r"\b(?:sed\s+(?:-[a-zA-Z]*i\S*|--in-place)|perl\s+-[a-zA-Z]*i|mv|cp|rm|truncate|chmod|ln)\b[^;&|]*" + n),
        re.compile(r"\bgit\s+(?:checkout|restore)\b[^;&|]*" + n),
    ]


def load_protected(project_dir):
    try:
        with open(os.path.join(project_dir, "factory", "config.json")) as f:
            return [p for p in json.load(f).get("protected_paths", []) if isinstance(p, str)]
    except (OSError, ValueError):
        return []


def rel_to_project(path, project_dir):
    if not path:
        return ""
    absolute = os.path.abspath(os.path.join(project_dir, path))
    rel = os.path.relpath(absolute, project_dir)
    # A worktree under .claude/worktrees/<id>/ is the same repo: strip the prefix.
    parts = rel.split(os.sep)
    if len(parts) > 3 and parts[0] == ".claude" and parts[1] == "worktrees":
        rel = os.sep.join(parts[3:])
    return rel.replace(os.sep, "/")


def matches(rel, patterns):
    for pat in patterns:
        if pat.endswith("/") and (rel + "/").startswith(pat):
            return pat
        if fnmatch.fnmatch(rel, pat) or rel == pat:
            return pat
    return None


def deny(reason):
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": "deny",
        "permissionDecisionReason": reason,
    }}))


def main():
    try:
        if os.environ.get("FACTORY_ALLOW_PROTECTED") == "1":
            return
        payload = json.loads(sys.stdin.read() or "{}")
        project_dir = os.environ.get("CLAUDE_PROJECT_DIR") or payload.get("cwd") or os.getcwd()
        patterns = load_protected(project_dir)
        if not patterns:
            return
        tool = payload.get("tool_name") or ""
        ti = payload.get("tool_input") or {}
        hit = None
        if tool in WRITE_TOOLS:
            path = ti.get("file_path") or ti.get("notebook_path") or ""
            hit = matches(rel_to_project(path, project_dir), patterns)
        elif tool == "Bash":
            cmd = ti.get("command") or ""
            for pat in patterns:
                needle = pat.rstrip("/").split("*")[0]
                if needle and any(r.search(cmd) for r in bash_write_res(needle)):
                    hit = pat
                    break
        if hit:
            deny(
                f"Blocked by guard-protected-paths: '{hit}' is protected in factory/config.json. "
                "These files grade the agents' work, so agents may not change them. If the check "
                "itself is wrong, stop and say so in your report; a human will change it."
            )
    except Exception:
        pass


if __name__ == "__main__":
    main()
