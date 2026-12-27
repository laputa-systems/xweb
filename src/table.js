"use strict";
const root = document.querySelector("main");
const size = Number(root.dataset.pageSize);
const [body, away] = root.querySelectorAll("tbody");
let rows = Array.from(body.rows);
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
  page = Math.min(page, Math.max(0, Math.ceil(hosts.length / size) - 1));
  const start = page * size;
  const visible = hosts.slice(start, start + size);
  const shown = [];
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
    shown.push(host);
    updateGuests();
    shown.push(...children);
  }
  away.hidden = !offline.length;
  reconcile(body, shown, 0);
  reconcile(away, offline, 1);
  previous.disabled = page === 0;
  next.disabled = start + size >= hosts.length;
  root.querySelector("output").textContent = hosts.length
    ? `${start + 1}–${start + visible.length} of ${hosts.length}`
    : offline.length ? "No reporting hosts"
    : "No matching hosts";
}
function reconcile(parent, wanted, offset) {
  for (const child of Array.from(parent.children).slice(offset)) {
    if (!wanted.includes(child)) child.remove();
  }
  wanted.forEach((child, i) => {
    if (parent.children[i + offset] !== child) parent.insertBefore(child, parent.children[i + offset] ?? null);
  });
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

let replay;
function displayRow(value) {
  const row = document.createElement("tr");
  Object.assign(row.dataset, {key:value.id, parent:value.parent ?? "", name:value.name, group:value.status});
  const heading = document.createElement("th");
  heading.scope = "row";
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = value.name;
  const processor = document.createElement("small");
  processor.textContent = value.processor;
  const id = document.createElement("code");
  id.textContent = value.id;
  details.append(summary, processor, id);
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.ariaExpanded = "false";
  toggle.hidden = true;
  heading.append(details, toggle);
  const status = document.createElement("td");
  const badge = document.createElement("span");
  badge.className = "badge";
  badge.textContent = value.status;
  status.append(badge);
  row.append(heading, status);
  for (const [text, path, title] of [[value.cpu, value.cpuPath, "CPU use over one hour"], [value.memory, value.memoryPath, "Memory use over one hour"]]) {
    const cell = document.createElement("td");
    const strong = document.createElement("strong");
    strong.textContent = text;
    cell.append(strong);
    if (path) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", title);
      svg.setAttribute("viewBox", "0 -2 240 64");
      svg.setAttribute("preserveAspectRatio", "none");
      const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
      line.setAttribute("d", path);
      svg.append(line);
      cell.append(svg);
    }
    row.append(cell);
  }
  const load = document.createElement("td");
  load.textContent = value.load;
  row.append(load);
  return row;
}

function validateDisplay(data) {
  if (!Array.isArray(data)) throw new Error("invalid replay response");
  const ids = new Set();
  const statuses = new Set(filters.map(button => button.dataset.filter));
  for (const row of data) {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        !["id", "name", "status", "processor", "cpu", "memory", "load", "cpuPath", "memoryPath"].every(k => typeof row[k] === "string") ||
        !(row.parent === null || typeof row.parent === "string") || !row.id || ids.has(row.id) || !statuses.has(row.status)) {
      throw new Error("invalid replay row");
    }
    ids.add(row.id);
  }
  return data;
}

window.mountFleetReplay = (url, interval = 15000) => {
  if (!Number.isSafeInteger(interval) || interval <= 0) throw new Error("invalid replay interval");
  replay?.dispose();
  let disposed = false;
  let active;
  let generation = 0;
  let previous = new Map();
  const lifecycle = new AbortController();
  const message = document.createElement("p");
  message.setAttribute("role", "status");
  root.querySelector("header").after(message);
  async function refresh() {
    if (disposed) return;
    active?.abort();
    const request = new AbortController();
    active = request;
    const sequence = ++generation;
    try {
      const response = await fetch(url, {signal:request.signal, cache:"no-store"});
      if (!response.ok) throw new Error(`replay HTTP ${response.status}`);
      const values = validateDisplay(await response.json());
      if (disposed || sequence !== generation) return;
      const old = new Map(rows.map(row => [row.dataset.key, row]));
      const next = new Map();
      rows = values.map(value => {
        const serialized = JSON.stringify(value);
        next.set(value.id, serialized);
        return previous.get(value.id) === serialized && old.has(value.id) ? old.get(value.id) : displayRow(value);
      });
      previous = next;
      if (direction) rows.sort((a, b) => direction * a.dataset.name.localeCompare(b.dataset.name));
      for (const button of filters) button.querySelector("b").textContent = String(values.filter(row => row.status === button.dataset.filter).length);
      update();
      message.textContent = "";
    } catch (error) {
      if (!disposed && sequence === generation && !request.signal.aborted) message.textContent = `Refresh failed: ${error.message}`;
    } finally {
      if (active === request) active = undefined;
    }
  }
  const timer = setInterval(refresh, interval);
  function dispose() {
    if (disposed) return;
    disposed = true;
    generation++;
    active?.abort();
    clearInterval(timer);
    lifecycle.abort();
    message.remove();
  }
  window.addEventListener("pagehide", dispose, {signal:lifecycle.signal});
  replay = {refresh, dispose};
  refresh();
  return replay;
};
if (root.dataset.replay) window.mountFleetReplay(root.dataset.replay);
