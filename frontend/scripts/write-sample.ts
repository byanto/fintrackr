import { writeFileSync } from "node:fs";
import { inventedWorkbook } from "../src/test/inventedWorkbook.ts";

const target = new URL("../samples/invented-dividends.xlsx", import.meta.url);
writeFileSync(target, inventedWorkbook());
console.log("Wrote samples/invented-dividends.xlsx");
