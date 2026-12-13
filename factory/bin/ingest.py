#!/usr/bin/env python3
"""factory/bin/ingest: turn the testing team's bug files into factory issues.

GitHub issues stay the factory's queue. This script is the on-ramp for bugs
that arrive as spreadsheets or documents instead.

  ingest preview <file> [--sheet NAME]   read a .csv/.tsv/.xlsx (or a normalized .json from the
                                         ingest agent), map columns, find duplicates, write a batch
  ingest file <batch> [--only 1,3,7]     create GitHub issues for the batch's new items
  ingest batches                         list batches and what was filed

Column names are matched case-insensitively against `ingest.columns` in
factory/config.json, so "Steps to Reproduce", "steps" and "Repro Steps" can all
map to `steps`. Every issue carries a hidden marker with the bug's source key
(`<!-- factory-source: qa:BUG-142 -->`), so re-importing an updated sheet skips
bugs that are already filed, open or closed.

Batches live in factory/ingest/<batch>/ (gitignored): items.json, preview.md, filed.json.
Python 3.9+, stdlib only. FACTORY_DRY_GH=1 prints gh calls instead of running them.
"""
import csv
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys
import zipfile
import xml.etree.ElementTree as ET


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


ROOT = subprocess.run(["git", "rev-parse", "--show-toplevel"], text=True, capture_output=True).stdout.strip() or os.getcwd()
CONFIG = json.load(open(os.path.join(ROOT, "factory", "config.json")))
ICFG = CONFIG.get("ingest", {})
BATCHES = os.path.join(ROOT, "factory", "ingest")
FIELDS = ["id", "title", "description", "steps", "expected", "actual", "severity",
          "environment", "attachments", "reporter", "status", "component"]
MARKER = "factory-source"


def gh(args, check=True):
    if os.environ.get("FACTORY_DRY_GH") == "1":
        print("[dry gh] gh " + " ".join(a if len(a) < 80 else a[:77] + "..." for a in args), file=sys.stderr)
        return ""
    r = subprocess.run(["gh"] + args, text=True, capture_output=True)
    if check and r.returncode != 0:
        sys.exit(f"gh {' '.join(args[:3])} failed: {r.stderr.strip()[-400:]}")
    return r.stdout.strip()


# ------------------------------------------------------------------ readers

def read_delimited(path):
    with open(path, newline="", encoding="utf-8-sig") as f:
        sample = f.read(4096)
        f.seek(0)
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
        except csv.Error:
            dialect = csv.excel_tab if path.lower().endswith(".tsv") else csv.excel
        return list(csv.reader(f, dialect))


NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "rel": "http://schemas.openxmlformats.org/package/2006/relationships"}


def col_index(ref):
    letters = re.match(r"[A-Z]+", ref).group(0)
    n = 0
    for ch in letters:
        n = n * 26 + ord(ch) - 64
    return n - 1


def read_xlsx(path, sheet=None):
    """Minimal .xlsx reader: values of one sheet as rows of strings."""
    with zipfile.ZipFile(path) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", NS):
                shared.append("".join(t.text or "" for t in si.iter(f"{{{NS['m']}}}t")))
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rels = {r.get("Id"): r.get("Target") for r in
                ET.fromstring(z.read("xl/_rels/workbook.xml.rels")).findall("rel:Relationship", NS)}
        sheets = [(s.get("name"), rels[s.get(f"{{{NS['r']}}}id")]) for s in wb.find("m:sheets", NS)]
        if sheet:
            match = [t for n, t in sheets if n.lower() == sheet.lower()]
            if not match:
                sys.exit(f"no sheet '{sheet}'; sheets: {', '.join(n for n, _ in sheets)}")
            target = match[0]
        else:
            target = sheets[0][1]
        target = target.lstrip("/")
        target = target if target.startswith("xl/") else "xl/" + target
        rows = []
        for row in ET.fromstring(z.read(target)).iter(f"{{{NS['m']}}}row"):
            cells = {}
            for c in row.findall("m:c", NS):
                t, v = c.get("t"), c.find("m:v", NS)
                if t == "s" and v is not None:
                    val = shared[int(v.text)]
                elif t == "inlineStr":
                    val = "".join(x.text or "" for x in c.iter(f"{{{NS['m']}}}t"))
                else:
                    val = v.text if v is not None else ""
                cells[col_index(c.get("r"))] = val or ""
            if cells:
                rows.append([cells.get(i, "") for i in range(max(cells) + 1)])
        return rows


# ------------------------------------------------------------------ mapping

