# hub

A small, content-free JavaScript library that renders a dark-themed "hub" website (header, tabs, folder tree,
dashboards, tables, notes boards, Markdown pages) from a tree of `index.json` files hosted anywhere.

This repository holds only the UI: library, views, theme and a template page. **No content lives here.**
A deployment supplies its own `index.html` that points at its own root `index.json`.

```
index.html          template page: theme (Tailwind config + CSS), CDN dependencies, loads lib/hub.js
frame.html          optional page that iframes a hub hosted elsewhere and forwards deep links
lib/hub.js          core: nodes, sources, chrome, deep links, block renderer
lib/views/*.js      display types, loaded on demand: board, cards, dashboard, folder, page, status, table
docs/CONTENT-MODEL.md   index.json field reference
tools/sync_hub.py   regenerates index.json files from a folder on disk; optional deploy command
example/            fake sample content for local development
```

## Run locally

```
python3 -m http.server 8000
open http://localhost:8000/                                   # example content
open "http://localhost:8000/?content=/path/to/index.json"      # any root index.json on a CORS-readable host
```

## Use in a deployment

Copy `index.html`, set the three values at the top, and deploy it next to your content:

```js
window.HUB_CONTENT = "content/index.json";                 // root index.json
window.HUB_LIB     = "https://<lib host>/v1.5.0/hub.js";     // versioned library path
window.HUB_GOOGLE_CLIENT_ID = "";                          // only for Drive-sourced nodes
```

The browser must be able to read the content: same origin as the page, or a host that sends
`Access-Control-Allow-Origin`.

## Keep content out of this repo

Real content, deployment URLs and IDs belong in the deployment, not here. `.gitignore` blocks the usual content
folders; check `git diff --cached` before every commit.
