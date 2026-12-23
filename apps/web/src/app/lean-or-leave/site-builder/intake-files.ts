// Read only scalar cells from the first sheet. No workbook code or links run.
const maxBytes = 2_000_000;
const maxCells = 20;
export const rowLimit = 500;
export type Row = { line: number; cells: string[] };
function append(rows: Row[], line: number, cells: string[]) {
  if (!cells.some((c) => c.trim())) return;
  if (cells.length > maxCells || rows.length > rowLimit)
    throw new Error("Import up to 500 data rows and 20 columns at a time.");
  if (
    cells.some(
      (c) =>
        c.length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(c),
    )
  )
    throw new Error("Invalid cell in row " + line + ".");
  rows.push({ line, cells: cells.map((c) => c.trim()) });
}

export function csvRows(text: string): Row[] {
  const csv = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trimStart();
  const header = csv.split("\n", 1)[0];
  const delimiter = header.includes(";")
    ? ";"
    : header.includes("\t")
      ? "\t"
      : ",";
  const rows: Row[] = [];
  let line = 1,
    start = 1,
    quoted = false,
    closed = false,
    cell = "",
    row: string[] = [];
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (quoted) {
      if (c === '"') {
        if (csv[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else {
        cell += c;
        if (c === "\n") line++;
      }
    } else if (c === delimiter || c === "\n") {
      row.push(cell);
      if (row.length > maxCells)
        throw new Error("Too many columns in row " + start + ".");
      cell = "";
      closed = false;
      if (c === "\n") {
        append(rows, start, row);
        row = [];
        start = ++line;
      }
    } else if (c === '"' && !cell && !closed) quoted = true;
    else if (c === '"' || (closed && c.trim()))
      throw new Error("Quotation marks in row " + line + " needs checking.");
    else cell += c;
  }
  if (quoted)
    throw new Error("Quotation marks in row " + start + " need closing.");
  append(rows, start, [...row, cell]);
  return rows;
}

const utf8 = new TextDecoder("utf-8", { fatal: true });
function elements(node: Document | Element, tag: string) {
  return Array.from(node.getElementsByTagNameNS("*", tag));
}
function xml(bytes: Uint8Array | undefined) {
  if (!bytes) throw new Error("Missing worksheet or link.");
  const text = utf8.decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(text))
    throw new Error("Unsupported XML declaration.");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (elements(doc, "parsererror").length)
    throw new Error("Invalid XLSX structure.");
  return doc;
}

export async function sheetRows(bytes: Uint8Array): Promise<Row[]> {
  const { unzipSync } = await import("fflate");
  const entries = new Set<string>();
  let total = 0;
  const files = unzipSync(bytes, {
    filter({ name, size, originalSize }) {
      if (
        entries.size >= 200 ||
        entries.has(name) ||
        !Number.isSafeInteger(originalSize) ||
        (total += Math.max(size, originalSize)) > 8_000_000
      )
        throw new Error("The workbook is too large or ambiguous.");
      entries.add(name);
      if (
        /^xl\/(externalLinks\/|vbaProject|connections\.xml|queryTables\/)/i.test(
          name,
        )
      )
        throw new Error("Use a workbook without external data or macros.");
      return /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(
        name,
      );
    },
  });
  const workbook = xml(files["xl/workbook.xml"]);
  const sheet = elements(workbook, "sheet")[0];
  const relation = sheet?.getAttribute("r:id");
  const links = elements(
    xml(files["xl/_rels/workbook.xml.rels"]),
    "Relationship",
  );
  if (links.some((link) => link.getAttribute("TargetMode") === "External"))
    throw new Error("Use a workbook without external data.");
  const target = links
    .find((e) => e.getAttribute("Id") === relation)
    ?.getAttribute("Target");
  if (
    !relation ||
    !target ||
    !/^(?:\/xl\/)?worksheets\/sheet\d+\.xml$/.test(target) ||
    sheet.getAttribute("state") === "hidden" ||
    sheet.getAttribute("state") === "veryHidden"
  )
    throw new Error("The first sheet must be a visible worksheet.");
  const doc = xml(
    files[target.startsWith("/") ? target.slice(1) : "xl/" + target],
  );
  if (
    ["row", "col"].some((tag) =>
      elements(doc, tag).some((el) =>
        ["true", "1"].includes(el.getAttribute("hidden") ?? ""),
      ),
    )
  )
    throw new Error("Check and unhide all rows and columns before importing.");
  if (elements(doc, "f").length)
    throw new Error("Convert formulas to values before importing.");
  const stringFile = files["xl/sharedStrings.xml"];
  const strings = stringFile
    ? elements(xml(stringFile), "si").map((s) => s.textContent ?? "")
    : [];
  const rows: Row[] = [];
  for (const [index, row] of elements(doc, "row").entries()) {
    const line = Number(row.getAttribute("r") || index + 1);
    const cells: string[] = [];
    for (const c of elements(row, "c")) {
      const t = c.getAttribute("t") ?? "n";
      const v = elements(c, "v")[0]?.textContent ?? "";
      const value = t === "inlineStr" ? elements(c, "is")[0]?.textContent : v;
      if (!value) continue;
      const ref = c.getAttribute("r") ?? "";
      if (
        !/^[A-T]\d+$/.test(ref) ||
        !["s", "str", "inlineStr", "n"].includes(t)
      )
        throw new Error(
          "Cell type or column in row " + line + " is unsupported.",
        );
      const col = ref.charCodeAt(0) - 65;
      if (cells[col] !== undefined)
        throw new Error("Duplicate cell in row " + line + ".");
      if (t === "s" && (!/^\d+$/.test(v) || strings[Number(v)] === undefined))
        throw new Error("Missing text in row " + line + ".");
      cells[col] = t === "s" ? strings[Number(v)] : value;
    }
    append(
      rows,
      line,
      Array.from(cells, (x) => x ?? ""),
    );
  }
  return rows;
}

export async function readRows(file: File) {
  if (file.size > maxBytes) throw new Error("Choose a file up to 2 MB.");
  const data = new Uint8Array(await file.arrayBuffer());
  if (/\.xlsx$/i.test(file.name)) return sheetRows(data);
  if (!/\.csv$/i.test(file.name))
    throw new Error("Only CSV and XLSX are supported.");
  let text: string;
  try {
    text = utf8.decode(data);
  } catch {
    throw new Error("Save the CSV file as UTF-8.");
  }
  return csvRows(text);
}