def norm(s):
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def map_columns(header):
    aliases = ICFG.get("columns", {})
    mapping = {}
    for i, h in enumerate(header):
        nh = norm(h)
        for fld, names in aliases.items():
            if fld not in mapping.values() and any(norm(n) == nh for n in [fld] + names):
                mapping[i] = fld
                break
    return mapping


def find_header(rows):
    """The first row that maps a title column (sheets often have a banner row or two)."""
    for idx, row in enumerate(rows[:10]):
        m = map_columns(row)
        if "title" in m.values():
            return idx, m
    sys.exit("couldn't find a header row with a title column. Add your column name to "
             "ingest.columns.title in factory/config.json. First row seen: " + ", ".join(rows[0][:12] if rows else []))


def source_key(item):
    if item.get("id"):
        return f"{ICFG.get('id_prefix', 'qa')}:{item['id'].strip()}"
    h = hashlib.sha1((norm(item.get("title")) + norm(item.get("steps")) + norm(item.get("actual"))).encode()).hexdigest()
    return f"sha:{h[:12]}"


def rows_to_items(rows, src):
    hidx, mapping = find_header(rows)
    items = []
    for n, row in enumerate(rows[hidx + 1:], start=hidx + 2):
        item = {f: "" for f in FIELDS}
        for i, fld in mapping.items():
            if i < len(row):
                item[fld] = str(row[i]).strip()
        if not item["title"] and not item["description"]:
            continue
        if not item["title"]:
            item["title"] = item["description"].splitlines()[0][:90]
        item["source"] = {"file": os.path.basename(src), "row": n}
        items.append(item)
    unmapped = [h for i, h in enumerate(rows[hidx]) if i not in mapping and h.strip()]
    return items, unmapped


# ------------------------------------------------------------------ batch

def existing_keys():
    # Filter by the source label rather than full-text search: search doesn't reliably index HTML comments.
    src_labels = [l for l in ICFG.get("labels", ["factory", "source:qa"]) if l.startswith("source:")]
    args = ["issue", "list", "--state", "all", "--limit", "1000", "--json", "number,body,state"]
    if src_labels:
        args += ["--label", src_labels[0]]
    out = gh(args, check=False)
    keys = {}
    for i in json.loads(out or "[]"):
        for k in re.findall(rf"<!--\s*{MARKER}:\s*(\S+)\s*-->", i.get("body") or ""):
            keys[k] = (i["number"], i["state"])
    return keys


def cmd_preview(path, sheet=None):
    low = path.lower()
    unmapped = []
    if low.endswith((".csv", ".tsv", ".txt")):
        items, unmapped = rows_to_items(read_delimited(path), path)
    elif low.endswith((".xlsx", ".xlsm")):
        items, unmapped = rows_to_items(read_xlsx(path, sheet), path)
    elif low.endswith(".json"):
        items = json.load(open(path))
        for it in items:
            for f in FIELDS:
                it.setdefault(f, "")
            it.setdefault("source", {"file": os.path.basename(path)})
    elif low.endswith(".xls"):
        sys.exit("old .xls isn't supported; save it as .xlsx or .csv")
    else:
        sys.exit("for .docx, .pdf, .md and other documents, run /factory ingest <file>: the ingest "
                 "agent extracts the bugs into a .json that this script then previews")

    skip_status = {s.lower() for s in ICFG.get("skip_status", [])}
    known = existing_keys()
    seen = set()
    for it in items:
        it["key"] = source_key(it)
        if it.get("status", "").lower() in skip_status:
            it["action"] = f"skip: status {it['status']}"
        elif it["key"] in known:
            num, state = known[it["key"]]
            it["action"] = f"skip: already #{num} ({state.lower()})"
        elif it["key"] in seen:
            it["action"] = "skip: duplicate row in this file"
        elif not (it.get("steps") or it.get("description") or it.get("actual")):
            it["action"] = "new (thin: no steps or description; intake will likely ask)"
        else:
            it["action"] = "new"
        seen.add(it["key"])

    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    batch = f"{stamp}-{re.sub(r'[^a-z0-9]+', '-', os.path.splitext(os.path.basename(path))[0].lower())[:30]}"
    bdir = os.path.join(BATCHES, batch)
    os.makedirs(bdir)
    json.dump(items, open(os.path.join(bdir, "items.json"), "w"), indent=2)

    new = [i for i in items if i["action"].startswith("new")]
    lines = [f"# Ingest batch {batch}", "", f"Source: `{path}`" + (f" (sheet {sheet})" if sheet else ""),
             f"Rows: {len(items)}. New: {len(new)}. Skipped: {len(items) - len(new)}.", ""]
    if unmapped:
        lines += [f"Columns not mapped (ignored): {', '.join(unmapped)}. Map them in ingest.columns if they matter.", ""]
    lines += ["| # | Key | Severity | Title | Action |", "|---|---|---|---|---|"]
    for n, it in enumerate(items, 1):
        t = it["title"].replace("|", "/")[:70]
        lines.append(f"| {n} | `{it['key']}` | {it.get('severity') or '-'} | {t} | {it['action']} |")
    open(os.path.join(bdir, "preview.md"), "w").write("\n".join(lines) + "\n")
    print("\n".join(lines))
    print(f"\nBATCH: {batch}")


