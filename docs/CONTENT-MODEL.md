# Hub library 1.5.0 — content model

## Page (index.html)
Three settings, nothing else specific to a deployment:

```js
window.HUB_CONTENT = "https://host/content/index.json";   // or "drive:<folderId>"
window.HUB_LIB     = "https://lib-host/v1.5.0/hub.js";
window.HUB_GOOGLE_CLIENT_ID = "";                           // only for Drive-sourced nodes
```

## Root index.json (the "meta" file)
Header and navigation. The tree can be discovered or declared.

```json
{
  "brand": "ACME", "title": "Team Hub", "tagline": "…", "icon": "Activity",
  "nav":   [{ "label": "Jira", "href": "https://…", "icon": "Kanban" }],
  "links": [{ "label": "Drive", "href": "https://…", "icon": "FolderOpen" }],
  "badge": { "text": "DEV", "tone": "amber" },

  "tabs": [
    { "name": "Hub",           "url": "01 Hub/index.json" },
    { "name": "Notes", "url": "02 Notes/index.json" }
  ],
  "tree": [
    { "name": "Hub",           "url": "01 Hub/index.json" },
    { "name": "Notes", "url": "02 Notes/index.json" },
    { "name": "Policies",      "url": "https://other-host/policies/index.json" },
    { "name": "Archive",       "drive": "1AbC…" }
  ]
}
```
`tabs` and `tree` are separate lists. Every entry is `name` + `url` (or `drive` for a Drive folder id).
A relative `url` resolves against the file that contains it; an absolute one can point anywhere.
The tree is global: a tab click loads that tab's page and leaves the tree as it is.

## Folder index.json
```json
{ "title": "Notes", "icon": "NotebookPen",
  "type":  "board | page | table | status | cards | dashboard | folder",
  "files": [{ "name": "2026-12-11.note.json", "kind": "note" }, "readme.md"],
  "tree":  [{ "name": "Project A", "url": "Project A/index.json" }, { "name": "Project B", "url": "https://other-host/project-b/index.json" }] }
```
`type` loads `views/<type>.js` from the library host on demand. Files and sub-folder URLs resolve against this file's own URL, so sub-folders can live anywhere.

## Drive nodes
- Listed through the Drive API; `index.json` is optional. Without it, sub-folders become children and files are
  listed (type from `*.note.json`, `*.week.json`, `*.table.json`, `*.page.json`, `*.md`).
- Reads need a Google sign-in: set `HUB_GOOGLE_CLIENT_ID` to an OAuth client ID whose allowed origins include the
  page's host. The page shows "Sign in with Google" when needed.

## Deep links
`#/<names>`, e.g. `#/Notes/Project A` (built from `name` fields, so links survive a URL move). Written on every navigation (replaceState), read on load,
posted to a parent frame as `{ hubHash }` when embedded.
