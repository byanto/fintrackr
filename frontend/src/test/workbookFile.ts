import { strToU8, zipSync } from "fflate";

/** Writes small .xlsx files for the tests and the sample. All data in them is invented. */

/** A formula with the result the spreadsheet program saved, or without one. */
export interface Formula {
  formula: string;
  result?: number | string;
}

/** A cell written exactly as given, for values a spreadsheet program would not write itself. */
export interface RawCell {
  type: string;
  value: string;
  formula?: string;
}

/**
 * A number given as text to control the exact digits in the file. The format is a format code, or
 * the id of a format built into the file format, such as 14 for a date.
 */
export interface FormattedNumber {
  number: string;
  format?: string | number;
}

export type CellValue = string | number | FormattedNumber | { date: string } | Formula | RawCell;

/** Cells by reference, such as `{ F5: "Date" }`. */
export type SheetCells = Record<string, CellValue>;

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const CONTENT = "application/vnd.openxmlformats-officedocument.spreadsheetml";

/** A sheet is given as cells, or as the XML of its rows to control row numbers and references. */
export function workbookFile(sheets: Record<string, SheetCells | string>): Uint8Array<ArrayBuffer> {
  const names = Object.keys(sheets);
  const strings: string[] = [];
  const formats: (string | number)[] = ["General", "dd/mm/yyyy"];
  const files: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CONTENT}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CONTENT}.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${CONTENT}.sharedStrings+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CONTENT}.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${RELATIONSHIPS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${MAIN}" xmlns:r="${RELATIONSHIPS}"><sheets>${names.map((name, i) => `<sheet name="${escape(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${PACKAGE}/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${RELATIONSHIPS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="styles" Type="${RELATIONSHIPS}/styles" Target="styles.xml"/><Relationship Id="strings" Type="${RELATIONSHIPS}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
  };
  Object.values(sheets).forEach((cells, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] =
      `<worksheet xmlns="${MAIN}"><cols><col min="1" max="8" width="18" customWidth="1"/></cols><sheetData>${typeof cells === "string" ? cells : rowsXml(cells, strings, formats)}</sheetData></worksheet>`;
  });
  files["xl/sharedStrings.xml"] =
    `<sst xmlns="${MAIN}">${strings.map((text) => `<si><t>${escape(text)}</t></si>`).join("")}</sst>`;

  files["xl/styles.xml"] = stylesXml(formats);

  // A fixed date keeps the file identical from one run to the next.
  const mtime = "2026-01-01T00:00:00";
  return zipSync(
    Object.fromEntries(Object.entries(files).map(([path, xml]) => [path, strToU8(XML + xml)])),
    { mtime },
  );
}

/** One cell style per format. A format code gets its own id, counted from 164 as Excel does. */
function stylesXml(formats: (string | number)[]): string {
  const id = (format: string | number, i: number) =>
    typeof format === "number" ? format : 164 + i;
  const codes = formats.map((format, i) =>
    typeof format === "number"
      ? ""
      : `<numFmt numFmtId="${id(format, i)}" formatCode="${escape(format)}"/>`,
  );
  const styles = formats.map(
    (format, i) => `<xf numFmtId="${id(format, i)}" applyNumberFormat="1"/>`,
  );
  return `<styleSheet xmlns="${MAIN}"><numFmts>${codes.join("")}</numFmts><fonts count="1"><font/></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs>${styles.join("")}</cellXfs></styleSheet>`;
}

function rowsXml(cells: SheetCells, strings: string[], formats: (string | number)[]): string {
  const rows = new Map<number, [string, CellValue][]>();
  for (const [reference, value] of Object.entries(cells)) {
    const row = Number(reference.replace(/^[A-Z]+/, ""));
    rows.set(row, [...(rows.get(row) ?? []), [reference, value]]);
  }
  return [...rows]
    .sort(([a], [b]) => a - b)
    .map(([row, entries]) => {
      const sorted = entries.sort(([a], [b]) => a.localeCompare(b));
      return `<row r="${row}">${sorted.map(([at, value]) => cellXml(at, value, strings, formats)).join("")}</row>`;
    })
    .join("");
}

function cellXml(
  at: string,
  value: CellValue,
  strings: string[],
  formats: (string | number)[],
): string {
  if (typeof value === "string") {
    return `<c r="${at}" t="s"><v>${strings.push(value) - 1}</v></c>`;
  }
  if (typeof value === "number") return `<c r="${at}"><v>${value}</v></c>`;
  if ("number" in value) {
    const style = value.format === undefined ? "" : ` s="${formats.push(value.format) - 1}"`;
    return `<c r="${at}"${style}><v>${value.number}</v></c>`;
  }
  if ("date" in value) return `<c r="${at}" s="1"><v>${serialOf(value.date)}</v></c>`;
  if ("type" in value) {
    const formula = value.formula === undefined ? "" : `<f>${escape(value.formula)}</f>`;
    return `<c r="${at}" t="${value.type}">${formula}<v>${escape(value.value)}</v></c>`;
  }
  const formula = `<f>${escape(value.formula)}</f>`;
  if (value.result === undefined) return `<c r="${at}">${formula}</c>`;
  const type = typeof value.result === "string" ? ' t="str"' : "";
  return `<c r="${at}"${type}>${formula}<v>${escape(String(value.result))}</v></c>`;
}

function serialOf(date: string): number {
  return (Date.parse(`${date}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

function escape(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
}
