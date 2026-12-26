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
3. **Remove the handwritten browser adapter.** Use the existing XSH checker
   and verified lowering to qualify a small JavaScript target against this
   view. Keep host-only operations out of the browser. Check overflow, Unicode,
   missing values and error propagation against XSH. Keep DOM updates local
   and retain browser parity through the switch. Report compiler gaps to XSH.
4. **Reuse.** Run the dashboard async combobox fixtures, including repeated
   queries, failed searches and IME composition. Compare the same primitives
   on the Boss outbox with log delivery before and after acknowledgement.

Keep XTS compatibility work independent. New language syntax, a generic
framework and a production cutover each require a separate decision.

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
