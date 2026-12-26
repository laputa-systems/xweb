"use strict";
const root = document.querySelector("main");
const size = Number(root.dataset.pageSize);
const [body, away] = root.querySelectorAll("tbody");
const rows = Array.from(body.rows);
const search = root.querySelector("input");
const filters = Array.from(root.querySelectorAll("[data-filter]"));
const previous = root.querySelector("#prev");
const next = root.querySelector("#next");
const sort = root.querySelector("#sort");
let page = 0;
let direction = 0;

function update() {
  const text = search.value.trim().toLowerCase();
  const selected = new Set(filters.filter(b => b.ariaPressed === "true").map(b => b.dataset.filter));
  const matches = rows.filter(({dataset: d}) =>
    (!selected.size || selected.has(d.group)) && (d.name.toLowerCase().includes(text) || d.key.includes(text)));
  const online = matches.filter(row => row.dataset.group === "online");
  const offline = matches.filter(row => row.dataset.group !== "online");
  const listed = new Map(online.map(row => [row.dataset.key, row]));
  const guests = new Map();
  const hosts = online.filter(row => {
    const parent = listed.get(row.dataset.parent);
    if (!parent || listed.has(parent.dataset.parent)) return true;
    if (!guests.has(parent)) guests.set(parent, []);
    guests.get(parent).push(row);
    return false;
  });
  const start = page * size;
  const visible = hosts.slice(start, start + size);
  for (const row of rows) row.remove();
  for (const host of visible) {
    const children = guests.get(host) ?? [];
    const toggle = host.querySelector("button");
    toggle.hidden = !children.length;
    toggle.textContent = `Guests (${children.length})`;
    toggle.onclick = () => {
      toggle.ariaExpanded = String(toggle.ariaExpanded !== "true");
      updateGuests();
    };
    function updateGuests() {
      for (const row of children) row.hidden = toggle.ariaExpanded !== "true";
    }
    host.hidden = false;
    body.append(host);
    updateGuests();
    body.append(...children);
  }
  away.hidden = !offline.length;
  away.append(...offline);
  previous.disabled = page === 0;
  next.disabled = start + size >= hosts.length;
  root.querySelector("output").textContent = hosts.length
    ? `${start + 1}–${start + visible.length} of ${hosts.length}`
    : offline.length ? "No reporting hosts"
    : "No matching hosts";
}
search.addEventListener("input", () => { page = 0; update(); });
for (const button of filters) button.onclick = () => {
  button.ariaPressed = String(button.ariaPressed !== "true");
  page = 0;
  update();
};
previous.onclick = () => { page--; update(); };
next.onclick = () => { page++; update(); };
sort.onclick = () => {
  direction = direction === 1 ? -1 : 1;
  sort.parentElement.ariaSort = direction === 1 ? "ascending" : "descending";
  rows.sort((a, b) => direction * a.dataset.name.localeCompare(b.dataset.name));
  page = 0;
  update();
};
root.querySelector("#clear").onclick = () => {
  search.value = "";
  for (const b of filters) b.ariaPressed = "false";
  page = 0;
  update();
  search.focus();
};
update();
