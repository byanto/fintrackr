import { expect, it } from "vitest";
import { workbookFile } from "../test/workbookFile.ts";
import { readWorkbook } from "./readWorkbook";

function readRows(xml: string) {
  return readWorkbook(workbookFile({ Summary: xml })).readSheet("Summary");
}

it("takes a missing row number from the cell references", () => {
  const rows = readRows(
    '<row><c r="F19"><v>1</v></c><c><v>2</v></c></row><row><c><v>3</v></c></row>',
  );

  expect(rows?.map(({ number, cells }) => [number, [...cells.keys()]])).toEqual([
    [19, ["F", "G"]],
    [20, ["A"]],
  ]);
});

it.each([
  ['<row r="5"><c r="F19"><v>1</v></c></row>', "row 5 contains a cell named F19"],
  ['<row><c r="F5"><v>1</v></c><c r="G6"><v>1</v></c></row>', "row 5 contains a cell named G6"],
  ['<row r="5"/><row r="5"/>', "row 5 comes after row 5"],
  ['<row r="5"/><row><c r="F4"><v>1</v></c></row>', "row 4 comes after row 5"],
  ['<row r="5"><c r="F5"><v>1</v></c><c r="F5"><v>2</v></c></row>', "the cell F5 appears twice"],
  ['<row r="5"><c r="5F"><v>1</v></c></row>', 'it has a cell named "5F"'],
  ['<row r="five"/>', 'it has a row numbered "five"'],
])("refuses contradicting positions in %s", (xml, reason) => {
  expect(() => readRows(xml)).toThrow(`This workbook is damaged: ${reason}.`);
});

it("knows the formula of a cell that shares it with the cell above", () => {
  const rows = readRows(
    '<row r="5"><c r="G5"><f t="shared" ref="G5:G6" si="0">SUM(G1:G2)</f><v>1</v></c></row>' +
      '<row r="6"><c r="G6"><f t="shared" si="0"/><v>2</v></c></row>',
  );

  expect(rows?.[1]?.cells.get("G")).toEqual({
    kind: "number",
    raw: "2",
    formula: "SUM(G1:G2)",
    isDate: false,
  });
});

it("reports a text that is missing from the workbook", () => {
  const rows = readRows('<row r="5"><c r="H5" t="s"><v>7</v></c></row>');

  expect(rows?.[0]?.cells.get("H")).toEqual({
    kind: "unusable",
    problem: "refers to a text that is missing from the workbook",
  });
});
