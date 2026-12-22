/* CDM Hub view: page — renders the folder's markdown files as a document. Owns its own styling. */
(function () {
  const { html, Markdown } = CDMHub.ui;
  // Styles for rendered markdown (headings, lists, tables, rules). Injected once, by the view, so no host page needs to carry them.
  if (!document.getElementById("cdmhub-page-css")) {
    const css = `
.prose-hub h1,.prose-hub h2,.prose-hub h3{font-weight:700;margin:1em 0 .4em;color:#E6EDF3}.prose-hub h2{font-size:15px}.prose-hub h3{font-size:14px}
.prose-hub p,.prose-hub li{color:#8B949E;font-size:13px;line-height:1.5}.prose-hub p strong{color:#E6EDF3}
.prose-hub ul{padding-left:1.2em;list-style:disc}.prose-hub ol{padding-left:1.4em;list-style:decimal}.prose-hub a{color:#E3B341}
.prose-hub hr{border:0;border-top:1px solid #262D36;margin:18px 0}.prose-hub em{color:#5C6673}
.prose-hub code{font-family:"JetBrains Mono",monospace;font-size:12px;background:#1C232C;padding:1px 5px;border-radius:4px}
.prose-hub table{width:100%;border-collapse:collapse;font-size:13px;margin:6px 0 14px;border:1px solid #262D36;border-radius:10px;overflow:hidden}
.prose-hub thead th{background:#1C232C;color:#8B949E;text-align:left;font-weight:600;padding:8px 12px}
.prose-hub tbody td{padding:8px 12px;border-top:1px solid #262D36;vertical-align:top;color:#c9d1d9}
.prose-hub tbody tr:hover{background:rgba(28,35,44,.6)}.prose-hub tbody td:first-child{color:#E6EDF3}
.prose-hub tbody td:nth-child(3),.prose-hub tbody td:nth-child(4){white-space:nowrap;color:#8B949E}
.prose-hub table th:empty{display:none}`;
    const s = document.createElement("style"); s.id = "cdmhub-page-css"; s.textContent = css; document.head.appendChild(s);
  }
  CDMHub.registerView("page", ({ f, data }) => html`<div>${f.files.filter(x => x.type === "markdown" || x.type === "page").map(x => html`<div key=${x.name} className="mb-4"><${Markdown} src=${(data && data[x.name]) || ""} /></div>`)}</div>`);
})();
