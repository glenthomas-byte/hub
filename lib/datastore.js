/* Hub data store: virtual URLs for content kept in the Jiffy data store (jiffyData).

   Any same-origin GET whose path starts with /db/ is answered from the record for that path, with the stored text
   as the body, exactly as a static file would be. hub.js is unchanged: it only fetches URLs. So an index.json entry
   { "name": "Notes", "url": "/db/CDMhub/02 Notes/index.json" } loads from the data store, and every relative file
   and sub-folder inside it resolves to another /db/ URL.

   Records: collection HUB_DB_COLLECTION (default "hub-content"), one record per file, { path, body }.
   Every write first copies the previous version into HUB_DB_HISTORY (default "hub-history").
   On localhost the store is a browser-local stand-in (localStorage), for development without Jiffy.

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

  /* ---------- API used by the editor ---------- */
  function urlFor(path) { return location.origin + PREFIX + path.split("/").map(encodeURIComponent).join("/"); }
  function dbPath(url) { // "https://site/db/CDMhub/02%20Notes/index.json" -> "CDMhub/02 Notes/index.json"; null if not a /db/ URL
    var u; try { u = new URL(url, location.href); } catch (e) { return null; }
    if (u.origin !== location.origin || u.pathname.indexOf(PREFIX) !== 0) return null;
    return decodeURIComponent(u.pathname.slice(PREFIX.length));
  }
  function read(path) { return backend().then(function (b) { return b.get(idOf(path)); }).then(function (r) { return r && typeof r.body === "string" ? r.body : null; }); }
  function write(path, body) {
    return backend().then(function (b) {
      var id = idOf(path);
      return b.get(id).then(function (prev) {
        var keep = prev ? b.history({ path: path, body: prev.body, action: "replace", previousAuthor: prev.updatedBy || prev.author || null, previousUpdatedAt: prev.updatedAt || null }) : Promise.resolve();
        return keep.then(function () { return b.put(id, { path: path, body: String(body) }); });
      });
    });
  }
  function remove(path) {
    return backend().then(function (b) {
      var id = idOf(path);
      return b.get(id).then(function (prev) {
        var keep = prev ? b.history({ path: path, body: prev.body, action: "delete", previousUpdatedAt: prev.updatedAt || null }) : Promise.resolve();
        return keep.then(function () { return b.del(id); });
      });
    });
  }
  function list(prefixPath) { return backend().then(function (b) { return b.ids(idOf(prefixPath || "")); }).then(function (ids) { return ids.map(pathOfId); }); }
  function role() { return backend().then(function (b) { return b.role(); }).catch(function () { return null; }); }
  function who() { return backend().then(function (b) { return b.who(); }).catch(function () { return null; }); }

  /* ---------- the virtual URLs ---------- */
  var realFetch = global.fetch.bind(global);
  function typeOf(path) { var m = path.match(/\.([a-z0-9]+)$/i); return (m && TYPES[m[1].toLowerCase()]) || "text/plain; charset=utf-8"; }
  global.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || String(input);
    var method = (init && init.method) || (input && input.method) || "GET";
    var path = method.toUpperCase() === "GET" ? dbPath(url) : null;
    if (path == null) return realFetch(input, init);
    return read(path).then(function (body) {
      return body == null
        ? new Response("Not in the data store: " + path, { status: 404, statusText: "Not Found", headers: { "Content-Type": "text/plain; charset=utf-8" } })
        : new Response(body, { status: 200, headers: { "Content-Type": typeOf(path) } });
    }, function (e) {
      return new Response("Data store error: " + (e && e.message || e), { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    });
  };

  global.CDMHubDB = { prefix: PREFIX, collection: COLLECTION, local: LOCAL, urlFor: urlFor, dbPath: dbPath, read: read, write: write, remove: remove, list: list, role: role, who: who, realFetch: realFetch, idOf: idOf, pathOfId: pathOfId };
})(window);
