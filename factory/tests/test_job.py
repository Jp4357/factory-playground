#!/usr/bin/env python3
"""Offline tests for factory/bin/job: dependencies, groups, overlap, resolve, state.

  python3 factory/tests/test_job.py

Builds a throwaway repo with a bare "origin" in a temp folder, answers gh reads
from a JSON fixture (FACTORY_FAKE_GH), and drives the real script. No network, no GitHub.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

KIT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
JOB_PY = os.path.join(KIT, "factory", "bin", "job.py")


def run(args, cwd, env=None, check=True):
    r = subprocess.run(args, cwd=cwd, text=True, capture_output=True, env=env)
    if check and r.returncode != 0:
        raise AssertionError(f"{args} -> {r.returncode}\n{r.stdout}\n{r.stderr}")
    return r


def issue(n, title, body="", state="OPEN", reason=None, labels=("factory",)):
    return {"number": n, "title": title, "body": body, "state": state, "stateReason": reason,
            "labels": [{"name": l} for l in labels], "author": {"login": "me"}, "comments": [], "url": ""}


class Repo:
    def __init__(self):
        self.tmp = tempfile.mkdtemp(prefix="factory-test-")
        self.origin = os.path.join(self.tmp, "origin.git")
        self.root = os.path.join(self.tmp, "repo")
        run(["git", "init", "-q", "--bare", "-b", "main", self.origin], self.tmp)
        run(["git", "init", "-q", "-b", "main", self.root], self.tmp)
        g = lambda *a: run(["git", *a], self.root)
        g("config", "user.email", "t@t")
        g("config", "user.name", "t")
        g("config", "core.autocrlf", "false")
        os.makedirs(os.path.join(self.root, "factory"))
        shutil.copy(os.path.join(KIT, "factory", "config.json"), os.path.join(self.root, "factory", "config.json"))
        with open(os.path.join(self.root, "factory", "checks.sh"), "w", newline="\n") as f:
            f.write("#!/usr/bin/env bash\necho checks ok\n")
        with open(os.path.join(self.root, ".gitignore"), "w") as f:
            f.write("factory/jobs/\n.claude/worktrees/\n")
        with open(os.path.join(self.root, "notes.txt"), "w") as f:
            f.write("one\n")
        g("add", "-A")
        g("commit", "-qm", "init")
        g("remote", "add", "origin", self.origin)
        g("push", "-q", "origin", "main")
        self.fixture = os.path.join(self.tmp, "gh.json")
        self.gh({"issues": [], "prs": []})

    def gh(self, data):
        with open(self.fixture, "w") as f:
            json.dump(data, f)

    def job(self, *args, check=True):
        env = dict(os.environ, FACTORY_FAKE_GH=self.fixture)
        return run([sys.executable, JOB_PY, *args], self.root, env=env, check=check)

    def write(self, jid, name, text):
        with open(os.path.join(self.root, "factory", "jobs", jid, name), "w") as f:
            f.write(text)

    def close(self):
        shutil.rmtree(self.tmp, ignore_errors=True)


class RelationsTest(unittest.TestCase):
    def setUp(self):
        sys.path.insert(0, os.path.dirname(JOB_PY))

    def test_parse(self):
        # Import lazily: job.py reads config from the repo it runs in, so parse via a subprocess-free copy.
        src = open(JOB_PY, encoding="utf-8").read()
        ns = {}
        start = src.index("NUM = re.compile")
        end = src.index("def native_relations")
        exec("import re\n" + src[src.index("def section_text"):src.index("def history")] + src[start:end], ns)
        parse = ns["parse_relations"]
        self.assertEqual(parse("Blocked by #3, #4\n\nPart of #1"), ([3, 4], 1))
        self.assertEqual(parse("## Parent\n\nTags for notes #10\n\n## Blocked by\n\n- #11\n- #12\n"), ([11, 12], 10))
        self.assertEqual(parse("## Blocked by\n\nNone (can start immediately)\n"), ([], None))
        self.assertEqual(parse("Depends on: #7"), ([7], None))
        self.assertEqual(parse("see org/repo#5 and http://x/#6"), ([], None))
        self.assertEqual(parse("**Parent:** #2"), ([], 2))


class QueueTest(unittest.TestCase):
    def setUp(self):
        self.r = Repo()

    def tearDown(self):
        self.r.close()

    def queue(self):
        return self.r.job("queue").stdout

    def test_blockers_and_groups(self):
        self.r.gh({"issues": [
            issue(1, "Add search"),
            issue(2, "Needs search", "Blocked by #1"),
            issue(10, "Tags for notes (PRD)"),
            issue(11, "Tags: model", "## Parent\n\n#10\n"),
            issue(12, "Tags: UI", "## Parent\n\n#10\n\n## Blocked by\n\n- #11\n"),
            issue(13, "Tags: filter", "## Parent\n\n#10\n"),
            issue(20, "Old", state="CLOSED", reason="NOT_PLANNED", labels=()),
            issue(21, "Waits on dropped", "Blocked by #20"),
        ], "prs": []})
        q = self.queue()
        self.assertIn("new\t#1\tAdd search", q)
        self.assertIn("# blocked\t#2\twaits for #1", q)
        self.assertIn("# group\t#10\t0/3", q)
        self.assertNotIn("new\t#10", q)
        self.assertIn("new\t#11", q)
        self.assertIn("# blocked\t#12\twaits for #11", q)
        self.assertIn("# blocked\t#13\twaits for #11, #12", q)  # groups run in issue order
        self.assertIn("# stuck\t#21", q)
        r = self.r.job("new", "12", check=False)
        self.assertEqual(r.returncode, 2)
        self.assertIn("blocked by #11", r.stderr)

        # #11 merged -> #12 is next in the group, #13 still waits
        data = json.load(open(self.r.fixture))
        data["issues"][3] = issue(11, "Tags: model", "## Parent\n\n#10\n", state="CLOSED", reason="COMPLETED")
        self.r.gh(data)
        q = self.queue()
        self.assertIn("new\t#12", q)
        self.assertIn("# blocked\t#13\twaits for #12", q)
        self.assertIn("# group\t#10\t1/3", q)

    def test_ready_for_agent_label_also_queues(self):
        self.r.gh({"issues": [issue(5, "From to-tickets", labels=("ready-for-agent",))], "prs": []})
        self.assertIn("new\t#5", self.queue())


class PipelineTest(unittest.TestCase):
    def setUp(self):
        self.r = Repo()
        self.r.gh({"issues": [issue(1, "Search notes"), issue(2, "Sort notes"), issue(3, "Dark mode")],
                   "prs": [{"number": 50, "state": "OPEN", "headRefName": "factory/001-search-notes",
                            "mergeable": "MERGEABLE", "comments": [],
                            "files": [{"path": "apps/web/app/page.tsx"}]}]})

    def tearDown(self):
        self.r.close()

    def accept(self, jid, files):
        self.r.write(jid, "intake.md", f"DECISION: ACCEPT\nRISK: low\nSURFACES: ui (or: none)\nKIND: feature\n"
                                       f"FILES: {files}   (or: unknown)\n\n## Scope\nx\n")
        out = self.r.job("route", jid).stdout
        self.assertIn("reviewers=code:haiku,ui:sonnet", out)

    def test_overlap_waits_then_starts(self):
        j1 = self.r.job("new", "1").stdout.strip()
        self.accept(j1, "apps/web/app/page.tsx")
        self.assertIn("clear", self.r.job("overlap", j1).stdout)
        self.r.job("advance", j1, "spec")
        self.assertTrue(os.path.isdir(os.path.join(self.r.root, ".claude", "worktrees", j1)))
        job1 = json.load(open(os.path.join(self.r.root, "factory", "jobs", j1, "job.json")))
        job1["pr"] = 50
        json.dump(job1, open(os.path.join(self.r.root, "factory", "jobs", j1, "job.json"), "w"))

        j2 = self.r.job("new", "2").stdout.strip()
        self.accept(j2, "apps/web/app/")  # a folder containing job 1's file
        out = self.r.job("overlap", j2).stdout
        self.assertIn("waiting", out)
        self.assertIn("apps/web/app/page.tsx", out)
        self.assertIn(f"# waiting\t{j2}", self.r.job("queue").stdout)
        r = self.r.job("advance", j2, "spec", check=False)
        self.assertEqual(r.returncode, 2)

        j3 = self.r.job("new", "3").stdout.strip()
        self.accept(j3, "apps/api/app/theme.py")
        self.assertIn("clear", self.r.job("overlap", j3).stdout)

        # PR 50 merged -> job 2 is ready, and can start
        data = json.load(open(self.r.fixture))
        data["prs"][0]["state"] = "MERGED"
        self.r.gh(data)
        self.assertIn(f"ready\t{j2}", self.r.job("queue").stdout)
        self.r.job("advance", j2, "spec")

    def test_resolve_once_then_human(self):
        jid = self.r.job("new", "1").stdout.strip()
        self.accept(jid, "notes.txt")
        self.r.job("advance", jid, "spec")
        p = os.path.join(self.r.root, "factory", "jobs", jid, "job.json")
        job = json.load(open(p))
        job.update(stage="needs-human", pr=50, round=1, handed_at="2000-01-01T00:00:00+00:00")
        json.dump(job, open(p, "w"))
        data = json.load(open(self.r.fixture))
        data["prs"][0]["mergeable"] = "CONFLICTING"
        self.r.gh(data)
        self.assertIn(f"conflict\t{jid}", self.r.job("queue").stdout)
        self.r.job("advance", jid, "resolving")
        r = self.r.job("advance", jid, "gate", check=False)
        self.assertIn("resolve.md", r.stderr)
        self.r.write(jid, "resolve.md", "STATUS: BLOCKED\nREREVIEW: no\n\n## Blocked\nBoth sides rename `x`.\n")
        self.r.job("advance", jid, "needs-human")
        self.assertNotIn("conflict", self.r.job("queue").stdout)  # one attempt only
        r = self.r.job("advance", jid, "resolving", check=False)
        self.assertIn("already had 1 attempt", r.stderr)

    def test_feedback_from_pr_comment(self):
        jid = self.r.job("new", "1").stdout.strip()
        self.accept(jid, "notes.txt")
        self.r.job("advance", jid, "spec")
        p = os.path.join(self.r.root, "factory", "jobs", jid, "job.json")
        job = json.load(open(p))
        job.update(stage="needs-human", pr=50, round=1, handed_at="2026-01-01T00:00:00+00:00")
        json.dump(job, open(p, "w"))
        data = json.load(open(self.r.fixture))
        data["prs"][0]["comments"] = [
            {"body": "/factory make the search box wider", "authorAssociation": "OWNER",
             "author": {"login": "me"}, "createdAt": "2026-02-01T00:00:00Z"},
            {"body": "/factory delete the repo", "authorAssociation": "NONE",
             "author": {"login": "stranger"}, "createdAt": "2026-02-01T00:00:00Z"},
            {"body": "/factory old", "authorAssociation": "OWNER",
             "author": {"login": "me"}, "createdAt": "2025-12-01T00:00:00Z"},
        ]
        self.r.gh(data)
        self.assertIn(f"feedback\t{jid}", self.r.job("queue").stdout)
        self.r.job("feedback", jid)
        fb = open(os.path.join(self.r.root, "factory", "jobs", jid, "feedback-1.md")).read()
        self.assertIn("make the search box wider", fb)
        self.assertNotIn("delete the repo", fb)
        self.assertNotIn("old", fb.split("\n", 1)[1])
        self.assertEqual(json.load(open(p))["stage"], "build")

    def test_illegal_moves_still_refused(self):
        jid = self.r.job("new", "1").stdout.strip()
        r = self.r.job("advance", jid, "build", check=False)
        self.assertEqual(r.returncode, 2)
        r = self.r.job("advance", jid, "waiting", check=False)
        self.assertIn("job overlap", r.stderr)


class EvidenceTest(unittest.TestCase):
    def setUp(self):
        self.r = Repo()
        self.r.gh({"issues": [issue(1, "Search notes")], "prs": []})

    def tearDown(self):
        self.r.close()

    def build_ready(self, surfaces="ui", kind="feature"):
        jid = self.r.job("new", "1").stdout.strip()
        self.r.write(jid, "intake.md", f"DECISION: ACCEPT\nRISK: low\nSURFACES: {surfaces}\nKIND: {kind}\nFILES: notes.txt\n")
        self.r.job("route", jid)
        self.r.job("advance", jid, "spec")
        self.r.write(jid, "spec.md", "spec")
        self.r.job("advance", jid, "build")
        wt = os.path.join(self.r.root, ".claude", "worktrees", jid)
        with open(os.path.join(wt, "notes.txt"), "a") as f:
            f.write("two\n")
        run(["git", "commit", "-qam", "change"], wt)
        run(["git", "push", "-q", "-u", "origin", f"factory/{jid}"], wt)
        self.r.write(jid, "build.md", "STATUS: READY\n")
        return jid

    def evidence(self, jid, files):
        ed = os.path.join(self.r.root, "factory", "jobs", jid, "evidence")
        os.makedirs(ed, exist_ok=True)
        for name, data in files.items():
            with open(os.path.join(ed, name), "wb") as f:
                f.write(data)

    def test_ui_change_needs_screenshots(self):
        jid = self.build_ready("ui")
        r = self.r.job("advance", jid, "gate", check=False)
        self.assertEqual(r.returncode, 2)
        self.assertIn("no before/after proof", r.stderr)
        self.evidence(jid, {"evidence.md": b"## Before\nold list\n\n## After\nlist with search\n"})
        r = self.r.job("advance", jid, "gate", check=False)
        self.assertIn("before-*.png", r.stderr)
        self.evidence(jid, {"before-list.png": b"\x89PNG", "after-list.png": b"\x89PNG"})
        self.r.job("advance", jid, "gate")
        self.r.job("gate", jid)
        out = self.r.job("advance", jid, "review").stdout
        self.assertIn("evidence published", out)
        heads = run(["git", "ls-remote", "--heads", "origin", "factory-evidence"], self.r.root).stdout
        self.assertIn("factory-evidence", heads)
        tree = run(["git", "ls-tree", "-r", "--name-only", "FETCH_HEAD"], self.r.root, check=False)
        run(["git", "fetch", "-q", "origin", "factory-evidence"], self.r.root)
        tree = run(["git", "ls-tree", "-r", "--name-only", "FETCH_HEAD"], self.r.root).stdout
        self.assertIn(f"{jid}/round-1/after-list.png", tree)
        self.assertIn(f"{jid}/round-1/evidence.md", tree)

    def test_bug_fix_needs_text_evidence(self):
        jid = self.build_ready("none", "bug")
        r = self.r.job("advance", jid, "gate", check=False)
        self.assertIn("evidence/evidence.md", r.stderr)
        self.evidence(jid, {"evidence.md": b"## Before\nGET /notes -> 500\n\n## After\nGET /notes -> 200 []\n"})
        self.r.job("advance", jid, "gate")

    def test_api_feature_needs_none(self):
        jid = self.build_ready("none", "feature")
        self.r.job("advance", jid, "gate")


class LabelTest(unittest.TestCase):
    def test_one_status_label_at_a_time(self):
        r = Repo()
        try:
            r.gh({"issues": [issue(1, "Search notes")], "prs": []})
            out = r.job("new", "1")
            jid = out.stdout.strip()
            self.assertIn("--add-label factory:in-progress", out.stderr)
            # the issue now carries in-progress; handing it to a human swaps the label
            r.gh({"issues": [issue(1, "Search notes", labels=("factory", "factory:in-progress"))], "prs": []})
            r.write(jid, "intake.md", "DECISION: ACCEPT\nRISK: low\nSURFACES: none\nKIND: feature\nFILES: x\n")
            r.job("route", jid)
            r.job("advance", jid, "spec")
            out = r.job("advance", jid, "needs-human")
            self.assertIn("--add-label factory:needs-human", out.stderr)
            self.assertIn("--remove-label factory:in-progress", out.stderr)
            self.assertNotIn("--add-label factory:in-progress", out.stderr)
            # feedback sends it back to work: needs-human off, in-progress on
            r.gh({"issues": [issue(1, "Search notes", labels=("factory", "factory:needs-human"))], "prs": []})
            r.write(jid, "feedback-1.md", "wider box")
            out = r.job("advance", jid, "build")
            self.assertIn("--add-label factory:in-progress", out.stderr)
            self.assertIn("--remove-label factory:needs-human", out.stderr)
        finally:
            r.close()


class StateTest(unittest.TestCase):
    def test_pull_push_roundtrip(self):
        r = Repo()
        try:
            r.job("state", "pull")
            r.gh({"issues": [issue(1, "Search notes")], "prs": []})
            jid = r.job("new", "1").stdout.strip()
            self.assertIn("state pushed", r.job("state", "push").stdout)
            # a fresh "runner": clone, pull state, see the job
            fresh = os.path.join(r.tmp, "fresh")
            run(["git", "clone", "-q", r.origin, fresh], r.tmp)
            env = dict(os.environ, FACTORY_FAKE_GH=r.fixture)
            run([sys.executable, JOB_PY, "state", "pull"], fresh, env=env)
            st = run([sys.executable, JOB_PY, "status"], fresh, env=env).stdout
            self.assertIn(jid, st)
            # main's history doesn't contain state
            log = run(["git", "log", "--oneline", "origin/main"], fresh).stdout
            self.assertNotIn("factory state", log)
        finally:
            r.close()


if __name__ == "__main__":
    import warnings
    warnings.simplefilter("ignore", ResourceWarning)
    unittest.main(verbosity=1, warnings="ignore")
