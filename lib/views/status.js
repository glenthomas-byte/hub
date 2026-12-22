/* CDM Hub view: status */
(function () {
  const { html, cn, I, Badge, Table, Select, Input, Button, Card, CardHeader, Markdown, Cell, Block, useState, useEffect, useMemo, join, label, collect, readAll, useStore } = CDMHub.ui;
  /* ---------- weekly status from data ---------- */
  const Weeks = ({ b, data }) => { const weeks = data[b.src] || []; const [i, setI] = useState(0); const w = weeks[i]; if (!w) return html`<p className="text-[13px] text-muted">No status posted yet.</p>`;
    return html`<div>
      <div className="mb-4 flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-[12px] text-muted">Week <${Select} value=${i} onChange=${e => setI(Number(e.target.value))} options=${weeks.map((x, k) => ({ value: k, label: x.week }))} /></label>
        ${w.posted && html`<${Badge} tone="green">Posted ${w.posted}</${Badge}>`}${(w.links || []).map(l => html`<a key=${l.text} href=${l.href} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-[12px] text-muted hover:text-gold">${l.text} <${I.ExternalLink} size=${12} /></a>`)}</div>
      ${(w.sections || []).map((s, k) => html`<div key=${k}><h2 className=${cn("mb-2 text-[15px] font-bold", k > 0 && "mt-6")}>${s.title}</h2><${Table} head=${s.head} rows=${s.rows} /></div>`)}
      ${w.cards && html`<div className="mt-6"><${Block} b=${{ type: "cards", cols: 2, items: w.cards }} data=${data} folder=${null} /></div>`}</div>`; };

  CDMHub.registerView("status", {
    load: async (f, path) => { const items = await collect(path, "week", true); return { weeks: (await readAll(items)).filter(Boolean).flat().sort((a, b) => (b.week || "").localeCompare(a.week || "")) }; },
    render: ({ data }) => html`<${Weeks} b=${{ src: "weeks" }} data=${data} />` });
})();
