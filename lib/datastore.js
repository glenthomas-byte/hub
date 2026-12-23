/* Hub data store: virtual URLs for content kept in the Jiffy data store (jiffyData).

   Any same-origin GET whose path starts with /db/ is answered from the record for that path, with the stored text
   as the body, exactly as a static file would be. hub.js is unchanged: it only fetches URLs. So an index.json entry
   { "name": "Notes", "url": "/db/CDMhub/02 Notes/index.json" } loads from the data store, and every relative file
   and sub-folder inside it resolves to another /db/ URL.

   Records: collection HUB_DB_COLLECTION (default "hub-content"), one record per file, { path, body }.
   Every write first copies the previous version into HUB_DB_HISTORY (default "hub-history").
   On localhost the store is a browser-local stand-in (localStorage), for development without Jiffy.

   Overlay: same-origin GETs under the content folder (the folder of window.HUB_CONTENT, e.g. /CDMhub/, or
   window.HUB_DB_OVERLAY) are answered from the record for that path when one exists, and from the site file otherwise.
   So any content file can be edited in place: a save stores the new version under the file's own path, and a delete
   stores a tombstone that makes the file answer 404.

   Exposes window.CDMHubDB for the editor. Loaded by loader.js before hub.js. */
(function (global) {
  "use strict";
  var PREFIX = "/db/";
  var COLLECTION = global.HUB_DB_COLLECTION || "hub-content";
  var HISTORY = global.HUB_DB_HISTORY || "hub-history";
  var LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var TYPES = { json: "application/json; charset=utf-8", md: "text/markdown; charset=utf-8", txt: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8", html: "text/html; charset=utf-8" };

  /* Record ids allow [A-Za-z0-9_.:-]. Paths are mapped reversibly: those characters are kept (":" excepted),
     every other UTF-8 byte becomes ":" + two hex digits ("/" -> ":2f", " " -> ":20"). Prefixes survive the mapping. */
  function idOf(path) {
    var bytes = new TextEncoder().encode(path), out = "";
    for (var i = 0; i < bytes.length; i++) {
      var b = bytes[i], c = String.fromCharCode(b);
      out += (b < 128 && /[A-Za-z0-9._-]/.test(c)) ? c : ":" + (b < 16 ? "0" : "") + b.toString(16);
    }
    if (out.length > 256) throw new Error("Path too long for the data store: " + path);
    return out;
  }
  function pathOfId(id) {
    var bytes = [];
    for (var i = 0; i < id.length; i++) {
      if (id[i] === ":") { bytes.push(parseInt(id.substr(i + 1, 2), 16)); i += 2; } else bytes.push(id.charCodeAt(i));
    }
    return new TextDecoder().decode(new Uint8Array(bytes));
  }

  var realFetch = global.fetch.bind(global);

  /* ---------- backends ---------- */
  function localBackend() {
    var K = "hubdb:" + COLLECTION + ":", H = "hubdb:" + HISTORY;
    return {
      kind: "local",
      get: function (id) { var v = localStorage.getItem(K + id); return Promise.resolve(v ? JSON.parse(v) : null); },
      put: function (id, item) { var rec = Object.assign({ id: id, updatedAt: new Date().toISOString(), author: "local" }, item); localStorage.setItem(K + id, JSON.stringify(rec)); return Promise.resolve(rec); },
      del: function (id) { localStorage.removeItem(K + id); return Promise.resolve(null); },
      ids: function (prefix) { var out = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf(K + prefix) === 0) out.push(k.slice(K.length)); } return Promise.resolve(out.sort()); },
      history: function (item) { var h = JSON.parse(localStorage.getItem(H) || "[]"); h.push(Object.assign({ savedAt: new Date().toISOString() }, item)); localStorage.setItem(H, JSON.stringify(h)); return Promise.resolve(); },
      role: function () { return Promise.resolve("owner"); },
      who: function () { return Promise.resolve("local"); }
    };
  }
  function jiffyBackend() {
    return import(location.origin + "/_jiffy/sdk.js").then(function (sdk) {
      var db = sdk.jiffyData(), me = null;
      function identity() { return me || (me = sdk.jiffyIdentity()); }
      return {
        kind: "jiffy",
        get: function (id) { return db.get(COLLECTION, id, { consistent: true }); },
        put: function (id, item) { return db.put(COLLECTION, id, item); },
        del: function (id) { return db.delete(COLLECTION, id); },
        ids: function (prefix) {
          var out = [];
          function page(cursor) {
            return db.query(COLLECTION, { prefix: prefix || undefined, limit: 100, cursor: cursor, consistent: true }).then(function (r) {
              (r.items || []).forEach(function (x) { out.push(x.id); });
              return r.cursor ? page(r.cursor) : out;
            });
          }
          return page(undefined);
        },
        history: function (item) { return db.create(HISTORY, item); },
        role: function () { return identity().then(function (m) { return m.siteRole; }); },
        who: function () { return identity().then(function (m) { return m.email; }); }
      };
    });
  }
  var backendP = null;
  function backend() { return backendP || (backendP = LOCAL ? Promise.resolve(localBackend()) : jiffyBackend()); }

  /* ---------- overlay folder ---------- */
  var OVERLAY = (function () {
    var o = global.HUB_DB_OVERLAY;
    if (!o && global.HUB_CONTENT && !/^drive:/.test(global.HUB_CONTENT)) { try { var u = new URL(global.HUB_CONTENT, location.href); if (u.origin === location.origin) o = decodeURIComponent(u.pathname.replace(/[^/]*$/, "")); } catch (e) { } }
    if (!o || o === "/") return null; // never overlay the whole site
    return "/" + o.replace(/^\/+/, "").replace(/\/?$/, "/");
  })();
  function inOverlay(path) { return !!OVERLAY && ("/" + path).indexOf(OVERLAY) === 0; }
  function staticUrl(path) { return location.origin + "/" + path.split("/").map(encodeURIComponent).join("/"); }

  /* ---------- API used by the editor ---------- */
  function urlFor(path) { return location.origin + PREFIX + path.split("/").map(encodeURIComponent).join("/"); }
  // Store path of a URL the store answers: "https://site/db/CDMhub/02%20Notes/index.json" or (overlay)
  // "https://site/CDMhub/02%20Notes/index.json" -> "CDMhub/02 Notes/index.json"; null for any other URL.
  function dbPath(url) {
    var u; try { u = new URL(url, location.href); } catch (e) { return null; }
    if (u.origin !== location.origin) return null;
    var p = decodeURIComponent(u.pathname);
    if (p.indexOf(PREFIX) === 0) return p.slice(PREFIX.length);
    if (OVERLAY && p.indexOf(OVERLAY) === 0) return p.slice(1);
    return null;
  }
  function record(path) { return backend().then(function (b) { return b.get(idOf(path)); }); }
  // Current text of a file: its record, else (overlay) the site file; null if deleted or missing.
  function read(path) {
    return record(path).then(function (r) {
      if (r) return r.deleted ? null : (typeof r.body === "string" ? r.body : null);
      if (!inOverlay(path)) return null;
      return realFetch(staticUrl(path), { cache: "no-store" }).then(function (x) { return x.ok ? x.text() : null; });
    });
  }
  function write(path, body) {
    return backend().then(function (b) {
      var id = idOf(path);
      return b.get(id).then(function (prev) {
        var keep = prev ? b.history({ path: path, body: prev.body, action: "replace", previousAuthor: prev.updatedBy || prev.author || null, previousUpdatedAt: prev.updatedAt || null }) : Promise.resolve();
        return keep.then(function () { return b.put(id, { path: path, body: String(body) }); });
      });
    });
  }
  function remove(path) { // a tombstone, so an overlaid site file stays hidden too
    return backend().then(function (b) {
      var id = idOf(path);
      return b.get(id).then(function (prev) {
        var keep = prev && !prev.deleted ? b.history({ path: path, body: prev.body, action: "delete", previousUpdatedAt: prev.updatedAt || null }) : Promise.resolve();
        return keep.then(function () { return b.put(id, { path: path, body: null, deleted: true }); });
      });
    });
  }
  // Drop the saved version of a file (kept in history), so the published site file shows again.
  function restore(path) {
    return backend().then(function (b) {
      var id = idOf(path);
      return b.get(id).then(function (prev) {
        if (!prev) return null;
        var keep = prev.deleted ? Promise.resolve() : b.history({ path: path, body: prev.body, action: "restore-published", previousUpdatedAt: prev.updatedAt || null });
        return keep.then(function () { return b.del(id); });
      });
    });
  }
  // True when the file has a saved version (an edit or a deletion) over the published one.
  function edited(path) { return inOverlay(path) ? record(path).then(function (r) { return !!r; }) : Promise.resolve(false); }
  function list(prefixPath) { return backend().then(function (b) { return b.ids(idOf(prefixPath || "")); }).then(function (ids) { return ids.map(pathOfId); }); }
  function role() { return backend().then(function (b) { return b.role(); }).catch(function () { return null; }); }
  function who() { return backend().then(function (b) { return b.who(); }).catch(function () { return null; }); }

  /* ---------- the virtual URLs ---------- */

  function typeOf(path) { var m = path.match(/\.([a-z0-9]+)$/i); return (m && TYPES[m[1].toLowerCase()]) || "text/plain; charset=utf-8"; }
  global.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || String(input);
    var method = (init && init.method) || (input && input.method) || "GET";
    var path = method.toUpperCase() === "GET" ? dbPath(url) : null;
    if (path == null) return realFetch(input, init);
    var virtual = new URL(url, location.href).pathname.indexOf(PREFIX) === 0;
    return record(path).then(function (r) {
      if (!r && !virtual) return realFetch(input, init); // not edited: the site file as it is
      var body = r && !r.deleted && typeof r.body === "string" ? r.body : null;
      return body == null
        ? new Response("Not in the data store: " + path, { status: 404, statusText: "Not Found", headers: { "Content-Type": "text/plain; charset=utf-8" } })
        : new Response(body, { status: 200, headers: { "Content-Type": typeOf(path) } });
    }, function (e) {
      return new Response("Data store error: " + (e && e.message || e), { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    });
  };

  global.CDMHubDB = { prefix: PREFIX, overlay: OVERLAY, collection: COLLECTION, local: LOCAL, urlFor: urlFor, dbPath: dbPath, read: read, write: write, remove: remove, restore: restore, edited: edited, list: list, role: role, who: who, realFetch: realFetch, idOf: idOf, pathOfId: pathOfId };
})(window);
