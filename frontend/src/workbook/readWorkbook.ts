import { strFromU8, unzipSync } from "fflate";
import { columnLetters, columnNumber } from "./columns";
import { dateStylesOf } from "./dateStyles";

/**
 * Reads the cells of an .xlsx file. The file is a zip archive of XML documents. A number is
 * returned as the characters stored in the XML, so whoever uses it decides how to round it.
 */

export type Cell =
  /**
   * `raw` is a valid decimal number without a plus sign, which big.js would refuse. `formula` is
   * what it was calculated with, if anything. `isDate` tells whether it is shown as a date or time.
   */
  | { kind: "number"; raw: string; formula: string | undefined; isDate: boolean }
  | { kind: "text"; text: string }
  /** A filled cell without a usable number or text. `problem` completes "Cell F5 ...". */
  | { kind: "unusable"; problem: string };

export interface Row {
  /** The row number the spreadsheet program shows, starting at 1. */
  number: number;
  /** The filled cells by column letter. An empty cell is absent. */
  cells: ReadonlyMap<string, Cell>;
}

export interface Workbook {
  sheetNames: readonly string[];
  /** Whether day numbers count from 1904 instead of 1900, an old Excel for Mac setting. */
  countsFrom1904: boolean;
  /** The filled rows of a sheet, or undefined when the workbook has no sheet of that name. */
  readSheet(name: string): Row[] | undefined;
}

/** The file cannot be read as an .xlsx workbook. */
export class UnreadableWorkbookError extends Error {}

const WORKBOOK = "xl/workbook.xml";
const RELATIONSHIPS = "xl/_rels/workbook.xml.rels";
const SHARED_STRINGS = "xl/sharedStrings.xml";
const STYLES = "xl/styles.xml";

/** The parts of a workbook its cells point to. */
interface CellContext {
  strings: readonly string[];
  dateStyles: ReadonlySet<number>;
}

export function readWorkbook(bytes: Uint8Array): Workbook {
  const parts = unzip(bytes, [WORKBOOK, RELATIONSHIPS, SHARED_STRINGS, STYLES]);
  const workbook = parts.get(WORKBOOK);
  const relationships = parts.get(RELATIONSHIPS);
  if (workbook === undefined || relationships === undefined) {
    throw new UnreadableWorkbookError("This file is not an .xlsx workbook.");
  }

  const pathById = new Map(
    elements(relationships, "Relationship").map((relationship) => [
      relationship.getAttribute("Id"),
      pathInArchive(relationship.getAttribute("Target") ?? ""),
    ]),
  );
  const pathByName = new Map(
    elements(workbook, "sheet").map((sheet) => [
      sheet.getAttribute("name") ?? "",
      pathById.get(relationshipId(sheet)),
    ]),
  );
  const context: CellContext = {
    strings: elements(parts.get(SHARED_STRINGS), "si").map(textOf),
    dateStyles: dateStylesOf(parts.get(STYLES)),
  };
  const date1904 = elements(workbook, "workbookPr")[0]?.getAttribute("date1904");

  return {
    sheetNames: [...pathByName.keys()],
    countsFrom1904: date1904 === "1" || date1904 === "true",
    readSheet(name) {
      const path = pathByName.get(name);
      if (!pathByName.has(name)) return undefined;
      const sheet = path && unzip(bytes, [path]).get(path);
      if (!sheet) throw damaged(`the content of the sheet ${name} is missing`);
      return readRows(sheet, context);
    },
  };
}

/**
 * Row numbers and cell references are both optional in the file, but the row number is what a
 * dividend is traced back to. It comes from whichever is present. If they contradict each other,
 * no source reference can be trusted, so the workbook is refused.
 */
function readRows(sheet: Document, context: CellContext): Row[] {
  const sharedFormulas = new Map<string, string>();
  let previous = 0;
  return elements(sheet, "row").map((row) => {
    const cellElements = elements(row, "c");
    const references = cellElements.map(cellReference);
    const number =
      declaredRowNumber(row) ?? references.find((reference) => reference)?.row ?? previous + 1;
    if (number <= previous) throw damaged(`row ${number} comes after row ${previous}`);
    previous = number;

    const cells = new Map<string, Cell>();
    const seen = new Set<number>();
    let column = 0;
    cellElements.forEach((element, index) => {
      const reference = references[index];
      if (reference && reference.row !== number) {
        throw damaged(`row ${number} contains a cell named ${element.getAttribute("r")}`);
      }
      column = reference?.column ?? column + 1;
      const letters = columnLetters(column);
      if (seen.has(column)) throw damaged(`the cell ${letters}${number} appears twice`);
      seen.add(column);
      const cell = readCell(element, context, sharedFormulas);
      if (cell !== undefined) cells.set(letters, cell);
    });
    return { number, cells };
  });
}

