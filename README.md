# hub

A small, content-free JavaScript library that renders a dark-themed "hub" website (header, tabs, folder tree,
dashboards, tables, notes boards, Markdown pages) from a tree of `index.json` files hosted anywhere.

This repository holds only the UI: library, views, theme and a template page. **No content lives here.**
A deployment supplies its own `index.html` that points at its own root `index.json`.

```
index.html          template page: sets HUB_CONTENT and includes lib/loader.js
server.py           FastAPI code server: serves lib/ (static code only, never content)
lib/loader.js       one-tag loader: CDN dependencies, theme, library, then mounts the hub
lib/theme.css       look and feel: page chrome, scrollbars, Markdown styles
lib/theme.js        Tailwind tokens: colours, fonts, radii
frame.html          optional page that iframes a hub hosted elsewhere and forwards deep links
lib/hub.js          core: nodes, sources, chrome, deep links, block renderer
lib/views/*.js      display types, loaded on demand: board, cards, dashboard, folder, page, status, table
docs/CONTENT-MODEL.md   index.json field reference
tools/sync_hub.py   regenerates index.json files from a folder on disk; optional deploy command
example/            fake sample content for local development
```

## Run the code server

```
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python server.py            # http://localhost:8000/  (example content), code at /lib/
```

## Use in a deployment

The deployed site holds only a small `index.html` and its content. The page loads the UI from the code server:

```html
<script>window.HUB_CONTENT = "CDMhub/index.json";</script>   <!-- root index.json, on the same site as the page -->
<script src="https://<code server>/lib/loader.js"></script>
<div id="root"></div>
```

The content must be on the same site as the page (or on a host that sends `Access-Control-Allow-Origin`): the
browser reads it with `fetch`. The code can be anywhere, since script and style tags load across sites.
A `localhost` code server works only in the browser of the machine running it.

## Serve from GitHub Pages (any repo)

Nothing in this repo names its owner, repo or root path: the loader fetches the theme, library and views from
wherever it was itself loaded. So any copy, fork or new repo works the same way:

1. Make the repo public (Pages on a free plan).
2. Create a `release` branch and push it: `git push origin main:release`
3. Turn on Pages from that branch: `gh api -X POST repos/<owner>/<repo>/pages -f "source[branch]=release" -f "source[path]=/"`
4. Point each site's page at `https://<owner>.github.io/<repo>/lib/loader.js`.

Ship a change by updating `release` (`git push origin main:release`). Pages caches for 10 minutes; deleting the repo,
making it private or turning Pages off takes the code offline within that time. `.nojekyll` makes Pages serve the
files as they are.

## Keep content out of this repo

Real content, deployment URLs and IDs belong in the deployment, not here. `.gitignore` blocks the usual content
folders; check `git diff --cached` before every commit.

## Editing content in the page (data store)

`lib/datastore.js` turns the site's data store (Jiffy `jiffyData`, or `localStorage` on localhost) into virtual URLs:
any same-origin request to `/db/<path>` is answered with the stored file for `<path>`. Point a tree entry in the
static root `index.json` at `/db/...` and that whole section is served from the data store; `hub.js` is unchanged.

`lib/editor.js` adds a pencil at the top right of the content area (owners and editors only): it edits the page's
`index.json` and any page or table file it shows. On group pages each item gets a faint pencil that edits just that
item (one note or week entry inside its file, a sub-folder's index, or a listed file). In the editor you can
save, revert, add a file or sub-folder, delete. Files outside the content folder and `/db/` are read-only. Every save keeps the previous
version in the `hub-history` collection. **Download all** saves a JSON backup of every edited file.

Files under the content folder (the folder of `HUB_CONTENT`) are editable in place: a saved edit is stored under the
file's own path and served instead of the site file; files never edited are served as they are.

Lock the collections to owners and editors before the first write:
`jiffy db policy set hub-content owner-write <site>` and `jiffy db policy set hub-history owner-write <site>`.
Set `window.HUB_EDITOR = false` in the page to leave the editor out.
