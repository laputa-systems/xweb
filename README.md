# XWeb

Build an interactive Stats Fleet snapshot from the existing host list and
one-hour telemetry captures. XSH validates the input, joins by host ID,
computes status and usage, and renders HTML and SVG. Open the result offline.
A small [DOM adapter](src/table.js) handles multi-status filtering, name and
ID search, name sort and pages of ten reporting hosts. Expand a host to
see its online guests. A guest whose parent is filtered out appears on
its own. Grouping is one level deep. Hosts that are not reporting stay
visible below the current page when they match the filters. Browser interaction is still
handwritten JavaScript. There is no browser compiler yet.

## Render the Stats captures

Use XSH [09482c731](https://github.com/laputa-systems/xsh/commit/09482c73153eccec520994b47082c0489a7b83e7)
and a [Stats checkout](https://github.com/joshuarli/stats/tree/1c0074253721bcfbf96ac3b85a5e815520ec1c02).
Run from this repository root. The build uses only XSH and local files.

```sh
export STATS_ROOT="$HOME/repos/stats"
captures="$STATS_ROOT/cloudflare/test/ui/captures"
mkdir -p .work/tmp
xsh fleet.xsh -- .work/tmp/fleet.html "$captures/threadripper/hosts.json" "$captures"/*/summary-1h.json
```

Open `.work/tmp/fleet.html`. Select a host name for its ID, logical CPU
count and sample count. The plots use elapsed time across each capture's
window. CPU is user plus system. Memory is the percentage of total bytes
unavailable. Latest values are from each host's last point. Missing CPU or
a gap longer than two sampling steps breaks the line. No summary leaves
the metrics blank or marked with a dash. Stale hosts retain their last readings.

The first input is the JSON response shape of `/api/v1/hosts`. Additional
inputs are raw one-hour summary files, at most one per known host. The
renderer rejects unknown identities and malformed readings before replacing
the output. Use a separate output path. Treat generated pages as private
telemetry. The default snapshot makes no network requests or changes to Stats.

## Verify

```sh
xsht test
STATS_ROOT="$STATS_ROOT" node tests/fleet.mjs
```

Only the differential browser test needs Node 26, the Stats checkout's
installed Playwright and a local Chromium. Set `CHROMIUM` to override the
Playwright executable. The test imports Stats's own status and metric
functions. It exercises real captures and synthetic pagination, missing
data and hostile text in an offline browser.

See the [roadmap](docs/roadmap.md) for the next browser boundary.

## Replay projected captures

The snapshot can poll a same-origin static replay file every 15 seconds. Generate
both files from local captures, serve their directory with a local HTTP server,
and open the page through that server:

```sh
xsh fleet.xsh -- .work/tmp/fleet.html "$captures/threadripper/hosts.json" "$captures"/*/summary-1h.json --replay /fleet.json
xsh src/replay.xsh -- "$captures/threadripper/hosts.json" "$captures"/*/summary-1h.json > .work/tmp/fleet.next.json
mv .work/tmp/fleet.next.json .work/tmp/fleet.json
```

Replace `fleet.json` with another projection to replay an update. XSH validates
the original capture and supplies display records; the browser validates each
response before applying it. Failed or superseded requests leave the last good
view in place. The page stops its polling on navigation. The file contains
telemetry and must be served only on a trusted local interface.

The replay currently sends a complete display projection on every poll. It
is not yet the incremental history protocol or transfer comparison in the
roadmap, and browser interaction remains handwritten JavaScript.

```sh
STATS_ROOT="$STATS_ROOT" node tests/replay.mjs
```
