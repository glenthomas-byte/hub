/* CDM Hub view: entries — the folder's markdown files as a summary list (newest first); a row expands to the full
   document. Per file in index.json "files": title, date and summary are optional. Without them the title is the
   file's first heading, the date comes from a leading YYYY-MM-DD in the file name, and the summary is left empty.
   Each row carries data-hub-file so the editor can put an edit icon on it. */
(function () {
  const { html, cn, Markdown, useState } = CDMHub.ui;
  // Markdown styles (.prose-hub) come with the page view; load it once if it isn't loaded yet.
  const me = document.currentScript && document.currentScript.src;
  if (me && !document.getElementById("cdmhub-page-css") && !CDMHub.views.page) { const s = document.createElement("script"); s.src = me.replace(/entries\.js(\?.*)?$/, "page.js$1"); document.head.appendChild(s); }
  const heading = (md) => { const m = /^#{1,3}\s+(.+)$/m.exec(md || ""); return m ? m[1].trim() : null; };
  const dateOf = (x) => x.date || ((/^(\d{4}-\d{2}-\d{2})/.exec(x.name) || [])[1]) || "";
  const Entries = ({ f, data }) => {
    const [open, setOpen] = useState(null);
    const items = f.files.filter(x => x.type === "markdown" || x.type === "page")
      .map(x => ({ x, md: (data && data[x.name]) || "", date: dateOf(x) }))
      .map(e => ({ ...e, title: e.x.title || heading(e.md) || e.x.name.replace(/\.md$/i, "") }))
      .sort((a, b) => b.date.localeCompare(a.date));
    if (!items.length) return html`<div className="rounded-lg border border-border bg-card p-8 text-center text-[13px] text-muted">No entries yet.</div>`;
    return html`<div className="overflow-hidden rounded-lg border border-border bg-card">${items.map(e => html`
      <div key=${e.x.name} data-hub-file=${e.x.name} className=${cn("cursor-pointer border-t border-border px-4 py-3 first:border-t-0 hover:bg-card-2", open === e.x.name && "bg-card-2")} onClick=${() => setOpen(open === e.x.name ? null : e.x.name)}>
        <div className="grid items-center gap-3 md:grid-cols-[100px_1.4fr_2fr_20px]"><span className="font-mono text-[12px] text-muted">${e.date}</span><div className="text-[13px] font-bold">${e.title}</div><div className="truncate text-[12px] text-muted">${e.x.summary || ""}</div><span className="text-right font-mono text-dim">${open === e.x.name ? "−" : "+"}</span></div>
        ${open === e.x.name && html`<div className="mt-3 cursor-auto" onClick=${ev => ev.stopPropagation()}><${Markdown} src=${e.md} /></div>`}
      </div>`)}</div>`;
  };
  CDMHub.registerView("entries", ({ f, data }) => html`<${Entries} f=${f} data=${data} />`);
})();
