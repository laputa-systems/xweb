import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";

assert.ok(process.env.STATS_ROOT, "Set STATS_ROOT to a Stats checkout with its test dependencies installed");
const stats = resolve(process.env.STATS_ROOT, "cloudflare");
const { chromium } = createRequire(join(stats, "package.json"))("@playwright/test");
const hooks = registerHooks({ resolve(spec, context, next) {
  return next(spec === "./health" || spec === "./format" ? spec + ".ts" : spec, context);
}});
const { statusFor } = await import(join(stats, "src/client/status.ts"));
const { cpuUsed, memoryUsed, lastCell } = await import(join(stats, "src/client/metrics.ts"));
hooks.deregister();
const captures = join(stats, "test/ui/captures");
const hosts = join(captures, "threadripper/hosts.json");
const histories = ["lisa", "m1-max", "sentry", "threadripper"].map(name => join(captures, name, "summary-1h.json"));
const read = file => JSON.parse(readFileSync(file, "utf8"));
const byId = new Map(histories.map(file => {
  const data = read(file);
  return [data.hostId, data];
}));
const base = resolve(".work/tmp");
mkdirSync(base, {recursive: true});
const dir = mkdtempSync(join(base, "browser-"));
const output = join(dir, "index.html");
const build = (...inputs) => execFileSync("xsh", ["fleet.xsh", "--", output, ...inputs], {timeout: 30000});
let browser;
try {
  browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  const page = await browser.newPage({offline: true});
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  build(hosts, ...histories);
  await page.goto(pathToFileURL(output).href);
  const rows = page.locator("tbody tr[data-key]");
  const visible = page.locator("tbody tr[data-key]:visible");
  const query = page.getByRole("searchbox");
  const clear = page.locator("#clear");
  const captured = read(hosts).hosts;
  assert.equal(await visible.count(), captured.length);
  for (const [i, host] of captured.entries()) {
    const {points} = byId.get(host.hostId);
    const table = {derived: (_, compute) => compute({
      cells: key => points.map(p => key.split(".").reduce((v,k) => v?.[k], p) ?? null)
    })};
    const row = rows.nth(i);
    assert.equal(await row.getAttribute("data-key"), host.hostId);
    assert.equal(await row.getAttribute("data-group"), statusFor(host, host.lastReceivedAtMs).label);
    assert.deepEqual(await row.locator("strong").allTextContents(),
      [cpuUsed(table), memoryUsed(table)].map(cells => lastCell(cells).toFixed(1) + "%"));
  }
  assert.equal(await page.locator("svg").count(), 8);
  for (const width of [320,390,768,1440]) {
    await page.setViewportSize({width,height:800});
    const geometry = () => page.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map(el => el.id);
      return [document.documentElement.scrollWidth <= innerWidth, ids.length === new Set(ids).size,
        ...[...document.querySelectorAll(".toolbar button, footer button, input")].map(el => el.getBoundingClientRect().x)];
    });
    const initial = await geometry();
    assert.deepEqual(initial.slice(0,2), [true,true]);
    await page.locator('[data-filter="stale"]').click();
    assert.equal(await visible.count(), 1);
    await query.fill("  SENTRY ");
    assert.equal(await visible.count(), 0);
    assert.equal(await page.locator("output").textContent(), "No matching hosts");
    assert.deepEqual(await geometry(), initial);
    await page.locator('[data-filter="online"]').click();
    assert.deepEqual(await visible.locator("summary").allTextContents(), ["sentry"]);
    await clear.click();
    assert.equal(await visible.count(), 4);
  }
  await page.locator("#sort").click();
  assert.equal(await rows.first().locator("summary").textContent(), "lisa");
  await rows.first().locator("summary").click();
  assert.equal(await rows.first().locator("code").isVisible(), true);
  const sample = join(dir, "hosts.json");
  const extra = Array.from({length:12}, (_, i) => ({
    ...captured[0], hostId: "demo-" + i, name: i === 0 ? '"><img src=x onerror=alert(1)>' : "node " + i,
    freshness: {state: ["unknown","stale","awaiting-first-observation","reporting","offline"][i % 5]},
    revoked: i === 5 || i === 6, ...(i === 6 && {retired: {atMs: 0, reason: "test"}})
  }));
  writeFileSync(sample, JSON.stringify({hosts: extra}));
  build(sample);
  await page.reload();
  assert.equal(await page.locator("img").count(), 0);
  assert.equal(await page.locator('[data-key="demo-0"] summary').textContent(), extra[0].name);
  for (const host of extra) {
    const badge = page.locator(`[data-key="${host.hostId}"] .badge`);
    assert.equal(await badge.textContent(), statusFor({...host, freshness: host.freshness.state}, host.lastReceivedAtMs).label);
  }
  assert.equal(await visible.count(), 12);
  assert.equal(await page.locator("#next").isDisabled(), true);
  const online = extra.map(host => ({...host, freshness: {state: "reporting"}, online:true, revoked:false, retired:undefined}));
  online.push({...online[0], hostId:"vm", name:"virtual", guestOf:"demo-0"});
  writeFileSync(sample, JSON.stringify({hosts:[...online, {...extra[0], hostId:"away"}]}));
  build(sample);
  await page.reload();
  assert.equal(await visible.count(), 11);
  assert.equal(await visible.last().getAttribute("data-key"), "away");
  await page.getByRole("button", {name:"Guests (1)"}).click();
  assert.equal(await visible.nth(1).getAttribute("data-key"), "vm");
  await query.fill("virtual");
  assert.equal(await visible.count(), 1);
  assert.equal(await visible.first().getAttribute("data-key"), "vm");
  await clear.click();
  await page.locator("#next").click();
  assert.equal(await visible.count(), 3);
  assert.equal(await visible.last().getAttribute("data-key"), "away");
  await query.fill("demo-2");
  assert.equal(await visible.count(), 1);
  assert.equal(await page.locator("#prev").isDisabled(), true);
  assert.deepEqual(errors, []);
  console.log("Stats Fleet browser checks passed");
} finally {
  try { await browser?.close(); }
  finally { rmSync(dir, {recursive:true, force:true}); }
}
