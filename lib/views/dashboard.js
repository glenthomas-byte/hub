/* CDM Hub view: dashboard */
(function () {
  const { html, cn, I, Badge, Table, Select, Input, Button, Card, CardHeader, Markdown, Cell, Block, useState, useEffect, useMemo, join, label, collect, readAll, useStore } = CDMHub.ui;
  // Dashboard pages are defined entirely by "blocks" in index.json (rendered by the core); this view adds the notes count source.
  CDMHub.registerView("dashboard", {
    load: async (f, path) => { const root = useStore.getState().root; try { const items = await collect(root, "note", true); return { notes: (await readAll(items)).filter(Boolean).flat() }; } catch (e) { return { notes: [] }; } },
    render: () => null });
})();
