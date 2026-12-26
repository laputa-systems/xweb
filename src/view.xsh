##! Render text and one-hour timelines. Only numeric coordinates enter SVG paths.

## Escape HTML text or a double-quoted attribute.
export pure escape(text: Str) -> Str {
  text.replace("&", with: "&amp;").replace("<", with: "&lt;").replace(">", with: "&gt;").replace("\"", with: "&quot;")
}

## A reading with a missing value breaks the line.
export type Reading = {at: Int, value: Float?}

## Map actual timestamps onto a shared 0–100 percent scale.
export pure line(points: List[Reading], start: Int, end: Int, step: Int) -> Result[Str, Error] {
  var previous: Int? = null
  var pieces: List[Str] = []
  for p in points {
    guard let value = p.value else {
      previous = null
      continue
    }
    let x = ((p.at - start).float() * 240.0 / (end - start).float()).round()?
    let y = ((100.0 - value) * 0.6).round()?
    let op = if previous == null or p.at - previous > step * 2 { "M" } else { "L" }
    pieces += [f"{op}{x} {y}"]
    previous = p.at
  }
  Ok(pieces.join(""))
}

## Render a metric with one fractional digit and a gap for missing data.
export pure number(value: Float?, unit: Str) -> Result[Str, Error] {
  guard let n = value else { return Ok("—") }
  let scaled = (10.0 * n).round()?
  Ok(f"{scaled / 10}.{scaled % 10}{unit}")
}
