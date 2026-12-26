"use strict";
const root = document.querySelector("main");
const size = Number(root.dataset.pageSize);
const body = root.querySelector("tbody");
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
  const start = page * size;
  const visible = new Set(matches.slice(start, start + size));
  for (const row of rows) row.hidden = !visible.has(row);
  previous.disabled = page === 0;
  next.disabled = start + size >= matches.length;
  root.querySelector("output").textContent = matches.length
    ? `${start + 1}–${start + visible.size} of ${matches.length}`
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
  body.append(...rows);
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
