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
