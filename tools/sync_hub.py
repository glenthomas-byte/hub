#!/usr/bin/env python3
"""
sync_hub.py — regenerate the hub's index.json files from what is on disk, then (optionally) deploy.

Point it at a content folder (any local folder, e.g. a synced cloud-drive copy) and it:
  1. walks every folder,
  2. rewrites each folder's index.json: refreshes `files` and `tree` from disk, keeps hand-written fields
     (title, type, icon, blocks, head, link, initiative ...),
  3. rewrites the root index.json `tabs` and `tree` (tabs are kept if present; only `tree` is regenerated unless
     --reset-tabs is given),
  4. optionally stages page + content in a temp folder and runs a deploy command you supply.

Usage
  python3 sync_hub.py --content "/path/to/content"                                  # regenerate indexes only
  python3 sync_hub.py --content "/path/to/content" --deploy "mytool deploy {dir}"    # regenerate + deploy
  python3 sync_hub.py --content ... --deploy ... --shell /path/to/index.html --dry-run

Deploy layout (the staged folder passed to the deploy command as {dir}):
  index.html            the page (from --shell; defaults to ../index.html in this repo if present)
  <content>/...         the content tree, exactly as on disk (folder keeps its own name)

Naming rules (same as the library expects)
  *.note.json -> kind "note"     *.week.json -> kind "week"     *.table.json -> kind "table"
  *.page.json -> kind "page"     *.md        -> kind "markdown" other .json -> kind "table"   else "file"
  Folder display name = folder name with a leading "NN " prefix removed ("02 Notes" -> "Notes").
"""
import argparse, json, os, re, shlex, shutil, subprocess, sys, tempfile

SKIP_FILES = {"index.json", ".DS_Store", "Icon\r", "desktop.ini"}
SKIP_DIRS = {".git", "__pycache__"}


def kind_of(name: str) -> str:
    n = name.lower()
    for suf, k in ((".note.json", "note"), (".week.json", "week"), (".table.json", "table"), (".page.json", "page")):
        if n.endswith(suf):
            return k
    if n.endswith(".md"):
        return "markdown"
    if n.endswith(".json"):
        return "table"
    return "file"


def display(folder_name: str) -> str:
    return re.sub(r"^\d+[\s_-]+", "", folder_name)


def load_json(p):
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {}
    except json.JSONDecodeError as e:
        print(f"!! bad JSON in {p}: {e}", file=sys.stderr)
        raise


def write_json(p, obj, dry):
    text = json.dumps(obj, indent=2, ensure_ascii=False) + "\n"
    if dry:
        print(f"-- would write {p}")
        return
    with open(p, "w", encoding="utf-8") as f:
        f.write(text)


def list_dir(d):
    subs, files = [], []
    for e in sorted(os.scandir(d), key=lambda e: e.name.lower()):
        if e.name.startswith("."):
            continue
        if e.is_dir():
            if e.name not in SKIP_DIRS:
                subs.append(e.name)
        elif e.is_file() and e.name not in SKIP_FILES:
            files.append(e.name)
    return subs, files


