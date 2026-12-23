/* CDM Hub view: board */
(function () {
  const { html, cn, I, Badge, Table, Select, Input, Button, Card, CardHeader, Markdown, Cell, Block, useState, useEffect, useMemo, join, label, collect, readAll, useStore } = CDMHub.ui;
  // Markdown styles (.prose-hub) come with the page view; load it once if it isn't loaded yet.
  const me = document.currentScript && document.currentScript.src;
  if (me && !document.getElementById("cdmhub-page-css") && !CDMHub.views.page) { const s = document.createElement("script"); s.src = me.replace(/board\.js(\?.*)?$/, "page.js$1"); document.head.appendChild(s); }
  // A note's full write-up: the markdown file named in its "notes" field, next to the note file.
  const NoteBody = ({ n }) => { const [md, setMd] = useState(null); const [err, setErr] = useState(null);
    useEffect(() => { let live = true; setMd(null); setErr(null); CDMHub.ui.fetchText(new URL(n.notes, n._src).href).then(t => live && setMd(t), e => live && setErr(String(e.message || e))); return () => { live = false; }; }, [n.notes, n._src]);
    return err ? html`<p className="text-[12px] text-red">${err}</p>` : md == null ? html`<p className="text-[12px] text-muted">Loading…</p>` : html`<${Markdown} src=${md} />`; };
  /* ---------- notes board ---------- */
  const qOf = d => { const [y, m] = d.split("-").map(Number); return `${y} Q${Math.ceil(m / 3)}`; };
  const nowQ = (() => { const n = new Date(); return `${n.getFullYear()} Q${Math.ceil((n.getMonth() + 1) / 3)}`; })();
  const NotesBoard = ({ data, initiative: fixed }) => { const notes = data.notes || [];
    const [q, setQ] = useState(nowQ); const [ini, setIni] = useState("All"); const [s, setS] = useState(""); const [page, setPage] = useState(1); const [open, setOpen] = useState(null); const PAGE = 10; const eff = fixed || ini;
    const quarters = useMemo(() => { const qs = [...new Set(notes.map(n => qOf(n.date)))].sort().reverse(); if (!qs.includes(nowQ)) qs.unshift(nowQ); return qs; }, [notes]);
    const base = notes.filter(n => !q || qOf(n.date) === q); const counts = {}; base.forEach(n => { counts[n.initiative] = (counts[n.initiative] || 0) + 1; });
    const rows = base.filter(n => (eff === "All" || n.initiative === eff) && (!s || [n.title, n.people, n.decisions, n.initiative].join(" ").toLowerCase().includes(s.toLowerCase()))).sort((a, b) => b.date.localeCompare(a.date));
    const pages = Math.max(1, Math.ceil(rows.length / PAGE)); const p = Math.min(page, pages); const slice = rows.slice((p - 1) * PAGE, p * PAGE);
    return html`<div>
      <div className="mb-3 flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-[12px] text-muted">Quarter <${Select} value=${q} onChange=${e => { setQ(e.target.value); setPage(1); }} options=${[...quarters.map(x => ({ value: x, label: x })), { value: "", label: "All quarters" }]} /></label>
        <div className="w-64"><${Input} type="search" placeholder="person, meeting, decision…" value=${s} onInput=${e => { setS(e.target.value); setPage(1); }} /></div></div>
      ${!fixed && html`<div className="mb-3 flex flex-wrap gap-1.5">${["All", ...Object.keys(counts).sort()].map(n => html`<button key=${n} onClick=${() => { setIni(n); setPage(1); }} className=${cn("rounded-full border px-3 py-1 text-[12px]", ini === n ? "border-gold bg-gold font-bold text-background" : "border-border-2 bg-card text-muted hover:border-gold hover:text-foreground")}>${n} <span className="font-mono opacity-70">${n === "All" ? base.length : counts[n]}</span></button>`)}</div>`}
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        ${rows.length === 0 && html`<div className="p-8 text-center text-[13px] text-muted">No notes match.</div>`}
        ${slice.map(n => html`<div key=${n.id} className=${cn("cursor-pointer border-t border-border px-4 py-3 first:border-t-0 hover:bg-card-2", open === n.id && "bg-card-2")} onClick=${() => setOpen(open === n.id ? null : n.id)}>
          <div className="grid items-center gap-3 md:grid-cols-[100px_1.6fr_150px_1.1fr_1.6fr_20px]"><span className="font-mono text-[12px] text-muted">${n.date}</span><div><div className="text-[13px] font-bold">${n.title}</div><div className="text-[12px] text-muted">${n.kind}</div></div><div><${Badge}>${n.initiative}</${Badge}></div><div className="text-[12px] text-muted">${n.people}</div><div className="truncate text-[12px] text-muted">${n.summary}</div><span className="text-right font-mono text-dim">${open === n.id ? "−" : "+"}</span></div>
          ${open === n.id && html`<div className="mt-3 cursor-auto text-[13px]" onClick=${e => n.notes && e.stopPropagation()}>${n.internal && html`<${Badge} tone="amber" className="mb-2">internal only</${Badge}>`}${n.notes && n._src ? html`<div className="max-w-4xl"><${NoteBody} n=${n} /></div>` : html`<p className="mb-2 max-w-3xl">${n.decisions}</p>`}
            <div className="flex gap-4 text-[12px]">${[["drive", "Full note in Drive"], ["analysis", "Analysis"], ["granola", "Granola"]].map(([k, t]) => n[k] && html`<a key=${k} className="text-green hover:underline" href=${n[k]} target="_blank" rel="noopener" onClick=${e => e.stopPropagation()}>${t}</a>`)}</div></div>`}</div>`)}</div>
      <div className="mt-3 flex items-center justify-between font-mono text-[12px] text-muted"><span>${rows.length ? (p - 1) * PAGE + 1 : 0}–${Math.min(rows.length, p * PAGE)} of ${rows.length}</span>
        <div className="flex gap-1"><${Button} variant="outline" disabled=${p <= 1} onClick=${() => setPage(p - 1)}>‹</${Button}>${Array.from({ length: pages }, (_, i) => html`<${Button} key=${i} variant=${i + 1 === p ? "default" : "outline"} onClick=${() => setPage(i + 1)}>${i + 1}</${Button}>`)}<${Button} variant="outline" disabled=${p >= pages} onClick=${() => setPage(p + 1)}>›</${Button}></div></div></div>`; };

  CDMHub.registerView("board", {
    load: async (f, path) => { const items = await collect(path, "note", true); return { notes: (await readAll(items)).flatMap((d, i) => d ? [].concat(d).map(n => ({ ...n, _src: items[i].url })) : []) }; },
    render: ({ data, idx }) => html`<${NotesBoard} data=${data} initiative=${idx.initiative} />` });
})();
