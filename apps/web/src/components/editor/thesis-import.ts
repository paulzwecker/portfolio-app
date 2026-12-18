import type { Section } from "./research-editor";

// A structured file can supply prose only. Resolve every key against the
// selected revision before replacing anything, even in a local draft.
export function readThesisMarkdown(
  text: string,
  company: string,
  stream: string,
  base: number,
  fields: Section[],
) {
  const [header, ...parts] = text
    .replaceAll("\r\n", "\n")
    .split(/^## [^\n]+\n<!-- section ([^\n]+) -->\n/gm);
  if (
    header.split("\n")[0] !==
      `<!-- portfolio-thesis ${company} ${stream} ${base} -->` ||
    parts.length < 2 ||
    !base
  )
    return null;
  const result = new Map<string, string>();
  for (let i = 0; i < parts.length; i += 2) {
    const key = parts[i],
      value = parts[i + 1].trim();
    const field = fields.find((f) => f.key === key);
    if (
      !field ||
      result.has(key) ||
      !value ||
      value.length > field.limit ||
      value.includes("<!-- section ") ||
      value.includes("<!-- portfolio-thesis ")
    )
      return null;
    result.set(key, value);
  }
  return fields.every((f) => !f.value.trim() || result.has(f.key))
    ? result
    : null;
}
