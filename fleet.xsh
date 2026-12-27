use stats
use view

pure button(label: Str, count: Int) -> Str {
  let value = view.escape(label)
  f"""<button type="button" aria-pressed="false" data-filter="{value}">{value} <b>{count}</b></button>"""
}

pure chart(row: stats.Row, points: List[view.Reading], title: Str) -> Result[Str, Error] {
  guard let start = row.start else { return Ok("") }
  guard let end = row.end else { return Ok("") }
  guard let step = row.step else { return Ok("") }
  let path = view.line(points, start, end, step)?
  return Ok("") when path == ""
  Ok(f"""<svg role="img" aria-label="{title}" viewBox="0 -2 240 64" preserveAspectRatio="none"><path d="{path}"/></svg>""")
}

pure render(row: stats.Row) -> Result[Str, Error] {
  let id = view.escape(row.id)
  let parent = view.escape(row.parent ?? "")
  let name = view.escape(row.name)
  let status = f"{row.status}"
  let latest = if row.samples.is_empty() { null } else { row.samples[-1] }
  let cpu = if latest == null { null } else { latest.cpu }
  let memory = if latest == null { null } else { latest.memory }
  let load = if latest == null { null } else { latest.load }
  let cpu_line = chart(row, [view.Reading(at: s.at, value: s.cpu) for s in row.samples], "CPU use over one hour")?
  let memory_line = chart(row, [view.Reading(at: s.at, value: s.memory) for s in row.samples], "Memory use over one hour")?
  let processor = if let cores = row.cores { f"{cores} logical CPUs" } else { "No summary" }
  let cpu_text = view.number(cpu, "%")?
  let memory_text = view.number(memory, "%")?
  let load_text = view.number(load, "")?
  Ok(f"""
    <tr data-group="{status}" data-key="{id}" data-name="{name}" data-parent="{parent}">
      <th scope="row"><details><summary>{name}</summary><small>{processor} · {row.samples.len()} samples</small><code>{id}</code></details><button type="button" aria-expanded="false" hidden></button></th>
      <td><span class="badge">{status}</span></td>
      <td><strong>{cpu_text}</strong>{cpu_line}</td>
      <td><strong>{memory_text}</strong>{memory_line}</td>
      <td>{load_text}</td>
    </tr>
    """)
}

cli main(output: Path, hosts: Path, replay: Str = "", ...summaries: List[Path]) {
  var inputs: List[Str] = []
  for file in summaries { inputs += [file.read_text()?] }
  let rows = stats.project(hosts.read_text()?, inputs)?
  var filters = ""
  let choices: List[stats.HostStatus] = [.Online, .Stale, .Offline, .Unknown, .Empty, .Revoked, .Retired]
  for label in choices {
    let count = [r for r in rows if r.status == label].len()
    filters += button(f"{label}", count)
  }
  var body: List[Str] = []
  for row in rows { body += [render(row)?] }
  let content = body.join("\n")
  let css = p"src/fleet.css".read_text()?
  let predicate = p"src/visible.generated.js".read_text()?
  let adapter = p"src/table.js".read_text()?
  let script = f"\"use strict\";\nconst matchesFleetRow = {predicate};\n{adapter}"
  let styles = bytes.from_text(css).sha256().base64()
  let code = bytes.from_text(script).sha256().base64()
  output.write_atomic(f"""
    <!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'self'; style-src 'sha256-{styles}'; script-src 'sha256-{code}'; base-uri 'none'; form-action 'none'">
    <title>Stats · Fleet</title><style>{css}</style></head>
    <body><main data-page-size="10" data-replay="{view.escape(replay)}">
    <header><span>STATS / HOSTS</span><span>CAPTURE · 1 HOUR</span></header>
    <div><h1>Fleet</h1><p>Latest readings and one-hour trends. Gaps indicate missing observations.</p></div>
    <div class="toolbar"><div role="group" aria-label="Filter by status">{filters}</div>
    <input type="search" aria-label="Search hosts" placeholder="Search name or ID"></div>
    <div class="frame" tabindex="0" role="region" aria-label="Host readings">
    <table aria-label="Fleet hosts"><thead><tr><th aria-sort="none"><button class="sort" id="sort">Host ↕</button></th>
    <th>Status</th><th>CPU</th><th>Memory</th><th>Load · 1m</th></tr></thead>
    <tbody>{content}</tbody>
    <tbody aria-label="Hosts not reporting" hidden><tr><th colspan="5">Hosts not reporting</th></tr></tbody></table></div>
    <footer><output aria-live="polite"></output><button id="clear">Clear filters</button>
    <button id="prev">Previous</button><button id="next">Next</button></footer>
    </main><script>{script}</script></body></html>
    """)
}