def issue_body(it):
    s = it.get("source", {})
    meta = [f"- **Source:** {s.get('file', '?')}" + (f", row {s['row']}" if s.get("row") else "")
            + (f", page {s['page']}" if s.get("page") else "")]
    for label, f in [("Bug ID", "id"), ("Severity", "severity"), ("Component", "component"),
                     ("Environment", "environment"), ("Reported by", "reporter")]:
        if it.get(f):
            meta.append(f"- **{label}:** {it[f]}")
    parts = ["_Imported from the testing team's report by the factory._", "", *meta]
    for head, f in [("Steps to reproduce", "steps"), ("Expected", "expected"), ("Actual", "actual"),
                    ("Details", "description"), ("Attachments", "attachments")]:
        if it.get(f):
            parts += ["", f"## {head}", "", it[f]]
    parts += ["", f"<!-- {MARKER}: {it['key']} -->"]
    return "\n".join(parts)


def severity_label(sev):
    for k, lab in ICFG.get("severity_labels", {}).items():
        if norm(k) and norm(k) in norm(sev):
            return lab
    return None


def ensure_labels(names):
    existing = {l["name"] for l in json.loads(gh(["label", "list", "--limit", "200", "--json", "name"], check=False) or "[]")}
    for n in names:
        if n not in existing:
            gh(["label", "create", n, "--color", "BFD4F2"], check=False)


def cmd_file(batch, only=None):
    bdir = os.path.join(BATCHES, batch)
    items = json.load(open(os.path.join(bdir, "items.json")))
    filed_path = os.path.join(bdir, "filed.json")
    filed = json.load(open(filed_path)) if os.path.exists(filed_path) else {}
    base_labels = ICFG.get("labels", ["factory", "source:qa"])
    todo = [(n, it) for n, it in enumerate(items, 1)
            if it["action"].startswith("new") and it["key"] not in filed and (not only or n in only)]
    if not todo:
        print("nothing to file")
        return
    ensure_labels(set(base_labels) | {severity_label(it.get("severity", "")) for _, it in todo} - {None})
    known = existing_keys()  # re-check right before filing
    for n, it in todo:
        if it["key"] in known:
            print(f"{n}: skip, {it['key']} was filed meanwhile as #{known[it['key']][0]}")
            continue
        labels = list(base_labels)
        sl = severity_label(it.get("severity", ""))
        if sl:
            labels.append(sl)
        prefix = f"[{it['id']}] " if it.get("id") else ""
        title = (prefix + it["title"])[:120]
        args = ["issue", "create", "--title", title, "--body", issue_body(it)]
        for l in labels:
            args += ["--label", l]
        url = gh(args)
        filed[it["key"]] = url or "(dry run)"
        json.dump(filed, open(filed_path, "w"), indent=2)
        print(f"{n}: {it['key']} -> {url or '(dry run)'}")


def cmd_batches():
    if not os.path.isdir(BATCHES):
        print("no batches yet")
        return
    for b in sorted(os.listdir(BATCHES)):
        d = os.path.join(BATCHES, b)
        items = json.load(open(os.path.join(d, "items.json")))
        filed = json.load(open(os.path.join(d, "filed.json"))) if os.path.exists(os.path.join(d, "filed.json")) else {}
        new = sum(1 for i in items if i["action"].startswith("new"))
        print(f"{b}\trows {len(items)}\tnew {new}\tfiled {len(filed)}")


def main(a):
    if len(a) < 2 or a[1] in ("-h", "--help"):
        print(__doc__)
        return
    if a[1] == "preview":
        sheet = a[a.index("--sheet") + 1] if "--sheet" in a else None
        cmd_preview(a[2], sheet)
    elif a[1] == "file":
        only = None
        if "--only" in a:
            only = {int(x) for x in a[a.index("--only") + 1].split(",")}
        cmd_file(a[2], only)
    elif a[1] == "batches":
        cmd_batches()
    else:
        sys.exit(f"unknown command {a[1]}")


if __name__ == "__main__":
    main(sys.argv)