function declaredRowNumber(row: Element): number | undefined {
  const declared = row.getAttribute("r");
  if (declared === null) return undefined;
  if (!/^[1-9]\d*$/.test(declared)) throw damaged(`it has a row numbered "${declared}"`);
  return Number(declared);
}

function cellReference(cell: Element): { column: number; row: number } | undefined {
  const reference = cell.getAttribute("r");
  if (reference === null) return undefined;
  const [, letters, row] = /^([A-Z]+)([1-9]\d*)$/.exec(reference) ?? [];
  if (letters === undefined) throw damaged(`it has a cell named "${reference}"`);
  return { column: columnNumber(letters), row: Number(row) };
}

function readCell(
  element: Element,
  { strings, dateStyles }: CellContext,
  sharedFormulas: Map<string, string>,
): Cell | undefined {
  const type = element.getAttribute("t") ?? "n";
  if (type === "inlineStr") return textCell(textOf(element));

  const value = elements(element, "v")[0]?.textContent.trim() ?? "";
  const formulaElement = elements(element, "f")[0];
  const formula = formulaElement && formulaText(formulaElement, sharedFormulas);
  if (value === "") {
    // A formula whose result is an empty text has type "str". That is a result.
    return formula === undefined || type === "str"
      ? undefined
      : unusable("is a formula without a saved result");
  }

  switch (type) {
    case "n":
      if (!isNumber(value)) return unusable(`contains "${value}", which is not a valid number`);
      return {
        kind: "number",
        raw: value.replace(/^\+/, ""),
        formula,
        isDate: dateStyles.has(Number(element.getAttribute("s") ?? 0)),
      };
    case "s": {
      const text = strings[Number(value)];
      return text === undefined
        ? unusable("refers to a text that is missing from the workbook")
        : textCell(text);
    }
    case "str":
      return textCell(value);
    case "b":
      return unusable(
        `is the logical value ${value === "0" || value === "false" ? "FALSE" : "TRUE"}`,
      );
    case "e":
      return unusable(`shows the error ${value}`);
    default:
      return unusable(`has the unsupported cell type "${type}"`);
  }
}

/**
 * A formula copied down a column can be written once and shared by its position. The other cells
 * then get the first one's text. Its row numbers are off, but its columns are right.
 */
function formulaText(element: Element, sharedFormulas: Map<string, string>): string {
  const shared = element.getAttribute("t") === "shared" ? element.getAttribute("si") : null;
  if (shared === null) return element.textContent;
  if (element.textContent !== "") sharedFormulas.set(shared, element.textContent);
  return sharedFormulas.get(shared) ?? "";
}

/** A decimal number as the file format defines it. `Number` alone would also accept " " and "0x1F". */
function isNumber(text: string): boolean {
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text) && Number.isFinite(Number(text));
}

function unusable(problem: string): Cell {
  return { kind: "unusable", problem };
}

function damaged(reason: string): UnreadableWorkbookError {
  return new UnreadableWorkbookError(
    `This workbook is damaged: ${reason}. Open it in your spreadsheet program, save it again and try the new file.`,
  );
}

function textCell(text: string): Cell | undefined {
  const trimmed = text.trim();
  return trimmed === "" ? undefined : { kind: "text", text: trimmed };
}

function unzip(bytes: Uint8Array, paths: readonly string[]): Map<string, Document> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (file) => paths.includes(file.name) });
  } catch (cause) {
    throw new UnreadableWorkbookError("This file is not an .xlsx workbook.", { cause });
  }
  return new Map(Object.entries(files).map(([path, file]) => [path, parseXml(file)]));
}

function parseXml(file: Uint8Array): Document {
  const document = new DOMParser().parseFromString(strFromU8(file), "application/xml");
  if (elements(document, "parsererror").length > 0) {
    throw damaged("part of it is not valid XML");
  }
  return document;
}

/** The descendants with a tag name, whatever XML namespace prefix the program wrote. */
function elements(parent: Document | Element | undefined, name: string): Element[] {
  return parent === undefined ? [] : [...parent.getElementsByTagNameNS("*", name)];
}

/** The text of a cell, which is split into several runs when parts of it are formatted. */
function textOf(element: Element): string {
  return elements(element, "t")
    .filter((run) => run.parentElement?.localName !== "rPh") // Pronunciation hints, not content.
    .map((run) => run.textContent)
    .join("");
}

/** The `r:id` attribute, told apart from other ids by having a namespace. */
function relationshipId(sheet: Element): string | null {
  const attribute = [...sheet.attributes].find((a) => a.localName === "id" && a.namespaceURI);
  return attribute?.value ?? null;
}

/** A target is written from the archive's root (`/xl/...`) or relative to the `xl` folder. */
function pathInArchive(target: string): string {
  return target.startsWith("/") ? target.slice(1) : `xl/${target}`;
}
