/**
 * A spreadsheet stores a date as a plain number. Only the number format of its cell shows it as a
 * date. The formats live in `xl/styles.xml`: a cell names a style by its position there, and the
 * style names a format by id.
 */

/** The formats with a fixed id and no code in the file, for dates, times and durations. */
function isBuiltInDate(id: number): boolean {
  return (
    (id >= 14 && id <= 22) ||
    (id >= 27 && id <= 36) ||
    (id >= 45 && id <= 47) ||
    (id >= 50 && id <= 58)
  );
}

/** The positions of the cell styles that show a number as a date or time. */
export function dateStylesOf(styles: Document | undefined): ReadonlySet<number> {
  const codes = new Map(
    [...(styles?.getElementsByTagNameNS("*", "numFmt") ?? [])].map((format) => [
      Number(format.getAttribute("numFmtId")),
      format.getAttribute("formatCode") ?? "",
    ]),
  );
  const cellStyles = styles?.getElementsByTagNameNS("*", "cellXfs")[0]?.children ?? [];
  const dates = new Set<number>();
  [...cellStyles].forEach((style, position) => {
    const id = Number(style.getAttribute("numFmtId") ?? 0);
    const code = codes.get(id);
    if (code === undefined ? isBuiltInDate(id) : isDateCode(code)) dates.add(position);
  });
  return dates;
}

/**
 * Whether a format code has a day, month, year, hour or second in it. Letters that are only shown,
 * such as `"Rp"` or `\d`, and colours and currencies in brackets are taken out first. A duration
 * such as `[h]` stays.
 */
function isDateCode(code: string): boolean {
  const placeholders = code.replaceAll(/"[^"]*"|[\\_*].|\[(?!(?:h+|m+|s+)\])[^\]]*\]/gi, "");
  return /[dmyhs]/i.test(placeholders);
}
