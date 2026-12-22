/* CDM Hub view: cards */
(function () {
  const { html, cn, I, Badge, Table, Select, Input, Button, Card, CardHeader, Markdown, Cell, Block, useState, useEffect, useMemo, join, label, collect, readAll, useStore } = CDMHub.ui;
  CDMHub.registerView("cards", ({ idx, data }) => html`<${Block} b=${{ type: "cards", cols: idx.cols || 3, items: idx.items || [] }} data=${data} />`);
})();
