# XWeb roadmap

Work on the Stats vertical slice during XSH stabilization. Follow the
[Fleet Creed](https://github.com/laputa-systems/stuff/blob/main/docs/charter.md).
Keep the current Stats frontend and its browser journeys as the reference.

1. **Fleet snapshot.** The first slice uses real captures and groups
   online guests under their hosts. Extend the comparison to missing and partial telemetry, time ranges,
   aligned gaps, sorting and focus restoration. Compare the same view and
   data against Stats for build time, bytes, browser memory and input latency.
2. **Live Fleet.** Exercise a read-only replay endpoint before any live
   service. Validate responses at runtime, preserve the last good view on
   failure and ignore late responses after cancellation or navigation.
   Verify repeated mount and disposal releases every listener, timer and request.
3. **Remove the handwritten browser adapter.** The page embeds a checked
   predicate for status and text. The XSH test emitter still fixes the
   signature and compiles a separate fixture. Next, compile the actual
   predicate from a shared XSH module. Demand checked parameters, record
   fields, lists and control flow from grouping and paging. Reject unsupported
   operations and host effects before emitting JavaScript. Compare values,
   Unicode, overflow and failures against XSH and Chromium on each step.
4. **Reuse.** Run the dashboard async combobox fixtures, including repeated
   queries, failed searches and IME composition. Compare the same primitives
   on the Boss outbox with log delivery before and after acknowledgement.

## Application capabilities

Use Solid 2 and Effect as independent references. Test each behavior on the
same workload before moving its implementation out of the adapter.

| Capability | First consumer and acceptance check |
| --- | --- |
| Typed HTML and direct DOM updates | Stats Fleet renders the same accessible names on first load and refresh. Unchanged rows retain focus, expansion and node identity. |
| Fine-grained reactivity and transactions | Update a host and its guests together. Observe no intermediate totals or duplicate notifications. A failed update leaves the previous view intact. |
| Asynchronous resources and cancellation | Replay late searches in the UI Dashboard combobox. The latest query wins, composition survives and disposal releases listeners, timers and requests. |
| Structured concurrency and typed services | Cancel a Boss outbox operation during delivery. Its children finish cleanup, retries preserve acknowledgement and errors remain distinguishable. |
| Schemas and RPC | Reject malformed Stats payloads on both sides of the boundary. Verify server authorization independently of browser types and exercise denial, timeout and retry. |

Keep XTS compatibility independent. The port can progress during stabilization
without new syntax. Production promotion still requires consumer qualification.

## Stats parity

Compare against [Stats c3b8d491](https://github.com/joshuarli/stats/commit/c3b8d491f010f22bdcddce1c4091ddeacff9f5c0).
These are reported production references. XWeb's offline snapshot has no
comparable network result yet. Replay identical hosts, event pages, ranges
and compression settings. Aim for approximately the incumbent costs while
rendering the same data.

| First visit | Compressed API bodies |
| --- | ---: |
| stats service, 7 days | 2.0 MB |
| stuff service, 7 days | 1.4 MB |
| stuff service, 24 hours | 420 KB |
| agent-admit service, 24 hours | 180 KB |
| Services list, 24 hours | 28 KB |

Report page assets separately (107–182 KB cold, under 1 KB on reload).
Count decoded bytes too. The seven-day reference expands to 14–19 MB for
up to 30,000 events. Check that pagination does not repeat summaries,
a refresh requests services once per host and unchanged rows retain their
DOM nodes. Compare time to useful content on the same machine. The roughly
2.5 s stuff reading on a busy Mac is indicative only.

For live Fleet, follow [STA-163](https://github.com/joshuarli/stats/blob/c3b8d491f010f22bdcddce1c4091ddeacff9f5c0/TODO.md#sta-163--p3--live-refresh-downloads-whole-histories-again).
Replay a visible one-hour window with 15 s polls and 30 s uploads. Require
no history body on idle polls and at least halve the reported 290 KB/min
on the same hosts. Compare every refresh with an independent full read,
including expiry, late samples, gaps and rebuilt rollups.
