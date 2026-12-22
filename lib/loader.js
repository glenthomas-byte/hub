/* Hub loader: one <script> tag brings in the dependencies, the theme and the library, then mounts the hub.
   The page sets, before including this script:
     window.HUB_CONTENT = "CDMhub/index.json";   // root index.json (absolute, or relative to the page)
   Optional: window.HUB_LIB (library URL, default: hub.js next to this file), window.HUB_ROOT (mount selector, default "#root"),
             window.HUB_GOOGLE_CLIENT_ID (Drive-sourced nodes only).
   Everything else (theme, views) is loaded from the folder this file is served from. */
(function () {
  "use strict";
  var me = document.currentScript;
  var BASE = me && me.src ? me.src.replace(/[^/]*$/, "") : "lib/";

  var FONTS = "https://fonts.googleapis.com/css2?family=Lato:wght@400;700;900&family=JetBrains+Mono:wght@400;600&display=swap";
  var TAILWIND = "https://cdn.tailwindcss.com/3.4.17";
  var DEPS = [ // order matters: React before ReactDOM and lucide-react
    "https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js",
    "https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.3.1/umd/react-dom.production.min.js",
    "https://cdnjs.cloudflare.com/ajax/libs/htm/3.1.1/htm.min.js",
    "https://cdn.jsdelivr.net/npm/zustand@4.5.5/umd/index.production.js",
    "https://cdn.jsdelivr.net/npm/lucide-react@0.383.0/dist/umd/lucide-react.min.js",
    "https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js"
  ];

  function css(href) { var l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; document.head.appendChild(l); }
  function js(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = src; s.async = false;
      s.onload = res; s.onerror = function () { rej(new Error("Could not load " + src)); };
      document.head.appendChild(s);
    });
  }
  function domReady() { return new Promise(function (res) { if (document.readyState !== "loading") res(); else document.addEventListener("DOMContentLoaded", res); }); }
  function rootEl() {
    var sel = window.HUB_ROOT || "#root", el = document.querySelector(sel);
    if (!el) { el = document.createElement("div"); el.id = "root"; document.body.appendChild(el); }
    return el;
  }
  function fail(e) {
    domReady().then(function () {
      rootEl().innerHTML = '<pre style="color:#FF5252;padding:20px;font-family:monospace;white-space:pre-wrap">' +
        String(e && e.message || e).replace(/</g, "&lt;") + "</pre>";
    });
  }

  document.documentElement.classList.add("dark");
  css(FONTS);
  css(BASE + "theme.css");

  var chain = js(TAILWIND).then(function () { return js(BASE + "theme.js"); });
  DEPS.forEach(function (d) {
    chain = chain.then(function () {
      // lucide-react's UMD build looks for a lowercase `react` global; React's UMD build defines `React`.
      if (/lucide-react/.test(d) && window.React && !window.react) window.react = window.React;
      return js(d);
    });
  });
  chain
    .then(function () { return js(BASE + "datastore.js"); }) // answers /db/ URLs from the site's data store
    .then(function () { return js(window.HUB_LIB || BASE + "hub.js"); })
    .then(domReady)
    .then(function () {
      if (!window.HUB_CONTENT) throw new Error("window.HUB_CONTENT is not set: point it at the root index.json.");
      rootEl(); // make sure the mount point exists
      return CDMHub.mount(window.HUB_ROOT || "#root", window.HUB_CONTENT);
    })
    .then(function () { if (window.HUB_EDITOR !== false) return js(BASE + "editor.js").catch(function (e) { console.warn(e); }); })
    .catch(fail);
})();
