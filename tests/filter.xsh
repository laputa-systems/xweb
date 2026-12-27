type Input = {selected: List[Str], group: Str, name: Str, key: Str, text: Str}

pure visible(selected: List[Str], group: Str, name: Str, key: Str, text: Str) -> Bool {
  (selected.len() == 0 or group in selected) and (text in name.lower() or text in key)
}

cli main(file: Path) {
  let inputs = json.decode(file.read_text()?)?.require(List[Input])?
  print (json.encode([visible(i.selected, i.group, i.name, i.key, i.text) for i in inputs])?)
}
