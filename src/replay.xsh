use stats
use view

type Display = {id: Str, parent: Str?, name: Str, status: stats.HostStatus, processor: Str, cpu: Str, memory: Str, load: Str, cpuPath: Str, memoryPath: Str}

pure timeline(row: stats.Row, points: List[view.Reading]) -> Result[Str, Error] {
  guard let start = row.start else { return Ok("") }
  guard let end = row.end else { return Ok("") }
  guard let step = row.step else { return Ok("") }
  view.line(points, start, end, step)
}

cli main(hosts: Path, ...summaries: List[Path]) {
  var inputs: List[Str] = []
  for file in summaries { inputs += [file.read_text()?] }
  let rows = stats.project(hosts.read_text()?, inputs)?
  var display: List[Display] = []
  for row in rows {
    let latest = if row.samples.is_empty() { null } else { row.samples[-1] }
    let processor = if let cores = row.cores { f"{cores} logical CPUs" } else { "No summary" }
    let cpu = if latest == null { null } else { latest.cpu }
    let memory = if latest == null { null } else { latest.memory }
    let load = if latest == null { null } else { latest.load }
    display += [Display(id: row.id, parent: row.parent, name: row.name, status: row.status, processor: f"{processor} · {row.samples.len()} samples", cpu: view.number(cpu, "%")?, memory: view.number(memory, "%")?, load: view.number(load, "")?, cpuPath: timeline(row, [view.Reading(at: s.at, value: s.cpu) for s in row.samples])?, memoryPath: timeline(row, [view.Reading(at: s.at, value: s.memory) for s in row.samples])?)]
  }
  print (json.encode(display)?)
}
