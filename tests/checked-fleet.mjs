import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {join, resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {brotliCompressSync, constants} from "node:zlib";

assert.ok(process.env.STATS_ROOT, "Set STATS_ROOT to the Stats STA-163 checkout");
assert.ok(process.env.XSH_FLEET_PREDICATE_JS, "Set XSH_FLEET_PREDICATE_JS to the XSH-generated expression");
const stats = resolve(process.env.STATS_ROOT, "cloudflare");
const {chromium} = createRequire(join(process.env.PLAYWRIGHT_ROOT ?? stats, "package.json"))("@playwright/test");
const {getFleetHistories, openHistoryFrame, resetHistoryCaches} = await import(join(stats, "src/client/api.ts"));
const {decodeFleetHistories} = await import(join(stats, "src/client/history.ts"));
const {HISTORY_CONTENT_TYPE, HISTORY_TAIL_TYPE} = await import(join(stats, "src/binary/history.ts"));
const {InstallationCore} = await import(join(stats, "src/core/installation/installation.ts"));
const {nodeSqlScopes} = await import(join(stats, "src/node/sql.ts"));
const {frame, sampleTimes} = await import(join(stats, "test/node/cadence.ts"));
const {historyRequest, ingestRequest, NOW_MS, openHarness} = await import(join(stats, "test/node/support.ts"));
const captures = join(stats, "test/ui/captures");
const hostsFile = join(captures, "threadripper/hosts.json");
const summaries = ["lisa", "m1-max", "sentry", "threadripper"].map(name => join(captures, name, "summary-1h.json"));
const base = resolve(".work/tmp");
mkdirSync(base, {recursive:true});
const dir = mkdtempSync(join(base, "checked-fleet-"));
const boot = "3f2a9c1e-8b7d-4c6a-9e5f-1a2b3c4d5e6f";
const harness = openHarness();
const originalFetch = globalThis.fetch;
let core = harness.core;
let now = NOW_MS;
const setNow = value => { now = value; harness.setNow(value); };
let browser;
try {
  const rows = JSON.parse(execFileSync("xsh", ["src/replay.xsh", "--", hostsFile, ...summaries], {encoding:"utf8"}));
  const inputs = rows.flatMap(row => [
    {selected:[], group:row.status, name:row.name, key:row.id, text:""},
    {selected:[row.status], group:row.status, name:row.name, key:row.id, text:row.name.toLowerCase()},
    {selected:["not-a-status"], group:row.status, name:row.name, key:row.id, text:row.id},
  ]);
  inputs.push(
    {selected:["online"], group:"online", name:"ΑΘΗΝΟΣ", key:"03", text:"ος"},
    {selected:["no samples"], group:"no samples", name:"İstanbul", key:"04", text:"i\u0307"},
    {selected:["retired"], group:"retired", name:"🌏", key:"XYZ", text:"XYZ"},
    {selected:["stale"], group:"stale", name:"🌏", key:"XYZ", text:"xyz"},
  );
  const inputFile = join(dir, "filter.json");
  writeFileSync(inputFile, JSON.stringify(inputs));
  const native = JSON.parse(execFileSync("xsh", ["tests/filter.xsh", "--", inputFile], {encoding:"utf8"}));
  browser = await chromium.launch({executablePath:process.env.CHROMIUM});
  assert.deepEqual(readFileSync("src/visible.generated.js"), readFileSync(process.env.XSH_FLEET_PREDICATE_JS));
  const page = await browser.newPage();
  const pageFile = join(dir, "fleet.html");
  execFileSync("xsh", ["fleet.xsh", "--", pageFile, hostsFile, ...summaries]);
  await page.goto(pathToFileURL(pageFile).href);
  const actual = await page.evaluate(cases => cases.map(row => matchesFleetRow(row.selected, row.group, row.name, row.key, row.text)), inputs);
  assert.deepEqual(actual, native);
  await page.evaluate(() => { window.fleetRows = [...document.querySelectorAll("tbody tr[data-key]")].map(row => ({...row.dataset})); });
  const compareView = async () => {
    const {cases, visible} = await page.evaluate(() => {
      const text = document.querySelector("input").value.trim().toLowerCase();
      const selected = [...document.querySelectorAll("[data-filter][aria-pressed=true]")].map(button => button.dataset.filter);
      const cases = window.fleetRows.map(({group, name, key}) => ({selected, group, name, key, text}));
      const visible = [...document.querySelectorAll("tbody tr[data-key]")].filter(row => row.getClientRects().length).map(row => row.dataset.key).sort();
      return {cases, visible};
    });
    writeFileSync(inputFile, JSON.stringify(cases));
    const accepted = JSON.parse(execFileSync("xsh", ["tests/filter.xsh", "--", inputFile], {encoding:"utf8"}));
    const expected = cases.filter((_, i) => accepted[i]).map(row => row.key).sort();
    assert.deepEqual(visible, expected);
  };
  await compareView();
  await page.getByRole("searchbox").fill("  SENTRY ");
  await compareView();
  await page.locator('[data-filter="stale"]').click();
  await compareView();
  await page.locator('[data-filter="online"]').click();
  await compareView();
  await page.locator("#clear").click();
  await compareView();
  await browser.close();
  browser = undefined;

  const samples = sampleTimes(NOW_MS + 60000, 30000, 123);
  const hosts = [];
  for (const name of ["lisa", "m1-max", "sentry", "threadripper"]) {
    const created = await core.createHost(name);
    assert.ok(created.ok);
    hosts.push(created.value);
  }
  async function upload(host, times) {
    const response = await core.fetch(ingestRequest(host.token, frame(host.hostId, boot, times)));
    assert.equal(response.status, 200);
  }
  for (const host of hosts) {
    for (let i = 0; i < 121; i += 8) {
      const batch = samples.slice(i, Math.min(121, i + 8)).filter((_, index) => i + index !== 80);
      setNow(batch.at(-1).atMs);
      await upload(host, batch);
    }
  }
  const compress = raw => raw.length ? brotliCompressSync(raw, {params:{[constants.BROTLI_PARAM_QUALITY]:5}}).length : 0;
  let tick = 0;
  let expected;
  let observed;
  let transferred = 0;
  let baseline = 0;
  let transferredDecoded = 0;
  let baselineDecoded = 0;
  const statuses = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, "https://installation");
    const hostId = url.pathname.split("/").at(-2);
    const response = await core.fetch(historyRequest(hostId, url.search.slice(1), Object.fromEntries(new Headers(init?.headers))));
    expected = await (await core.fetch(historyRequest(hostId, url.search.slice(1)))).arrayBuffer();
    const body = new Uint8Array(await response.clone().arrayBuffer());
    const full = new Uint8Array(expected);
    observed = {status:response.status, type:response.headers.get("content-type"), bytes:body.length};
    if (tick > 0 && tick <= 4) {
      statuses.push(observed.status);
      transferred += compress(body);
      baseline += compress(full);
      transferredDecoded += body.length;
      baselineDecoded += full.length;
    }
    return response;
  };
  const signal = new AbortController().signal;
  async function compare(host, range = "1h") {
    const value = await getFleetHistories(host.hostId, {range}, signal);
    assert.deepEqual(value, openHistoryFrame(expected, decodeFleetHistories).value);
    return {...observed, rows:value.summary.table.rows, times:value.summary.table.times};
  }
  for (; tick <= 4; tick++) {
    setNow(NOW_MS + tick * 15000);
    if (tick === 2 || tick === 4) {
      const index = tick === 2 ? 121 : 122;
      for (const host of hosts) await upload(host, [samples[index]]);
    }
    for (const host of hosts) {
      const response = await compare(host);
      if (tick === 0 && host === hosts[0]) assert.ok(response.times.some((time, index, times) => index > 0 && time - times[index - 1] > 30000));
      if (tick === 1 || tick === 3) assert.deepEqual([response.status, response.bytes], [204, 0]);
      if (tick === 2 || tick === 4) assert.deepEqual([response.status, response.type], [200, HISTORY_TAIL_TYPE]);
    }
  }
  setNow(NOW_MS + 75000);
  const coarseBefore = await compare(hosts[0], "24h");
  assert.deepEqual([coarseBefore.status, coarseBefore.type], [200, HISTORY_CONTENT_TYPE]);
  const late = {atMs:NOW_MS + 15000, monoMs:samples[120].monoMs + 15000};
  const bucket = Math.floor(late.atMs / 60000) * 60000;
  const rollupPayload = () => harness.db.prepare("SELECT payload FROM rollups WHERE host_id = ? AND resolution = '1m' AND bucket_ms = ?").get(hosts[0].hostId, bucket)?.payload;
  const beforeCorrection = rollupPayload();
  assert.ok(beforeCorrection);
  await upload(hosts[0], [late]);
  assert.notEqual(rollupPayload(), beforeCorrection);
  const rollup = await compare(hosts[0], "24h");
  assert.deepEqual([rollup.status, rollup.type], [200, HISTORY_CONTENT_TYPE]);
  const corrected = await compare(hosts[0]);
  assert.deepEqual([corrected.status, corrected.type], [200, HISTORY_CONTENT_TYPE]);
  core = new InstallationCore({sql:nodeSqlScopes(harness.db), clock:{now:() => now}, scheduler:harness.scheduler,
    operations:{invocation:() => {}, operation:() => {}}, probesServices:false}, {projects:() => "[]", deploymentsEnabled:() => false});
  core.initialize();
  setNow(NOW_MS + 90000);
  const restarted = await compare(hosts[0]);
  assert.deepEqual([restarted.status, restarted.type], [200, HISTORY_CONTENT_TYPE]);
  setNow(NOW_MS + 4000000);
  const expired = await compare(hosts[0]);
  assert.equal(expired.rows, 0);
  assert.ok(transferred * 2 <= baseline, `${transferred} transferred vs ${baseline} full`);
  console.log(JSON.stringify({predicateCases:inputs.length, hosts:hosts.length, polls:4, statuses, transferred, baseline, transferredDecoded, baselineDecoded, correction:corrected.status, serverRestart:restarted.status, rollup:rollup.status}));
} finally {
  globalThis.fetch = originalFetch;
  resetHistoryCaches();
  harness.close();
  await browser?.close();
  rmSync(dir, {recursive:true, force:true});
}
