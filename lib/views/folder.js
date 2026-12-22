/* CDM Hub view: folder */
(function () {
  const { html, cn, I, Badge, Table, Select, Input, Button, Card, CardHeader, Markdown, Cell, Block, useState, useEffect, useMemo, join, label, collect, readAll, useStore, fileUrl } = CDMHub.ui;
  // Link a visitor can open: a Drive file opens in Drive; a plain file opens directly.
  const openUrl = (f, name) => { if (f.drive) { const hit = (f.listing || []).find(x => x.name === name); return hit ? "https://drive.google.com/file/d/" + hit.id + "/view" : "#"; } return fileUrl(f, name); };
  const FileList = ({ f }) => html`<div className="overflow-hidden rounded-lg border border-border bg-card">
    ${f.folders.map(d => html`<div key=${d.path} className="flex cursor-pointer items-center gap-3 border-t border-border px-4 py-2.5 text-[13px] first:border-t-0 hover:bg-card-2" onClick=${() => useStore.getState().setNode(d.path)}><${I.Folder} size=${15} className="text-gold" />${d.label}</div>`)}
    ${f.files.filter(x => x.name !== "index.json").map(x => html`<a key=${x.name} href=${openUrl(f, x.name)} target="_blank" rel="noopener" className="flex items-center gap-3 border-t border-border px-4 py-2.5 text-[13px] text-muted first:border-t-0 hover:bg-card-2 hover:text-foreground"><${I.File} size=${15} />${x.title || x.name}${x.date && html`<span className="ml-auto font-mono text-[11px] text-dim">${x.date}</span>`}</a>`)}
    ${!f.folders.length && !f.files.filter(x => x.name !== "index.json").length && html`<div className="p-6 text-center text-[13px] text-dim">Empty folder.</div>`}</div>`;
  CDMHub.registerView("folder", ({ f }) => html`<div className="mt-4"><${FileList} f=${f} /></div>`);
})();
