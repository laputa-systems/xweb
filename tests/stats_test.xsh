use stats
use view

const HOST = r"""{"hostId":"h","name":"node","createdAtMs":0,"online":true,"revoked":false,"lastReceivedAtMs":5}"""
const SERIES = r"""{"hostId":"h","kind":"summary","range":"1h","fromMs":0,"toMs":20,"stepMs":10,"points":[{"atMs":5,"cpuCount":4,"mem":{"total":8,"available":3},"load":{"one":1}},{"atMs":15,"cpuCount":4,"cpu":{"user":1.5,"system":3},"mem":{"total":8,"available":2},"load":{"one":1.2}}]}"""
pure hosts(entry: Str) -> Str { "{\"hosts\":[" + entry + "]}" }

test missing_samples_and_mixed_numeric_cells {
  let absent = stats.project(hosts(HOST), [])?[0]
  assert absent.status == .Online and absent.samples.is_empty()
  let samples = stats.project(hosts(HOST), [SERIES])?[0].samples
  assert samples[0].cpu == null and samples[0].memory == 62.5
  assert samples[1].cpu == 4.5 and samples[1].memory == 75.0
  assert view.number(null, "%")? == "—"
}

test invalid_identity_and_schema {
  assert stats.project(hosts(HOST + "," + HOST), []) is Err(_)
  assert stats.project(hosts(HOST), [SERIES, SERIES]) is Err(_)
  assert stats.project(hosts(""), [SERIES]) is Err(_)
  assert stats.project(hosts(HOST.replace("true", with: "1")), []) is Err(_)
  assert stats.project(hosts(HOST), [SERIES.replace("15,", with: "3,")]) is Err(_)
  assert stats.project(hosts(HOST), [SERIES.replace("summary", with: "disk")]) is Err(_)
}

test presentation_boundaries {
  assert view.escape("<script>\"&") == "&lt;script&gt;&quot;&amp;"
  let points: List[view.Reading] = [
    {at: 0, value: 10.0}, {at: 10, value: 20.0}, {at: 20, value: null},
    {at: 30, value: 65.0}, {at: 100, value: 50.0},
  ]
  assert view.line(points, 0, 100, 10)? == "M0 54L24 48M72 21M240 30"
}
