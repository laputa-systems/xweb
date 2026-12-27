import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createServer} from "node:http";
import {createRequire} from "node:module";
import {mkdtempSync, mkdirSync, readFileSync, rmSync} from "node:fs";
import {join, resolve} from "node:path";

const stats = resolve(process.env.STATS_ROOT, "cloudflare");
const {chromium} = createRequire(join(stats, "package.json"))("@playwright/test");
const captures = join(stats, "test/ui/captures");
const hosts = join(captures, "threadripper/hosts.json");
const summaries = ["lisa", "m1-max", "sentry", "threadripper"].map(name => join(captures, name, "summary-1h.json"));
const base = resolve(".work/tmp");
mkdirSync(base, {recursive:true});
const dir = mkdtempSync(join(base, "replay-"));
const html = join(dir, "index.html");
execFileSync("xsh", ["fleet.xsh", "--", html, hosts, ...summaries]);
const data = JSON.parse(execFileSync("xsh", ["src/replay.xsh", "--", hosts, ...summaries], {encoding:"utf8"}));
let response = {status:200, body:JSON.stringify(data)};
let pending = [];
let notifyPending;
const server = createServer((req, res) => {
  if (req.url === "/") return res.end(readFileSync(html));
  if (req.url === "/replay") {
    if (response.delay) { pending.push(res); notifyPending?.(); notifyPending = undefined; return; }
    res.writeHead(response.status, {"content-type":"application/json", "cache-control":"max-age=3600"});
    return res.end(response.body);
  }
  res.writeHead(404).end();
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROMIUM});
  const page = await browser.newPage();
  await page.addInitScript(() => {
    const add = window.addEventListener.bind(window);
    const set = window.setInterval.bind(window);
    const clear = window.clearInterval.bind(window);
    const fetch = window.fetch.bind(window);
    window.resources = {timers:new Set(), listeners:0, requests:0};
    window.fetch = (...args) => { window.resources.requests++; return fetch(...args).finally(() => window.resources.requests--); };
    window.setInterval = (...args) => { const id = set(...args); window.resources.timers.add(id); return id; };
    window.clearInterval = id => { window.resources.timers.delete(id); clear(id); };
    window.addEventListener = (type, fn, options) => {
      if (type === "pagehide" && options?.signal) {
        window.resources.listeners++;
        options.signal.addEventListener("abort", () => window.resources.listeners--, {once:true});
      }
      add(type, fn, options);
    };
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const snapshot = () => page.locator("tbody tr[data-key]").evaluateAll(rows => rows.map(row => ({key:row.dataset.key, parent:row.dataset.parent, name:row.dataset.name, group:row.dataset.group, cells:[...row.querySelectorAll("summary, small, code, .badge, strong, td:last-child")].map(el => el.textContent), paths:[...row.querySelectorAll("path")].map(el => el.getAttribute("d"))})));
  const before = await snapshot();
  await page.evaluate(() => { window.controller = window.mountFleetReplay("/replay", 3600000); });
  await page.waitForFunction(() => document.querySelector('[role="status"]')?.textContent === "" && document.querySelectorAll("tbody tr[data-key]").length === 4);
  await page.evaluate(() => window.controller.refresh());
  const rendered = await snapshot();
  assert.deepEqual(rendered, before);
  await page.evaluate(() => { window.retained = document.querySelector('tr[data-key]'); window.retained.querySelector('summary').focus(); });
  await page.evaluate(() => window.controller.refresh());
  assert.equal(await page.evaluate(() => window.retained === document.querySelector('tr[data-key]') && document.activeElement === window.retained.querySelector('summary')), true);
  const changed = data.map((row, i) => i === 0 ? {...row, name:'<img src=x onerror=alert(1)>', status:"stale"} : row);
  response = {status:200, body:JSON.stringify(changed)};
  await page.evaluate(() => { window.unchanged = document.querySelectorAll('tr[data-key]')[1]; });
  await page.evaluate(() => window.controller.refresh());
  assert.equal(await page.locator('img').count(), 0);
  assert.equal(await page.locator(`tr[data-key="${changed[0].id}"] summary`).textContent(), changed[0].name);
  assert.equal(await page.evaluate(() => window.unchanged.isConnected), true);
  response = {status:200, body:JSON.stringify(data)};
  await page.evaluate(() => window.controller.refresh());
  response = {status:200, body:JSON.stringify([{...data[0], status:7}])};
  await page.evaluate(() => window.controller.refresh());
  assert.match(await page.locator('[role="status"]').textContent(), /invalid replay row/);
  assert.deepEqual(await snapshot(), rendered);
  response = {status:503, body:"unavailable"};
  await page.evaluate(() => window.controller.refresh());
  assert.match(await page.locator('[role="status"]').textContent(), /503/);
  response = {delay:true};
  const received = new Promise(resolve => { notifyPending = resolve; });
  await page.evaluate(() => { window.controller.refresh(); });
  await received;
  response = {status:200, body:JSON.stringify(data)};
  await page.evaluate(() => window.controller.refresh());
  for (const res of pending) res.end(JSON.stringify([{...data[0], name:"late"}]));
  pending = [];
  assert.equal(await page.locator('summary').first().textContent(), data[0].name);
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => { window.controller.dispose(); window.controller = window.mountFleetReplay("/replay", 3600000); });
  }
  response = {delay:true};
  const lastRequest = new Promise(resolve => { notifyPending = resolve; });
  await page.evaluate(() => { window.controller.refresh(); });
  await lastRequest;
  await page.evaluate(() => window.controller.dispose());
  await page.waitForFunction(() => window.resources.requests === 0);
  assert.deepEqual(await page.evaluate(() => [window.resources.timers.size, window.resources.listeners, window.resources.requests]), [0,0,0]);
  for (const res of pending) res.destroy();
  pending = [];
  response = {status:200, body:JSON.stringify(data)};
  execFileSync("xsh", ["fleet.xsh", "--", html, hosts, ...summaries, "--replay", "/replay"]);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.resources.timers.size === 1 && window.resources.listeners === 1);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
  await page.waitForFunction(() => window.resources.requests === 0);
  assert.deepEqual(await page.evaluate(() => [window.resources.timers.size, window.resources.listeners]), [0,0]);
  console.log("Fleet replay browser checks passed");
} finally {
  for (const res of pending) res.destroy();
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  rmSync(dir, {recursive:true, force:true});
}
