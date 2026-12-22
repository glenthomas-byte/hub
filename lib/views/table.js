/* CDM Hub view: table */
(function () {
  const { html, cn, I, Badge, Table, Select, Input, Button, Card, CardHeader, Markdown, Cell, Block, useState, useEffect, useMemo, join, label, collect, readAll, useStore } = CDMHub.ui;
  CDMHub.registerView("table", ({ f, idx, data }) => html`<div>${f.files.filter(x => x.type === "table").map(x => html`<div key=${x.name} className="mb-4">${x.title && html`<h2 className="mb-2 text-[15px] font-bold">${x.title}</h2>`}<${Table} head=${x.head || idx.head || []} rows=${(data && data[x.name]) || []} /></div>`)}</div>`);
})();
