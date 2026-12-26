##! Project a Stats hosts response and raw one-hour summaries into dashboard rows.

## Labels used by the Stats Fleet page.
export enum HostStatus: Str {
  Online = "online",
  Offline = "offline",
  Stale = "stale",
  Unknown = "unknown",
  Empty = "no samples",
  Revoked = "revoked",
  Retired = "retired",
}
enum Freshness: Str {
  Reporting = "reporting",
  OfflineState = "offline",
  Waiting = "awaiting-first-observation",
  StaleState = "stale",
  UnknownState = "unknown",
}
type Profile = {state: Freshness}
type Retirement = {atMs: Int, reason: Str}
type Host = {
  hostId: Str, name: Str, createdAtMs: Int, revoked: Bool, online: Bool,
  lastReceivedAtMs: Int?, freshness: Profile?, retired: Retirement?, guestOf: Str?,
}
type Hosts = {hosts: List[Host]}
type Number = Union[Int, Float]
type Cpu = {user: Number, system: Number}
type Memory = {total: Int, available: Int}
type Load = {one: Number}
type Point = {atMs: Int, cpu: Cpu?, cpuCount: Int, mem: Memory, load: Load}
enum SeriesKind: Str { Summary = "summary" }
enum Window: Str { Hour = "1h" }
type History = {hostId: Str, kind: SeriesKind, range: Window, fromMs: Int, toMs: Int, stepMs: Int, points: List[Point]}

## Time and utilization values for one plotted sample.
export type Sample = {at: Int, cpu: Float?, memory: Float, load: Float}
## Only fields used by the view cross the browser boundary.
export type Row = {id: Str, parent: Str?, name: Str, status: HostStatus, samples: List[Sample], cores: Int?, step: Int?, start: Int?, end: Int?}

pure status(host: Host) -> HostStatus {
  if host.retired != null { return .Retired }
  if host.revoked { return .Revoked }
  if let profile = host.freshness {
    match profile.state {
      OfflineState => { return .Offline }
      UnknownState => { return .Unknown }
      Waiting => { return .Empty }
      StaleState => { return .Stale }
      Reporting => {}
    }
  }
  if host.online { .Online } else if host.lastReceivedAtMs == null { .Empty } else { .Stale }
}

pure decimal(n: Number) -> Float {
  if n is Int { n.float() } else { n }
}

pure row(host: Host, series: History?) -> Result[Row, Error] {
  var samples: List[Sample] = []
  var cores: Int? = null
  var step: Int? = null
  var start: Int? = null
  var end: Int? = null
  if let history = series {
    fail "invalid summary time window" unless history.stepMs > 0 and history.stepMs <= 3600000 and history.fromMs >= 0 and history.fromMs < history.toMs and history.toMs <= 9007199254740991
    step = history.stepMs
    start = history.fromMs
    end = history.toMs
    var previous = -1
    for p in history.points {
      fail "invalid timestamp" unless p.atMs > previous and p.atMs >= history.fromMs and p.atMs <= history.toMs
      previous = p.atMs
      fail "invalid memory" unless p.mem.total > 0 and p.mem.available >= 0 and p.mem.available <= p.mem.total
      let cpu = if let split = p.cpu { decimal(split.user) + decimal(split.system) } else { null }
      let load = decimal(p.load.one)
      fail "invalid usage" unless (cpu == null or (cpu >= 0.0 and cpu <= 100.01)) and load >= 0.0 and p.cpuCount > 0
      let memory = (p.mem.total - p.mem.available).float() / p.mem.total.float() * 100.0
      samples += [Sample(at: p.atMs, cpu:, memory:, load:)]
      cores = p.cpuCount
    }
  }
  Ok(Row(id: host.hostId, parent: host.guestOf, name: host.name, status: status(host), samples:, cores:, step:, start:, end:))
}

## Join by host identity. A missing series stays unavailable.
export pure project(source: Str, summaries: List[Str]) -> Result[List[Row], Error] {
  let hosts = json.decode(source)?.require(Hosts)?.hosts
  var series: Map[Str, History] = {}
  for text in summaries {
    let history = json.decode(text)?.require(History)?
    fail "duplicate history" when history.hostId in series
    series[history.hostId] = history
  }
  var seen: Set[Str] = set.empty()
  var rows: List[Row] = []
  for host in hosts {
    fail "empty or duplicate host ID" when host.hostId == "" or host.hostId in seen
    seen = seen.add(host.hostId)
    rows += [row(host, series.get(host.hostId) ?? null)?]
  }
  for entry in series {
    fail "history for an unknown host" unless entry.key in seen
  }
  Ok(rows)
}
