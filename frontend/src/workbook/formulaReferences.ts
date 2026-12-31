import { columnNumber } from "./columns";

/** A name, a number or a reference: everything between spaces, operators and brackets. */
const WORD = String.raw`[^\s"'!(),;:+\-*/^&=<>{}%@#]+`;
/** `KOPX!` or `'KOPX 2025'!`. A quote inside a quoted name is doubled. */
const SHEET = String.raw`(?:'(?:[^']|'')+'|${WORD})!`;
/** A quoted text, or a word with its sheet and, for a range, the word where it ends. */
const TOKEN = new RegExp(String.raw`"[^"]*"|(${SHEET})?(${WORD})(?::(?:${SHEET})?(${WORD}))?`, "g");

/**
 * Whether a formula in a sheet uses a column of that same sheet, directly or as part of a range.
 * This splits the formula into words and does not evaluate it, so a column reached through a named
 * range or a function such as INDIRECT is not found.
 */
export function usesOwnColumn(formula: string, ownSheet: string, column: string): boolean {
  const wanted = columnNumber(column);
  return [...formula.matchAll(TOKEN)].some(([, sheet, from, to]) => {
    if (from === undefined) return false; // A quoted text.
    if (sheet !== undefined && !isSameSheet(sheet, ownSheet)) return false;
    const first = referencedColumn(from, to !== undefined);
    const last = (to !== undefined ? referencedColumn(to, true) : undefined) ?? first;
    if (first === undefined || last === undefined) return false;
    return Math.min(first, last) <= wanted && wanted <= Math.max(first, last);
  });
}

function isSameSheet(prefix: string, sheet: string): boolean {
  const name = prefix
    .slice(0, -1)
    .replace(/^'(.*)'$/, "$1")
    .replaceAll("''", "'");
  return name.toLowerCase() === sheet.toLowerCase();
}

/** The column of `G5` or `$g$5`. A bare `G` is a column only in a range such as `G:G`. */
function referencedColumn(word: string, inRange: boolean): number | undefined {
  const [, letters, row] = /^\$?([A-Z]{1,3})(\$?\d+)?$/i.exec(word) ?? [];
  if (letters === undefined || (row === undefined && !inRange)) return undefined;
  return columnNumber(letters.toUpperCase());
}
