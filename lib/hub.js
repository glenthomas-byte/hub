/* CDM Hub core v1.5 (views load on demand from ./views/<view>.js) — content-free. Renders a hub from a folder tree: each folder has an index.json with a view type.
   Usage: CDMHub.mount("#root", "https://host/<content>/index.json")  (root file: header, tabs[], tree[]; each entry {name,url}; every url resolves against the file that contains it)
   Requires globals: React, ReactDOM, htm, (optional) zustand, LucideReact, marked. */
(function (global) {
  "use strict";
  const { useState, useEffect, useRef, useMemo } = React;
  const html = htm.bind(React.createElement);
  const create = (global.zustand && global.zustand.create) || ((init) => { let s; const subs = new Set(); const set = (p) => { const n = typeof p === "function" ? p(s) : p; s = { ...s, ...n }; subs.forEach(f => f()); }; s = init(set, () => s); const use = (sel = x => x) => { const [, r] = React.useReducer(x => x + 1, 0); React.useEffect(() => { subs.add(r); return () => subs.delete(r); }, []); return sel(s); }; use.getState = () => s; use.setState = set; use.subscribe = (fn) => { const w = () => fn(s); subs.add(w); return () => subs.delete(w); }; return use; });
  const RAW = global.LucideReact || global.lucideReact || {};
  const Fallback = (p) => React.createElement("span", { style: { display: "inline-block", width: p.size || 14, height: p.size || 14 } });
  const I = new Proxy(RAW, { get: (t, k) => t[k] || Fallback });
  const cn = (...a) => a.filter(Boolean).join(" ");

  /* ---------- primitives ---------- */
  const Button = ({ variant = "default", className, ...p }) => html`<button className=${cn("inline-flex h-8 items-center gap-2 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none",
    variant === "default" && "bg-gold text-background hover:bg-gold/90", variant === "outline" && "border border-border-2 bg-card text-foreground hover:border-gold", variant === "ghost" && "text-muted hover:text-foreground hover:bg-card-2", className)} ...${p} />`;
  const TONES = { green: "border-green/40 text-green bg-green/10", amber: "border-amber/40 text-amber bg-amber/10", red: "border-red/40 text-red bg-red/10", gold: "border-gold/40 text-gold bg-gold/10", purple: "border-purple/40 text-purple bg-purple/10", neutral: "border-border-2 text-muted bg-card-2" };
  const Badge = ({ tone = "neutral", className, children }) => html`<span className=${cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide", TONES[tone] || TONES.neutral, className)}>${children}</span>`;
  const Card = ({ className, children }) => html`<div className=${cn("rounded-lg border border-border bg-card", className)}>${children}</div>`;
  const CardHeader = ({ title, icon, right }) => html`<div className="flex items-center gap-2 border-b border-border px-4 py-3">${icon && html`<${I[icon] || I.Circle} size=${16} className="text-gold" />`}<h3 className="text-sm font-bold">${title}</h3><div className="ml-auto">${right}</div></div>`;
  const Input = (p) => html`<input className="h-8 w-full rounded-md border border-border-2 bg-card px-3 text-[13px] text-foreground placeholder:text-dim focus:border-gold focus:outline-none" ...${p} />`;
  const Select = ({ options, ...p }) => html`<select className="h-8 rounded-md border border-border-2 bg-card px-2 font-mono text-[12px] text-foreground focus:border-gold focus:outline-none" ...${p}>${options.map(o => html`<option key=${o.value} value=${o.value}>${o.label}</option>`)}</select>`;

  /* Cell renderer: strings, or objects {badge,tone}|{owner}|{link,text}|{mono}|{b,tone}|{html}|arrays */
  const Cell = ({ v }) => {
    if (v == null) return null;
    if (Array.isArray(v)) return html`<span>${v.map((x, i) => html`<${React.Fragment} key=${i}><${Cell} v=${x} />${i < v.length - 1 ? " " : ""}</${React.Fragment}>`)}</span>`;
    if (typeof v !== "object") return html`<span>${String(v)}</span>`;
    if (v.badge != null) return html`<${Badge} tone=${v.tone}>${v.badge}</${Badge}>`;
    if (v.owner != null) return html`<b className=${v.owner === "TBD" ? "text-amber" : "text-gold"}>${v.owner}</b>`;
    if (v.link) return html`<a className="text-gold hover:underline" href=${v.link} target="_blank" rel="noopener">${v.text || v.link}</a>`;
    if (v.mono != null) return html`<span className="font-mono text-[12px] text-muted">${v.mono}</span>`;
    if (v.b != null) return html`<b className=${"text-" + (v.tone || "foreground")}>${v.b}</b>`;
    if (v.muted != null) return html`<span className="text-muted">${v.muted}</span>`;
    if (v.md != null) return html`<${Markdown} src=${v.md} inline=${true} />`;
    return html`<span>${JSON.stringify(v)}</span>`;
  };
  const Table = ({ head, rows }) => html`<div className="overflow-x-auto rounded-lg border border-border"><table className="w-full text-[13px] [&_td]:align-top [&_th]:align-top"><thead><tr className="bg-card-2 text-left text-muted">${head.map(h => html`<th key=${h} className="px-3 py-2 font-semibold">${h}</th>`)}</tr></thead><tbody>${rows.map((r, i) => html`<tr key=${i} className="border-t border-border hover:bg-card-2/60">${r.map((c, j) => html`<td key=${j} className="px-3 py-2"><${Cell} v=${c} /></td>`)}</tr>`)}</tbody></table></div>`;
  const Markdown = ({ src, inline }) => { const h = useMemo(() => (global.marked ? (inline ? marked.parseInline(src || "") : marked.parse(src || "")) : src), [src]); return inline ? html`<span dangerouslySetInnerHTML=${{ __html: h }} />` : html`<div className="prose-hub" dangerouslySetInnerHTML=${{ __html: h }} />`; };

  /* ---------- store ---------- */
  const useStore = create((set) => ({ cfg: null, root: "", tab: null, node: null, folders: {}, expanded: {}, split: 280, auth: null,
    setTab: (tab) => set({ tab, node: tab }), setNode: (node) => set({ node }),
    toggle: (id) => set(s => ({ expanded: { ...s.expanded, [id]: !s.expanded[id] } })),
    setSplit: (split) => set({ split: Math.max(200, Math.min(520, split)) }),
    putFolder: (path, f) => set(s => ({ folders: { ...s.folders, [path]: f } })) }));

  /* ---------- sources: every node has its own source, a plain URL base or a Drive folder id ----------
     Node keys are logical paths ("02 Notes/Project A/"); the root key is "". Deep links and crumbs use keys, never URLs. */
  const join = (a, b) => (a.endsWith("/") ? a : a + "/") + b.replace(/^\//, "");
  const GAPI = "https://www.googleapis.com/drive/v3/";
  const isDriveUrl = (u) => /^https:\/\/www\.googleapis\.com\//.test(u);
  /* Google sign-in (only used when a node points at Drive). Needs window.HUB_GOOGLE_CLIENT_ID set by the page. */
  let gToken = null, gClient = null;
  function loadGIS() { return new Promise((res, rej) => { if (global.google && google.accounts) return res(); const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.onload = res; s.onerror = () => rej(new Error("Could not load Google sign-in")); document.head.appendChild(s); }); }
  async function signIn(interactive) { // resolves with a token; rejects if sign-in needs a click and interactive is false
    const id = global.HUB_GOOGLE_CLIENT_ID; if (!id) throw new Error("Google sign-in is not configured (HUB_GOOGLE_CLIENT_ID).");
    await loadGIS();
    return new Promise((res, rej) => { gClient = gClient || google.accounts.oauth2.initTokenClient({ client_id: id, scope: "https://www.googleapis.com/auth/drive.readonly", callback: () => {} });
      gClient.callback = (r) => { if (r && r.access_token) { gToken = r.access_token; useStore.setState({ auth: "ok" }); res(gToken); } else rej(new Error("Google sign-in failed")); };
      gClient.error_callback = (e) => rej(new Error("Google sign-in: " + (e && e.type || "cancelled")));
      try { gClient.requestAccessToken({ prompt: interactive ? "" : "none" }); } catch (e) { rej(e); } });
  }
  async function authFetch(u) {
    if (!isDriveUrl(u)) return fetch(u, { cache: "no-cache" });
    if (!gToken) { try { await signIn(false); } catch (e) { useStore.setState({ auth: "needed" }); throw e; } }
    let r = await fetch(u, { headers: { Authorization: "Bearer " + gToken } });
    if (r.status === 401) { gToken = null; useStore.setState({ auth: "needed" }); throw new Error("Google sign-in expired"); }
    return r;
  }
  async function fetchJSON(u) { const r = await authFetch(u); if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }
  async function fetchText(u) { const r = await authFetch(u); if (!r.ok) throw new Error(u + " " + r.status); return r.text(); }
  const driveFileUrl = (id) => GAPI + "files/" + id + "?alt=media";
  const driveListCache = {};
  function driveList(folderId) { // [{id,name,mimeType,modifiedTime}] of a Drive folder, cached
    if (!driveListCache[folderId]) driveListCache[folderId] = (async () => { let out = [], tok = ""; do { const r = await fetchJSON(GAPI + "files?q=" + encodeURIComponent("'" + folderId + "' in parents and trashed=false") + "&fields=nextPageToken,files(id,name,mimeType,modifiedTime)&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true" + (tok ? "&pageToken=" + tok : "")); out = out.concat(r.files || []); tok = r.nextPageToken; } while (tok); return out; })().catch(e => { delete driveListCache[folderId]; throw e; });
    return driveListCache[folderId];
  }
  const isFolderMime = (m) => m === "application/vnd.google-apps.folder";

  /* ---------- nodes: key = logical path from names ("Notes/Project A/"); src = absolute URL of the node's index.json, or a Drive folder id ---------- */
  const nodes = {};
  const label = (key) => decodeURIComponent(key.replace(/\/$/, "").split("/").pop() || "").replace(/^\d+[\s_-]+/, "");
  const parentKey = (key) => { const s = key.replace(/\/$/, ""); const i = s.lastIndexOf("/"); return i < 0 ? "" : s.slice(0, i + 1); };
  const resolve = (u, baseUrl) => { try { return new URL(u, baseUrl || location.href).href; } catch (e) { return u; } };
  const dirOf = (u) => u.replace(/[^/]*$/, "");
  // An entry may be "name" | { name, url } | { name, drive } (+ optional title, icon, tree)
  function childNode(parent, x) {
    if (typeof x === "string") x = { name: x };
    const name = (x.name || x.path || x.label || x.title || "").replace(/\/$/, ""); if (!name) return null;
    const key = parent.key + name + "/";
    const n = { key, name, parent: parent.key, label: x.title || x.label || label(key), icon: x.icon, children: x.tree || x.children || x.folders || null, indexUrl: null, drive: null };
    if (x.drive) n.drive = x.drive;
    else if (x.url) n.indexUrl = isDriveUrl(x.url) ? x.url : resolve(/\.json$/i.test(x.url) ? x.url : x.url.replace(/\/?$/, "/index.json"), parent.indexUrl);
    else if (parent.drive) n.driveName = name;
    else if (parent.indexUrl) n.indexUrl = resolve(encodeURIComponent(name) + "/index.json", parent.indexUrl);
    nodes[key] = n; return n;
  }
  async function resolveSource(n) { if (n.indexUrl || n.drive) return; const p = nodes[n.parent]; if (p && p.drive) { const hit = (await driveList(p.drive)).find(f => f.name === n.driveName && isFolderMime(f.mimeType)); if (!hit) throw new Error("Folder '" + n.name + "' not found in Drive"); n.drive = hit.id; } else throw new Error("No source for " + n.key); }

  /* ---------- folder loading (lazy, one index.json per node) ---------- */
  const cache = {};
  async function loadFolder(key) {
    if (cache[key]) return cache[key];
    const p = (async () => {
      if (!nodes[key]) { await loadFolder(parentKey(key)); if (!nodes[key]) throw new Error("Unknown folder " + key); }
      const n = nodes[key]; await resolveSource(n);
      let idx = {}, listing = null;
      if (n.drive) { listing = await driveList(n.drive); const ix = listing.find(f => f.name === "index.json"); try { idx = ix ? await fetchJSON(driveFileUrl(ix.id)) : { missing: true }; } catch (e) { idx = { missing: true }; } }
      else { try { idx = await fetchJSON(n.indexUrl); } catch (e) { idx = { missing: true }; } }
      const declared = n.children || idx.tree || idx.children || idx.folders;
      const kids = (declared || (listing ? listing.filter(f => isFolderMime(f.mimeType)).map(f => ({ name: f.name, drive: f.id })) : [])).map(x => childNode(n, x)).filter(Boolean);
      const files = (idx.files || (listing ? listing.filter(f => !isFolderMime(f.mimeType) && f.name !== "index.json").map(f => ({ name: f.name, type: guessType(f.name), date: (f.modifiedTime || "").slice(0, 10) })) : [])).map(x => typeof x === "string" ? { name: x, type: guessType(x) } : { ...x, type: x.type || x.kind || guessType(x.name) });
      const f = { path: key, key, indexUrl: n.indexUrl, base: n.indexUrl ? dirOf(n.indexUrl) : null, drive: n.drive, listing, view: idx.type || idx.view || "folder", title: idx.title || n.label, icon: idx.icon || n.icon, index: idx, folders: kids.map(c => ({ ...c, path: c.key })), files };
      if (idx.title) n.label = idx.title;
      useStore.getState().putFolder(key, f); return f; })();
    cache[key] = p; p.catch(() => { delete cache[key]; }); return p;
  }
  const guessType = (name) => { const m = name.match(/\.(note|week|table|page)\.json$/i); return m ? m[1].toLowerCase() : (/\.md$/i.test(name) ? "markdown" : null); };
  // URL of a file inside a loaded folder (works for both sources)
  function fileUrl(f, name) { const x = (f.files || []).find(y => y.name === name); if (x && x.url) return isDriveUrl(x.url) ? x.url : resolve(x.url, f.indexUrl); if (f.drive) { const hit = (f.listing || []).find(y => y.name === name); return hit ? driveFileUrl(hit.id) : null; } return resolve(encodeURIComponent(name), f.indexUrl); }
  // Collect files of a given type from a folder and (optionally) its sub-folders.
  async function collect(key, type, recurse) { const f = await loadFolder(key); let out = f.files.filter(x => x.type === type).map(x => ({ ...x, url: fileUrl(f, x.name) })).filter(x => x.url);
    if (recurse) for (const d of f.folders) { try { out = out.concat(await collect(d.key, type, true)); } catch (e) { console.warn(e); } } return out; }
  async function readAll(items) { return Promise.all(items.map(async x => { try { return x.name.endsWith(".json") ? await fetchJSON(x.url) : await fetchText(x.url); } catch (e) { console.warn(e); return null; } })); }
  const useAsync = (fn, deps) => { const [v, setV] = useState(null); useEffect(() => { let ok = true; setV(null); fn().then(r => ok && setV(r)).catch(e => ok && setV({ error: String(e) })); return () => { ok = false; }; }, deps); return v; };

  /* ---------- chrome ---------- */
  const TopNav = ({ cfg }) => html`<header className="flex h-14 items-center gap-4 border-b border-border bg-background px-5">
    <div className="flex h-8 w-8 items-center justify-center rounded-md bg-gold text-background"><${I[cfg.icon || "Activity"]} size=${18} strokeWidth=${2.5} /></div>
    <div className="leading-tight"><div className="text-[15px] font-black tracking-tight"><span className="text-gold">${cfg.brand}</span> ${cfg.title}</div><div className="font-mono text-[11px] text-muted">${cfg.tagline}</div></div>
    <nav className="ml-auto hidden items-center gap-1 md:flex">${(cfg.nav || []).map(n => html`<a key=${n.label} href=${n.href} target="_blank" rel="noopener" className="inline-flex h-8 items-center gap-2 rounded-md px-3 text-[13px] text-muted hover:bg-card-2 hover:text-foreground"><${I[n.icon]} size=${15} />${n.label}</a>`)}</nav>
    ${cfg.badge && html`<${Badge} tone=${cfg.badge.tone}>${cfg.badge.text}</${Badge}>`}</header>`;
  const Tabs = ({ cfg }) => { const { tab, setTab } = useStore(); return html`<div className="flex items-end gap-1 border-b border-border bg-background px-5">${cfg.tabs.map(t => html`<button key=${t.id} onClick=${() => setTab(t.id)} className=${cn("-mb-px inline-flex h-10 items-center gap-2 border-b-2 px-3 text-[13px] font-semibold transition-colors", tab === t.id ? "border-gold text-foreground" : "border-transparent text-muted hover:text-foreground")}><${I[t.icon]} size=${15} />${t.label}</button>`)}</div>`; };
  const TreeNode = ({ d, depth }) => { const { node, setNode, expanded, toggle, folders } = useStore(); const open = !!expanded[d.path]; const f = folders[d.path];
    useEffect(() => { if (open && !f) loadFolder(d.path); }, [open]);
    const kids = f ? f.folders : null; const has = f ? kids.length > 0 : true; const Ic = I[(f && f.icon) || d.icon || "Folder"];
    return html`<div><div className=${cn("flex cursor-pointer items-center gap-1.5 rounded-md py-1.5 pr-2 text-[13px]", node === d.path ? "bg-card-2 text-foreground" : "text-muted hover:bg-card-2/60 hover:text-foreground")} style=${{ paddingLeft: 8 + depth * 14 }} onClick=${() => { const t = (useStore.getState().cfg.tabs.find(x => d.path.startsWith(x.path)) || {}).id; useStore.setState({ node: d.path, tab: t || useStore.getState().tab }); if (!open) toggle(d.path); }}>
      <button className="flex h-4 w-4 items-center justify-center text-dim" onClick=${e => { e.stopPropagation(); toggle(d.path); }}>${has ? html`<${open ? I.ChevronDown : I.ChevronRight} size=${14} />` : null}</button>
      <${Ic} size=${14} className=${node === d.path ? "text-gold" : ""} /><span className="truncate">${(f && f.title) || d.label}</span></div>
      ${open && kids && kids.map(c => html`<${TreeNode} key=${c.path} d=${c} depth=${depth + 1} />`)}</div>`; };
  const Tree = ({ cfg }) => { const { root, tab, expanded } = useStore(); const f = useStore(s => s.folders[root]); useEffect(() => { loadFolder(root); }, [root]);
    // keep the active tab's branch open
    useEffect(() => { if (tab && !expanded[tab]) useStore.getState().toggle(tab); }, [tab]);
    return html`<div className="h-full overflow-auto p-2">
      <div className="mb-2 flex items-center gap-2 px-2 pt-1 font-mono text-[11px] text-dim"><${I.FolderTree} size=${12} /> ${cfg.treeLabel || ""}</div>
      ${f ? f.folders.map(d => html`<${TreeNode} key=${d.path} d=${d} depth=${0} />`) : html`<div className="px-2 text-[12px] text-dim">Loading…</div>`}
      ${cfg.links && html`<div className="my-2 h-px bg-border" /><div className="px-2 font-mono text-[11px] text-dim">LINKS</div>
        ${cfg.links.map(l => html`<a key=${l.label} href=${l.href} target="_blank" rel="noopener" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-muted hover:bg-card-2/60 hover:text-foreground"><${I[l.icon]} size=${14} />${l.label}<${I.ExternalLink} size=${11} className="ml-auto text-dim" /></a>`)}`}</div>`; };

  /* ---------- page shell ---------- */
  const Page = ({ title, crumbs = [], link, children }) => html`<div className="mx-auto max-w-5xl px-6 py-5">
    <div className="mb-1 font-mono text-[11px] text-dim">${crumbs.join(" / ")}</div>
    <div className="mb-4 flex items-center gap-3"><h1 className="text-[22px] font-black">${title}</h1>${link && html`<a href=${link.href} target="_blank" rel="noopener" className="ml-auto inline-flex items-center gap-1 text-[12px] text-gold hover:underline">${link.text} <${I.ExternalLink} size=${12} /></a>`}</div>${children}</div>`;

  /* ---------- block renderer: a page is a list of blocks ---------- */
  const Block = ({ b, data, folder }) => {
    const { setNode } = useStore();
    switch (b.type) {
      case "text": return html`<p className="mb-4 max-w-3xl text-[14px] text-muted"><${Cell} v=${b.value} /></p>`;
      case "markdown": return html`<div className="mb-4"><${Markdown} src=${data[b.src] ?? b.value} /></div>`;
      case "heading": return html`<h2 className="mb-2 mt-6 text-[15px] font-bold">${b.value}</h2>`;
      case "stats": return html`<div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">${b.items.map((s, i) => { const v = s.count ? count(data, s.count) : s.value; return html`<div key=${i} className="rounded-lg border border-border bg-card px-4 py-3"><div className=${cn("font-mono text-2xl font-semibold", s.tone && "text-" + s.tone)}>${v}</div><div className="text-[12px] text-muted">${s.label}</div></div>`; })}</div>`;
      case "cards": return html`<div className=${cn("grid gap-4", "md:grid-cols-" + (b.cols || 3))}>${b.items.map((c, i) => html`<${Card} key=${i}><${CardHeader} title=${c.title} icon=${c.icon} right=${c.goto ? html`<${Button} variant="ghost" onClick=${() => openPath("", c.goto)}>${c.gotoLabel || "Open"}</${Button}>` : c.badge ? html`<${Badge} tone=${c.badge.tone}>${c.badge.text}</${Badge}>` : null} />
        ${c.items ? html`<${c.ordered ? "ol" : "ul"} className=${cn("space-y-1.5 p-4 text-[13px] text-muted", c.ordered && "list-decimal pl-8")}>${c.items.map((x, j) => html`<li key=${j}><${Cell} v=${x} /></li>`)}</${c.ordered ? "ol" : "ul"}>` : html`<div className="p-4 text-[13px] text-muted"><${Cell} v=${c.body} /></div>`}</${Card}>`)}</div>`;
      case "table": { const rows = b.src ? (data[b.src] || []) : b.rows; return html`<${Table} head=${b.head} rows=${rows} />`; }
      default: return null;
    }
  };
  const count = (data, spec) => { const arr = data[spec.src] || []; if (!spec.where) return arr.length; return arr.filter(x => spec.where === "last7" ? x.date >= daysAgo(7) : true).length; };
  const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };


  /* ---------- view registry: each display type is its own file in ./views/ ---------- */
  const VERSION = "1.5.0"; const views = {}; const loading = {};
  const LIB_BASE = (() => { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, "") : ""; })();
  function registerView(name, def) { views[name] = typeof def === "function" ? { render: def } : def; }
  function loadView(name) {
    if (views[name]) return Promise.resolve(views[name]);
    if (loading[name]) return loading[name];
    loading[name] = new Promise((res, rej) => { const s = document.createElement("script"); s.src = LIB_BASE + "views/" + name + ".js?v=" + VERSION; s.onload = () => views[name] ? res(views[name]) : rej(new Error("view '" + name + "' did not register")); s.onerror = () => rej(new Error("no view file for '" + name + "'")); document.head.appendChild(s); });
    return loading[name];
  }
  // helpers handed to view files
  const ui = { html, cn, I, Button, Badge, Card, CardHeader, Input, Select, Table, Markdown, Cell, Block, useState, useEffect, useRef, useMemo, join, label, collect, readAll, fetchJSON, fetchText, fileUrl, useStore, signIn };

  /* ---------- folder view: resolves the folder's view type and renders it ---------- */
  const SignIn = () => html`<div className="p-6"><p className="mb-3 text-[13px] text-muted">This content is read from Google Drive. Sign in with your Google account to view it.</p><${Button} onClick=${() => signIn(true).then(() => { for (const k in cache) delete cache[k]; useStore.setState({ folders: {}, auth: "ok" }); }).catch(e => useStore.setState({ authError: String(e.message || e) }))}>Sign in with Google</${Button}>${useStore.getState().authError && html`<p className="mt-3 text-[12px] text-red">${useStore.getState().authError}</p>`}</div>`;
  const FolderView = ({ path }) => { const { cfg, auth } = useStore(); const f = useStore(s => s.folders[path]); const [lerr, setLerr] = useState(null); useEffect(() => { setLerr(null); loadFolder(path).catch(e => setLerr(String(e.message || e))); }, [path, auth]);
    if (!f && auth === "needed") return html`<${SignIn} />`;
    if (!f && lerr) return html`<div className="p-6 font-mono text-[12px] text-red">${lerr}</div>`;
    const [view, setView] = useState(null); const [verr, setVerr] = useState(null);
    useEffect(() => { if (!f) return; setView(null); setVerr(null); loadView(f.view).then(setView).catch(e => setVerr(String(e.message || e))); }, [f]);
    const data = useAsync(async () => { if (!f || !view) return null; const d = view.load ? await view.load(f, path, ui) : {}; for (const x of f.files) if (x.type === "table" || x.type === "markdown" || x.type === "page") { const r = await readAll([{ ...x, url: fileUrl(f, x.name) }]); d[x.name] = r[0]; } return d; }, [f, view, path]);
    if (!f) return html`<div className="p-6 font-mono text-[12px] text-muted">Loading…</div>`;
    const crumbs = path.split("/").filter(Boolean).map(s => label(s + "/")); const idx = f.index;
    return html`<${Page} title=${f.title} crumbs=${[cfg.brand, ...crumbs]} link=${idx.link}>
      ${idx.missing && html`<p className="mb-3 text-[12px] text-amber">No index.json in this folder; showing contents only.</p>`}
      ${verr && html`<p className="mb-3 text-[12px] text-red">${verr}</p>`}
      ${(idx.blocks || []).map((b, i) => html`<${Block} key=${i} b=${b} data=${data || {}} folder=${f} />`)}
      ${view ? (data ? view.render({ f, path, idx, data, ui }) : html`<div className="font-mono text-[12px] text-muted">Loading…</div>`) : null}
    </${Page}>`; };
  const Split = ({ rootPath }) => { const { cfg, node, split, setSplit } = useStore(); const [drag, setDrag] = useState(false); const ref = useRef();
    useEffect(() => { if (!drag) return; const mv = e => setSplit(e.clientX - ref.current.getBoundingClientRect().left); const up = () => setDrag(false); window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up); return () => { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); }; }, [drag]);
    return html`<div ref=${ref} className="flex h-full min-h-0"><aside className="hidden h-full shrink-0 border-r border-border bg-background md:block" style=${{ width: split }}><${Tree} cfg=${cfg} /></aside><div className=${cn("hub-splitter hidden w-1 shrink-0 bg-border md:block", drag && "active")} onMouseDown=${() => setDrag(true)} /><main className="h-full min-w-0 flex-1 overflow-auto bg-background"><${FolderView} path=${node || rootPath} /></main></div>`; };
  const App = () => { const { cfg, tab } = useStore(); if (!cfg) return html`<div className="p-6 font-mono text-[12px] text-muted">Loading…</div>`; const t = cfg.tabs.find(x => x.id === tab) || cfg.tabs[0];
    return html`<div className="flex h-full flex-col"><${TopNav} cfg=${cfg} /><${Tabs} cfg=${cfg} /><div className="min-h-0 flex-1">${t.tree !== false ? html`<${Split} rootPath=${t.path} />` : html`<main className="h-full overflow-auto"><${FolderView} path=${t.path} /></main>`}</div></div>`; };

  /* ---------- deep links: #/<folder path relative to root>, written with replaceState (no history entries) ---------- */
  const rel = (key) => decodeURIComponent(key).replace(/\/$/, "");
  function writeHash(key) { const h = "#/" + rel(key); if (location.hash !== h) history.replaceState(null, "", h); if (global.parent && global.parent !== global) { try { global.parent.postMessage({ hubHash: h }, "*"); } catch (e) {} } }
  function openPath(root, p) { // p like "02 Notes/Project A"; expands ancestors, selects tab and node
    const segs = p.split("/").filter(Boolean); if (!segs.length) return;
    let cur = ""; const st = useStore.getState(); const exp = { ...st.expanded };
    for (const s of segs) { cur = cur + s + "/"; exp[cur] = true; }
    const tab = (st.cfg.tabs.find(t => cur.startsWith(t.path)) || {}).id;
    useStore.setState({ expanded: exp, node: cur, tab: tab || st.tab });
  }
  let lastNode = null;
  useStore.subscribe && useStore.subscribe((s) => { if (s.node && s.node !== lastNode) { lastNode = s.node; writeHash(s.node); } });

  /* ---------- boot ---------- */
  async function mount(sel, rootUrl) {
    const el = document.querySelector(sel);
    try {
      // rootUrl: URL of the root index.json (absolute or relative to the page), a folder URL, or "drive:<folderId>"
      const root = { key: "", name: "", label: "", indexUrl: null, drive: null, children: null, parent: null };
      if (/^drive:/.test(rootUrl)) root.drive = rootUrl.slice(6); else root.indexUrl = resolve(/\.json$/i.test(rootUrl) ? rootUrl : rootUrl.replace(/\/?$/, "/index.json"));
      nodes[""] = root;
      const rf = await loadFolder(""); const idx = rf.index;
      // tabs: a separate list in the root file; each is name + url. Falls back to the tree's top level.
      const tabs = (idx.tabs || rf.folders.map(d => ({ name: d.name, url: d.indexUrl, drive: d.drive, icon: d.icon }))).map(t => { const n = nodes[(t.name || "").replace(/\/$/, "") + "/"] || childNode(root, t); return { id: n.key, path: n.key, label: t.label || t.title || n.label, icon: t.icon || n.icon, tree: t.tree }; });
      const cfg = { brand: idx.brand || "", title: idx.title || "", tagline: idx.tagline || "", icon: idx.icon, badge: idx.badge, nav: idx.nav || [], links: idx.links, treeLabel: idx.treeLabel || "", tabs };
      const hp = decodeURIComponent(location.hash.replace(/^#\/?/, "")); // read BEFORE the first setState, which writes the hash
      useStore.setState({ cfg, root: "", tab: tabs[0] && tabs[0].id, node: tabs[0] && tabs[0].path });
      if (hp) openPath("", hp);
      window.addEventListener("hashchange", () => { const p = decodeURIComponent(location.hash.replace(/^#\/?/, "")); if (p && "#/" + p !== "#/" + rel(useStore.getState().node || "")) openPath("", p); });
      ReactDOM.createRoot(el).render(html`<${App} />`);
    } catch (e) { if (useStore.getState().auth === "needed") { ReactDOM.createRoot(el).render(html`<${SignIn} />`); return; } el.innerHTML = '<pre style="color:#FF5252;padding:20px;font-family:monospace">' + String(e && e.stack || e) + "</pre>"; }
  }
  global.CDMHub = { mount, version: "1.5.0", useStore, loadFolder, registerView, views, ui };
})(window);
