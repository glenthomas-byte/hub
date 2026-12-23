/* Hub editor. The pencil at the top right of the content area edits the page itself: its index.json (title, view
   type, files, sub-folders) and any page or table files it shows. On a group page every item also gets a faint pencil
   that edits just that item: one note or week entry inside its file, a sub-folder's index.json, or a listed file.
   Files served from the data store (/db/ URLs, see datastore.js) can be saved, added and deleted; static files are
   shown read-only. Shown only to the site's owners and editors (and always on localhost).
   Uses only the hub's public API (CDMHub.useStore, CDMHub.loadFolder, CDMHub.ui) and CDMHubDB. Loaded by loader.js. */
(function () {
  "use strict";
  if (!window.CDMHub || !window.CDMHubDB) return;
  var H = CDMHub, DB = CDMHubDB, ui = H.ui;
  var html = ui.html, useState = ui.useState, useEffect = ui.useEffect, useRef = ui.useRef, cn = ui.cn, Button = ui.Button, Badge = ui.Badge, I = ui.I;

  var KEY = "hub-edit-open";
  var resolve = function (u, base) { try { return new URL(u, base).href; } catch (e) { return u; } };
  var fileUrl = function (x, indexUrl) { return x.url ? resolve(x.url, indexUrl) : resolve(encodeURIComponent(x.name), indexUrl); };
  var isJson = function (n) { return /\.json$/i.test(n); };
  var kindOf = function (n) { var m = n.match(/\.(note|week|table|page)\.json$/i); return m ? m[1].toLowerCase() : /\.md$/i.test(n) ? "markdown" : /\.json$/i.test(n) ? "table" : "file"; };
  var starter = function (n) { var k = kindOf(n); return k === "markdown" ? "" : (k === "note" || k === "week" || k === "table") ? "[]\n" : isJson(n) ? "{}\n" : ""; };
  var pretty = function (o) { return JSON.stringify(o, null, 2) + "\n"; };
  var staticPath = function (url) { var u = new URL(url); return decodeURIComponent(u.pathname).replace(/^\/+/, ""); };
  var parentKey = function (key) { var s = key.replace(/\/$/, ""); var i = s.lastIndexOf("/"); return i < 0 ? "" : s.slice(0, i + 1); };
  var lastName = function (key) { return key.replace(/\/$/, "").split("/").pop(); };
  async function getText(url) { var r = await DB.realFetch(url, { cache: "no-store" }); if (!r.ok) throw new Error(url + " " + r.status); return r.text(); }
  async function readAny(url) { var p = DB.dbPath(url); if (p != null) { var t = await DB.read(p); if (t == null) throw new Error("Not found: " + p); return t; } return getText(url); }

  /* Copy a static index.json, its files and its sub-folders (recursively) into the data store, keeping their paths. */
  async function importTree(indexUrl, log, seen) {
    seen = seen || {};
    if (seen[indexUrl] || DB.dbPath(indexUrl) != null || new URL(indexUrl).origin !== location.origin) return 0;
    seen[indexUrl] = true;
    var text = await getText(indexUrl), n = 0;
    await DB.write(staticPath(indexUrl), text); n++; log(staticPath(indexUrl));
    var idx = JSON.parse(text);
    for (var x of (idx.files || [])) {
      x = typeof x === "string" ? { name: x } : x;
      var u = fileUrl(x, indexUrl);
      if (DB.dbPath(u) != null || new URL(u).origin !== location.origin) continue;
      await DB.write(staticPath(u), await getText(u)); n++; log(staticPath(u));
    }
    for (var t of (idx.tree || idx.folders || idx.children || [])) {
      t = typeof t === "string" ? { name: t } : t;
      if (!t.url) continue;
      var cu = resolve(/\.json$/i.test(t.url) ? t.url : t.url.replace(/\/?$/, "/index.json"), indexUrl);
      n += await importTree(cu, log, seen);
    }
    return n;
  }
  /* The root index.json with every same-origin static tree/tab url pointed at its /db/ copy. */
  function rootForDb(rootText, rootUrl) {
    var idx = JSON.parse(rootText);
    var swap = function (e) { if (!e || !e.url) return e; var u = resolve(e.url, rootUrl); if (DB.dbPath(u) != null || new URL(u).origin !== location.origin) return e; return Object.assign({}, e, { url: "/db/" + staticPath(u) }); };
    if (idx.tabs) idx.tabs = idx.tabs.map(swap);
    if (idx.tree) idx.tree = idx.tree.map(swap);
    return pretty(idx);
  }

  /* ---------- panel ---------- */
  function Panel(props) {
    var page = H.useStore(function (s) { return s.node; }) || "";
    var node = props.target ? props.target.key : page; // an item's pencil opens its own folder without leaving the page
    var st = useState({ loading: true }), s = st[0], set = st[1];
    var sel = useState("index.json"), file = sel[0], setFile = sel[1];
    var tx = useState(""), text = tx[0], setText = tx[1];
    var org = useState(""), orig = org[0], setOrig = org[1];
    var msg = useState(null), note = msg[0], setNote = msg[1];
    var busy = useState(false), working = busy[0], setWorking = busy[1];
    var area = useRef();

    async function loadFolder(keepFile) {
      set({ loading: true }); setNote(null);
      try {
        var f = await H.loadFolder(node);
        if (!f.indexUrl) { set({ error: "This folder is not served from a URL (Drive), so it has no raw files to edit." }); return; }
        var indexText = await readAny(f.indexUrl), idx = {};
        try { idx = JSON.parse(indexText); } catch (e) { }
        var files = [{ name: "index.json", url: f.indexUrl }].concat((idx.files || []).map(function (x) { x = typeof x === "string" ? { name: x } : x; return { name: x.name, url: fileUrl(x, f.indexUrl) }; }));
        // Tabs: the folder's own content files first (a leaf opens on its content), its index.json last.
        // An item's own file only; otherwise the folder's index.json plus its page/table files (records such as
        // notes and weeks are edited one at a time from their own pencils).
        var only = props.target && props.target.file;
        var shown = only ? files.filter(function (x) { return x.name === only; }) : files.filter(function (x) { return x.name === "index.json" || (f.view !== "entries" && !/\.(note|week)\.json$/i.test(x.name)); });
        set({ f: f, idx: idx, all: files, files: shown, subs: f.folders || [], indexUrl: f.indexUrl, db: DB.dbPath(f.indexUrl) != null });
        var pick = shown.find(function (x) { return x.name === keepFile; }) ? keepFile : shown[0] && shown[0].name; // index.json first
        if (pick) await openFile(pick, shown); else { setFile(null); setText(""); setOrig(""); }
      } catch (e) { set({ error: String(e.message || e) }); }
    }
    var ed = useState(false), isEdited = ed[0], setEdited = ed[1];
    async function openFile(name, files) {
      var x = (files || s.files || []).find(function (y) { return y.name === name; }); if (!x) return;
      setFile(name); setNote(null);
      setEdited(false); var ep = DB.dbPath(x.url); if (ep != null) DB.edited(ep).then(setEdited);
      try { var t = await readAny(x.url); if (isJson(name)) { try { t = pretty(JSON.parse(t)); } catch (e) { } } setText(t); setOrig(t); }
      catch (e) { setText(""); setOrig(""); setNote({ tone: "red", text: String(e.message || e) }); }
    }
    useEffect(function () { loadFolder(props.target && props.target.file); }, [node, props.target && props.target.file]);

    var cur = (s.files || []).find(function (x) { return x.name === file; });
    var curPath = cur ? DB.dbPath(cur.url) : null, editable = curPath != null;
    var jsonErr = null; if (isJson(file)) { try { JSON.parse(text); } catch (e) { jsonErr = e.message; } }
    var dirty = text !== orig;
    var indexPath = s.indexUrl ? DB.dbPath(s.indexUrl) : null;

    async function run(fn) { setWorking(true); try { await fn(); } catch (e) { setNote({ tone: "red", text: String(e.message || e) }); } finally { setWorking(false); } }
    function save() { return run(async function () {
      if (!editable || !dirty) return; if (jsonErr) throw new Error("Not saved: invalid JSON (" + jsonErr + ")");
      await DB.write(curPath, text); setOrig(text); props.onSaved();
      if (file === "index.json") await loadFolder(file);
      setNote({ tone: "green", text: "Saved " + curPath });
    }); }
    function usePublished() { return run(async function () {
      if (!confirm("Discard the saved version of " + curPath + " and show the published file?\n\nThe saved version is kept in the edit history.")) return;
      await DB.restore(curPath); props.onSaved(); await loadFolder(file); setNote({ tone: "green", text: "Now showing the published version of " + curPath });
    }); }
    function addFile() { return run(async function () {
      if (indexPath == null) throw new Error("This folder's index.json is a static file; import it into the data store first.");
      var name = (prompt("New file name (e.g. notes.md, 2027-01-08-standup.note.json, decisions.json):") || "").trim(); if (!name) return;
      if (/[\/\\]/.test(name) || !/\.[a-z0-9]+$/i.test(name)) throw new Error("Use a plain file name with an extension, no slashes.");
      if (name === "index.json" || (s.all || []).some(function (x) { return x.name === name; })) throw new Error(name + " already exists in this folder.");
      var dir = indexPath.replace(/[^/]*$/, "");
      await DB.write(dir + name, starter(name));
      var idx = Object.assign({}, s.idx); idx.files = (idx.files || []).concat([{ name: name, kind: kindOf(name) }]);
      await DB.write(indexPath, pretty(idx)); props.onSaved();
      await loadFolder(name); setNote({ tone: "green", text: "Added " + dir + name });
    }); }
    function addFolder() { return run(async function () {
      if (indexPath == null) throw new Error("This folder's index.json is a static file; import it into the data store first.");
      var name = (prompt("New sub-folder name:") || "").trim(); if (!name) return;
      if (/[\/\\]/.test(name)) throw new Error("No slashes in a folder name.");
      var tree = s.idx.tree || [];
      if (tree.some(function (t) { return (t.name || t) === name; })) throw new Error(name + " already exists here.");
      var dir = indexPath.replace(/[^/]*$/, "");
      await DB.write(dir + name + "/index.json", pretty({ title: name, type: "page", files: [] }));
      var idx = Object.assign({}, s.idx); idx.tree = tree.concat([{ name: name, url: name + "/index.json" }]);
      await DB.write(indexPath, pretty(idx)); props.onSaved();
      await loadFolder(file); setNote({ tone: "green", text: "Added folder " + dir + name + "/ (reload to see it in the tree)" });
    }); }
    function delFile() { return run(async function () {
      if (!editable || file === "index.json") return;
      if (!confirm("Delete " + curPath + "?\n\nThe current version is kept in the edit history.")) return;
      await DB.remove(curPath);
      var idx = Object.assign({}, s.idx); idx.files = (idx.files || []).filter(function (x) { return (x.name || x) !== file; });
      await DB.write(indexPath, pretty(idx)); props.onSaved();
      await loadFolder(null); setNote({ tone: "green", text: "Deleted " + curPath });
    }); }
    function delFolder() { return run(async function () {
      if (indexPath == null) return;
      var pk = parentKey(node), parent = await H.loadFolder(pk), ppath = parent.indexUrl ? DB.dbPath(parent.indexUrl) : null;
      if (ppath == null) throw new Error("The parent of this folder is a static file (the root index.json). Remove the entry there, then delete these records.");
      var dir = indexPath.replace(/[^/]*$/, ""), paths = await DB.list(dir);
      if (!confirm("Delete the folder " + dir + " and its " + paths.length + " file(s), including sub-folders?\n\nCurrent versions are kept in the edit history.")) return;
      for (var p of paths) await DB.remove(p);
      var pidx = JSON.parse(await DB.read(ppath)), nm = lastName(node);
      pidx.tree = (pidx.tree || []).filter(function (t) { return (t.name || t) !== nm; });
      await DB.write(ppath, pretty(pidx)); props.onSaved();
      if (props.target) props.onTarget({ key: pk }); else H.useStore.setState({ node: pk || null });
    }); }
    function importAll() { return run(async function () {
      var root = await H.loadFolder(""), n = 0, lines = [];
      if (!confirm("Copy every static section listed in the root index.json (index files, content files, sub-folders) into the data store?\n\nExisting records with the same paths are replaced (previous versions go to the edit history).")) return;
      for (var d of root.folders) if (d.indexUrl && DB.dbPath(d.indexUrl) == null) n += await importTree(d.indexUrl, function (p) { lines.push(p); setNote({ tone: "neutral", text: "Importing… " + p }); });
      var rootText = await getText(root.indexUrl);
      setNote({ tone: "green", text: "Imported " + n + " files into the data store. The root index.json is a static file: deploy this version of it to switch the site over:", root: rootForDb(rootText, root.indexUrl), rootPath: staticPath(root.indexUrl) });
    }); }
    function download() { return run(async function () {
      var paths = await DB.list(""), out = {};
      for (var p of paths) out[p] = await DB.read(p);
      var blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), site: location.host, files: out }, null, 2)], { type: "application/json" });
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = location.host.split(".")[0] + "-content-" + new Date().toISOString().slice(0, 10) + ".json"; a.click();
      setNote({ tone: "green", text: "Downloaded " + paths.length + " files." });
    }); }
    function onKey(e) { if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); save(); } }

    if (s.error) return html`<div className="p-6 font-mono text-[12px] text-red">${s.error}</div>`;
    if (s.loading) return html`<div className="p-6 font-mono text-[12px] text-muted">Loading…</div>`;
    return html`<div className="flex h-full flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[11px] text-dim">${s.db ? "editing" : "read-only"}</span>
        <span className="font-mono text-[12px] text-muted">${s.indexUrl ? (DB.dbPath(s.indexUrl) || staticPath(s.indexUrl)).replace(/[^/]*$/, "") : ""}</span>
        <div className="ml-auto flex flex-wrap gap-1">
          ${s.db && html`<${Button} variant="outline" className="h-7 px-2 text-[12px]" disabled=${working} onClick=${addFile}>+ File</${Button}>`}
          ${s.db && html`<${Button} variant="outline" className="h-7 px-2 text-[12px]" disabled=${working} onClick=${addFolder}>+ Folder</${Button}>`}
          ${s.db && node && html`<${Button} variant="ghost" className="h-7 px-2 text-[12px] text-red" disabled=${working} onClick=${delFolder}>Delete folder</${Button}>`}
          <${Button} variant="ghost" className="h-7 px-2 text-[12px]" disabled=${working} onClick=${download}>Download all</${Button}>
          <${Button} variant="ghost" className="h-7 px-2 text-[12px]" title="Close the editor" onClick=${props.onClose}><${I.X} size=${14} /></${Button}>
        </div>
      </div>
      <div className="flex flex-wrap gap-0 border-b border-border">${(s.files || []).map(function (x) { return html`<button key=${x.name} onClick=${function () { if (!dirty || confirm("Discard unsaved changes?")) openFile(x.name); }} className=${cn("-mb-px border-b-2 px-3 py-1.5 font-mono text-[12px]", x.name === file ? "border-gold text-gold" : "border-transparent text-muted hover:text-foreground")}>${x.name}</button>`; })}</div>
      ${!file && html`<div className="flex-1 rounded-lg border border-dashed border-border p-6 text-[12px] text-muted">This folder has no files.</div>`}
      ${file && html`<textarea ref=${area} value=${text} spellCheck=${false} readOnly=${!editable} onKeyDown=${onKey} onInput=${function (e) { setText(e.target.value); }}
        className=${cn("min-h-0 flex-1 resize-none rounded-lg border bg-card p-3 font-mono text-[12px] leading-relaxed text-foreground focus:outline-none", jsonErr ? "border-red/60" : "border-border focus:border-gold", !editable && "opacity-80")} />`}
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        ${file && isJson(file) && (jsonErr ? html`<${Badge} tone="red">invalid JSON</${Badge}>` : html`<${Badge} tone="green">valid JSON</${Badge}>`)}
        ${file && !editable && html`<${Badge}>read-only</${Badge}>`}
        ${dirty && html`<${Badge} tone="amber">unsaved</${Badge}>`}
        <span className="font-mono text-[11px] text-dim">${curPath || (cur ? staticPath(cur.url) : "")}</span>
        <div className="ml-auto flex gap-1">
          ${editable && isEdited && html`<${Button} variant="ghost" className="h-7 px-2 text-[12px]" title="Discard the saved edit and show the published file" disabled=${working} onClick=${usePublished}>Use published version</${Button}>`}
          ${editable && file !== "index.json" && html`<${Button} variant="ghost" className="h-7 px-2 text-[12px] text-red" disabled=${working} onClick=${delFile}>Delete file</${Button}>`}
          ${editable && html`<${Button} variant="outline" className="h-7 px-2 text-[12px]" disabled=${working || !dirty} onClick=${function () { setText(orig); }}>Revert</${Button}>`}
          ${editable && html`<${Button} className="h-7 px-3 text-[12px]" disabled=${working || !dirty || !!jsonErr} onClick=${save}>Save</${Button}>`}
        </div>
      </div>
      ${note && html`<div className=${cn("rounded-md border px-3 py-2 text-[12px]", note.tone === "red" ? "border-red/40 text-red" : note.tone === "green" ? "border-green/40 text-green" : "border-border-2 text-muted")}>
        <div>${note.text}</div>
        ${note.root && html`<div className="mt-2"><div className="mb-1 font-mono text-[11px] text-dim">${note.rootPath}</div><textarea readOnly=${true} value=${note.root} className="h-40 w-full rounded-md border border-border bg-background p-2 font-mono text-[11px] text-foreground" /></div>`}
      </div>`}
    </div>`;
  }

  /* ---------- one record (a note or week entry) inside a .note.json / .week.json file ---------- */
  function findRec(data, rec) {
    if (!Array.isArray(data)) return -1;
    if (rec.id != null) { var k = data.findIndex(function (n) { return n && n.id === rec.id; }); if (k >= 0) return k; }
    return rec.i != null && data[rec.i] && data[rec.i].title === rec.title ? rec.i : -1;
  }
  function RecordPanel(props) {
    var t = props.target, st = useState({ loading: true }), s = st[0], set = st[1];
    var tx = useState(""), text = tx[0], setText = tx[1];
    var org = useState(""), orig = org[0], setOrig = org[1];
    var msg = useState(null), note = msg[0], setNote = msg[1];
    var busy = useState(false), working = busy[0], setWorking = busy[1];
    // A note can name a markdown write-up ("notes"): edited in its own tab, which opens first.
    var tb = useState("entry"), tab = tb[0], setTab = tb[1];
    var ntx = useState(""), ntext = ntx[0], setNtext = ntx[1];
    var norg = useState(""), norig = norg[0], setNorig = norg[1];
    async function load() {
      var f = await H.loadFolder(t.key), url = H.ui.fileUrl(f, t.file), path = DB.dbPath(url);
      var data = JSON.parse(await readAny(url)), k = findRec(data, t.rec);
      var rec = Array.isArray(data) ? data[k] : data;
      if (rec == null) throw new Error("This entry is no longer in " + t.file + ".");
      var body = pretty(rec); setText(body); setOrig(body);
      var nUrl = rec.notes ? new URL(rec.notes, url).href : null, nPath = nUrl ? DB.dbPath(nUrl) : null;
      if (nUrl) { var nt = ""; try { nt = await readAny(nUrl); } catch (e) { } setNtext(nt); setNorig(nt); setTab("notes"); }
      var edited = (path != null && await DB.edited(path)) || (nPath != null && await DB.edited(nPath));
      set({ f: f, url: url, path: path, nUrl: nUrl, nPath: nPath, edited: edited, indexPath: f.indexUrl ? DB.dbPath(f.indexUrl) : null });
    }
    useEffect(function () { load().catch(function (e) { set({ error: String(e.message || e) }); }); }, [t]);
    var onNotes = tab === "notes";
    var jsonErr = null; if (!onNotes) { try { JSON.parse(text); } catch (e) { jsonErr = e.message; } }
    var dirty = onNotes ? ntext !== norig : text !== orig, editable = (onNotes ? s.nPath : s.path) != null;
    async function run(fn) { setWorking(true); try { await fn(); } catch (e) { setNote({ tone: "red", text: String(e.message || e) }); } finally { setWorking(false); } }
    function save() { return run(async function () {
      if (!editable || !dirty || jsonErr) return;
      if (onNotes) { await DB.write(s.nPath, ntext); setNorig(ntext); props.onSaved(); setNote({ tone: "green", text: "Saved " + s.nPath }); return; }
      var cur = await DB.read(s.path); if (cur == null) throw new Error("The file is no longer there.");
      var rec = JSON.parse(text), data = JSON.parse(cur); // re-read: change only this entry
      if (Array.isArray(data)) { var k = findRec(data, t.rec); if (k < 0) throw new Error("This entry is no longer in the file."); data[k] = rec; } else data = rec;
      await DB.write(s.path, pretty(data)); setOrig(text); props.onSaved();
      setNote({ tone: "green", text: "Saved this entry in " + s.path });
    }); }
    function del() { return run(async function () {
      if (!editable || !confirm("Delete this entry (" + t.rec.title + ")?\n\nThe current file is kept in the edit history.")) return;
      var data = JSON.parse(await DB.read(s.path));
      if (Array.isArray(data)) { var k = findRec(data, t.rec); if (k < 0) throw new Error("This entry is no longer in the file."); data.splice(k, 1); }
      if (Array.isArray(data) && data.length) await DB.write(s.path, pretty(data));
      else { // the file held only this entry: remove the file and its index entry
        await DB.remove(s.path);
        if (s.indexPath) { var idx = JSON.parse(await DB.read(s.indexPath)); idx.files = (idx.files || []).filter(function (x) { return (x.name || x) !== t.file; }); await DB.write(s.indexPath, pretty(idx)); }
      }
      if (s.nPath) await DB.remove(s.nPath); // and its write-up
      props.onSaved(); props.onClose();
    }); }
    function usePublished() { return run(async function () {
      if (!confirm("Discard the saved edits to this entry's file" + (s.nPath ? " and write-up" : "") + " and show the published versions?\n\nThe saved versions are kept in the edit history.")) return;
      if (s.path != null) await DB.restore(s.path); if (s.nPath != null) await DB.restore(s.nPath);
      props.onSaved(); props.onClose();
    }); }
    function onKey(e) { if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); save(); } }
    if (s.error) return html`<div className="p-6 font-mono text-[12px] text-red">${s.error} <${Button} variant="ghost" className="ml-2 h-7 px-2" onClick=${props.onClose}><${I.X} size=${14} /></${Button}></div>`;
    if (s.loading) return html`<div className="p-6 font-mono text-[12px] text-muted">Loading…</div>`;
    return html`<div className="flex h-full flex-col gap-2 p-4">
      <div className="flex items-center gap-2 border-b border-border">
        <span className="px-1 py-1.5 text-[12px] font-bold">${t.rec.title}</span>
        ${[s.nUrl && ["notes", "Write-up"], ["entry", "Entry (JSON)"]].filter(Boolean).map(function (x) { return html`<button key=${x[0]} onClick=${function () { if (!dirty || confirm("Discard unsaved changes?")) { if (onNotes) setNtext(norig); else setText(orig); setTab(x[0]); } }} className=${cn("-mb-px border-b-2 px-3 py-1.5 text-[12px]", tab === x[0] ? "border-gold text-gold" : "border-transparent text-muted hover:text-foreground")}>${x[1]}</button>`; })}
        <span className="truncate font-mono text-[11px] text-dim">${onNotes ? (s.nPath || staticPath(s.nUrl)) : (s.path || staticPath(s.url))}</span>
        <${Button} variant="ghost" className="ml-auto h-7 px-2 text-[12px]" title="Close the editor" onClick=${props.onClose}><${I.X} size=${14} /></${Button}>
      </div>
      <textarea value=${onNotes ? ntext : text} spellCheck=${false} readOnly=${!editable} onKeyDown=${onKey} onInput=${function (e) { if (onNotes) setNtext(e.target.value); else setText(e.target.value); }}
        className=${cn("min-h-0 flex-1 resize-none rounded-lg border bg-card p-3 font-mono text-[12px] leading-relaxed text-foreground focus:outline-none", jsonErr ? "border-red/60" : "border-border focus:border-gold", !editable && "opacity-80")} />
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        ${!onNotes && (jsonErr ? html`<${Badge} tone="red">invalid JSON</${Badge}>` : html`<${Badge} tone="green">valid JSON</${Badge}>`)}
        ${!editable && html`<${Badge}>read-only</${Badge}>`}
        ${dirty && html`<${Badge} tone="amber">unsaved</${Badge}>`}
        <div className="ml-auto flex gap-1">
          ${s.edited && html`<${Button} variant="ghost" className="h-7 px-2 text-[12px]" title="Discard the saved edits and show the published files" disabled=${working} onClick=${usePublished}>Use published version</${Button}>`}
          ${editable && html`<${Button} variant="ghost" className="h-7 px-2 text-[12px] text-red" disabled=${working} onClick=${del}>Delete entry</${Button}>`}
          ${editable && html`<${Button} variant="outline" className="h-7 px-2 text-[12px]" disabled=${working || !dirty} onClick=${function () { if (onNotes) setNtext(norig); else setText(orig); }}>Revert</${Button}>`}
          ${editable && html`<${Button} className="h-7 px-3 text-[12px]" disabled=${working || !dirty || !!jsonErr} onClick=${save}>Save</${Button}>`}
        </div>
      </div>
      ${note && html`<div className=${cn("rounded-md border px-3 py-2 text-[12px]", note.tone === "red" ? "border-red/40 text-red" : "border-green/40 text-green")}>${note.text}</div>`}
    </div>`;
  }

  /* ---------- items on the page: which file each one comes from ---------- */
  // For the page's folder and its sub-folders (a few levels): records of note/week files keyed "date|title",
  // sub-folders keyed by label, files keyed by title or name. Used to put a pencil on each item.
  async function itemIndex(key) {
    var out = { rec: {}, sub: {}, file: {}, byName: {} };
    async function walk(k, depth) {
      var f = await H.loadFolder(k);
      if (k === key) {
        (f.folders || []).forEach(function (d) { out.sub[(d.label || d.name || "").trim()] = d.key; });
        (f.files || []).forEach(function (x) { out.file[(x.title || x.name).trim()] = { key: k, file: x.name }; out.byName[x.name] = { key: k, file: x.name }; });
      }
      await Promise.all((f.files || []).filter(function (x) { return /\.(note|week)\.json$/i.test(x.name); }).map(async function (x) {
        try {
          var d = JSON.parse(await (await fetch(H.ui.fileUrl(f, x.name), { cache: "no-store" })).text());
          [].concat(d).forEach(function (n, i) { if (n && n.title) out.rec[(n.date || "") + "|" + String(n.title).trim()] = { key: k, file: x.name, rec: { id: n.id, i: Array.isArray(d) ? i : null, title: n.title } }; });
        } catch (e) { }
      }));
      if (depth < 3) await Promise.all((f.folders || []).map(function (d) { return walk(d.key, depth + 1).catch(function () { }); }));
    }
    await walk(key, 0);
    return out;
  }
  // Rows the views draw: a notes-board row (date + bold title), a folder-list row (sub-folder or file link).
  function findItems(main, ix) {
    var hits = [];
    main.querySelectorAll(".cursor-pointer, a[target=_blank]").forEach(function (el) {
      var t = null, title = el.querySelector(".font-bold"), date = el.querySelector("span.font-mono");
      if (el.dataset && el.dataset.hubFile) t = ix.byName[el.dataset.hubFile]; // a view that names its row's file
      else if (title && date) t = ix.rec[date.textContent.trim() + "|" + title.textContent.trim()];
      else if (el.tagName === "A") { var name = (el.childNodes[1] && el.childNodes[1].textContent || el.textContent).trim(); t = ix.file[name]; }
      else if (ix.sub[el.textContent.trim()] != null) t = { key: ix.sub[el.textContent.trim()] };
      if (t) hits.push({ el: el, t: t });
    });
    return hits;
  }

  /* ---------- edit icons + overlay over the content area ---------- */
  function Editor() {
    var r = useState(null), role = r[0], setRole = r[1];
    var o = useState(sessionStorage.getItem(KEY) === "1"), open = o[0], setOpen = o[1];
    var tg = useState(null), target = tg[0], setTarget = tg[1];
    var rc = useState(null), rect = rc[0], setRect = rc[1];
    var it = useState([]), items = it[0], setItems = it[1];
    var page = H.useStore(function (s) { return s.node; }) || "";
    var ixRef = useRef(null), saved = useRef(false);
    var allowed = role === "owner" || role === "editor";
    useEffect(function () { DB.role().then(setRole); }, []);
    useEffect(function () { // which file each item on this page comes from
      ixRef.current = null; if (!allowed) return;
      var live = true; itemIndex(page).then(function (ix) { if (live) ixRef.current = ix; }).catch(function () { });
      return function () { live = false; };
    }, [page, allowed]);
    useEffect(function () { // follow the content area (<main>) and the items in it
      if (!allowed) return;
      function place() {
        var m = document.querySelector("#root main"); if (!m) { setRect(null); return; }
        var b = m.getBoundingClientRect();
        setRect(function (p) { return p && p.top === b.top && p.left === b.left && p.width === b.width && p.height === b.height ? p : { top: b.top, left: b.left, width: b.width, height: b.height }; });
        var found = ixRef.current ? findItems(m, ixRef.current).map(function (h) { var e = h.el.getBoundingClientRect(); return { t: h.t, top: e.top, right: e.right, h: e.height }; }).filter(function (x) { return x.top >= b.top + 40 && x.top + 14 <= b.top + b.height; }) : [];
        setItems(function (p) { return JSON.stringify(p) === JSON.stringify(found) ? p : found; });
      }
      place(); var t = setInterval(place, 250); window.addEventListener("resize", place); document.addEventListener("scroll", place, true);
      return function () { clearInterval(t); window.removeEventListener("resize", place); document.removeEventListener("scroll", place, true); };
    }, [allowed]);
    if (!allowed || !rect) return null;
    function show(next, t) {
      if (next) sessionStorage.setItem(KEY, "1"); else sessionStorage.removeItem(KEY);
      setTarget(t || null); setOpen(next);
      if (!next && saved.current) location.reload(); // show the saved versions rendered
    }
    return html`<div>
      ${!open && html`<button onClick=${function () { show(true); }} title="Edit this page's files"
        className="fixed z-40 inline-flex h-7 w-7 items-center justify-center rounded-md border border-border-2 bg-card text-muted hover:border-gold hover:text-gold"
        style=${{ top: rect.top + 10, left: rect.left + rect.width - 46 }}><${I.Pencil} size=${14} /></button>`}
      ${!open && items.map(function (x, i) { return html`<button key=${i} onClick=${function (e) { e.stopPropagation(); show(true, x.t); }} title=${"Edit " + (x.t.file || "this folder")}
        className="fixed z-30 inline-flex h-4 w-4 items-center justify-center rounded text-dim opacity-50 hover:bg-card-2 hover:text-gold hover:opacity-100"
        style=${{ top: x.top + 2, left: x.right - 20 }}><${I.Pencil} size=${10} /></button>`; })}
      ${open && html`<div className="fixed z-40 bg-background" style=${{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}>${target && target.rec
        ? html`<${RecordPanel} target=${target} onClose=${function () { show(false); }} onSaved=${function () { saved.current = true; }} />`
        : html`<${Panel} target=${target} onTarget=${setTarget} onClose=${function () { show(false); }} onSaved=${function () { saved.current = true; }} />`}</div>`}
    </div>`;
  }

  var host = document.createElement("div"); host.id = "hub-editor"; document.body.appendChild(host);
  ReactDOM.createRoot(host).render(html`<${Editor} />`);
})();