def build_folder(d, dry, is_root=False, reset_tabs=False):
    """Rewrite d/index.json. Returns the index dict."""
    p = os.path.join(d, "index.json")
    idx = load_json(p)
    subs, files = list_dir(d)

    # files: keep per-file hand-written fields (title, date, url...), refresh the list and kinds
    prev = {}
    for f in idx.get("files", []) or []:
        f = {"name": f} if isinstance(f, str) else dict(f)
        if "type" in f and "kind" not in f:      # legacy field name
            f["kind"] = f.pop("type")
        prev[f["name"]] = f
    new_files = []
    for n in files:
        entry = dict(prev.get(n, {}))
        entry["name"] = n
        entry.setdefault("kind", kind_of(n))
        new_files.append(entry)

    # tree: name + url for every sub-folder on disk; keep extra fields (icon, title) from the old entry
    old_tree = {}
    for t in (idx.get("tree") or idx.get("folders") or idx.get("children") or []):
        t = {"name": t} if isinstance(t, str) else dict(t)
        key = t.get("name") or t.get("path") or ""
        old_tree[display(key.rstrip("/"))] = t
        old_tree[key] = t
    new_tree = []
    for s in subs:
        old = old_tree.get(display(s)) or old_tree.get(s) or {}
        entry = {k: v for k, v in old.items() if k not in ("name", "url", "path")}
        entry = {"name": display(s), "url": f"{s}/index.json", **entry}
        new_tree.append(entry)

    # legacy field names -> current
    if "view" in idx and "type" not in idx:
        idx["type"] = idx.pop("view")
    for legacy in ("folders", "children", "view"):
        idx.pop(legacy, None)

    if is_root:
        if reset_tabs or not idx.get("tabs"):
            idx["tabs"] = [{"name": t["name"], "url": t["url"]} for t in new_tree]
        idx["tree"] = new_tree
        idx.pop("files", None)  # the root is navigation only
        order = ["brand", "title", "tagline", "icon", "badge", "nav", "links", "treeLabel", "tabs", "tree"]
    else:
        if not is_root and "type" not in idx:
            idx["type"] = "folder"
        if new_files:
            idx["files"] = new_files
        else:
            idx.pop("files", None)
        if new_tree:
            idx["tree"] = new_tree
        else:
            idx.pop("tree", None)
        idx.setdefault("title", display(os.path.basename(d)))
        order = ["title", "icon", "type", "initiative", "link", "blocks", "head", "files", "tree"]

    ordered = {k: idx[k] for k in order if k in idx}
    ordered.update({k: v for k, v in idx.items() if k not in ordered})
    write_json(p, ordered, dry)
    print(f"{'root' if is_root else 'folder'}: {os.path.relpath(d) or '.'}  files={len(new_files)} tree={len(new_tree)}")

    for s in subs:
        build_folder(os.path.join(d, s), dry)
    return ordered


def deploy(content_dir, cmd_template, shell, dry):
    """Stage index.html + the content folder in a temp dir, then run cmd_template with {dir} replaced by that dir."""
    stage = tempfile.mkdtemp(prefix="hub-deploy-")
    dest = os.path.join(stage, os.path.basename(content_dir.rstrip("/")))
    shutil.copytree(content_dir, dest, ignore=shutil.ignore_patterns(".*", "__pycache__"))
    if shell:
        shutil.copy(shell, os.path.join(stage, "index.html"))
    cmd = [part.replace("{dir}", stage) for part in shlex.split(cmd_template)]
    print("deploy:", " ".join(cmd))
    if dry:
        print("-- dry run, not deploying. Staged at", stage)
        return
    subprocess.run(cmd, check=True)
    shutil.rmtree(stage, ignore_errors=True)
    print("deployed.")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--content", required=True, help="path to the content folder (the one holding the root index.json)")
    ap.add_argument("--deploy", help='deploy command; {dir} is replaced by the staged folder, e.g. "rsync -a {dir}/ host:/var/www/hub/" (omit to only regenerate indexes)')
    ap.add_argument("--shell", help="index.html to deploy alongside the content (default: ../index.html in this repo)")
    ap.add_argument("--reset-tabs", action="store_true", help="regenerate root tabs from the top-level folders")
    ap.add_argument("--dry-run", action="store_true", help="show what would change, write and deploy nothing")
    a = ap.parse_args()

    content = os.path.abspath(a.content)
    if not os.path.isdir(content):
        sys.exit(f"!! not a folder: {content}")
    build_folder(content, a.dry_run, is_root=True, reset_tabs=a.reset_tabs)

    if a.deploy:
        shell = a.shell or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "index.html")
        if not os.path.exists(shell):
            print("!! no index.html found to deploy; pass --shell", file=sys.stderr)
            shell = None
        deploy(content, a.deploy, shell, a.dry_run)


if __name__ == "__main__":
    main()
