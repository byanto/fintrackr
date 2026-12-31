import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { inventedSummary } from "../src/test/inventedWorkbook.ts";
import { workbookFile } from "../src/test/workbookFile.ts";

/** The file from the README. Everything in it is invented. */
const SAMPLE = fileURLToPath(new URL("../samples/invented-dividends.xlsx", import.meta.url));

type Upload = string | { name: string; mimeType: string; buffer: Buffer };

function upload(name: string, bytes: Uint8Array): Upload {
  return { name, mimeType: "", buffer: Buffer.from(bytes) };
}

const fileInput = (page: Page) => page.getByLabel("Workbook (.xlsx)");
const submitButton = (page: Page) =>
  page.getByRole("button", { name: /^(Open|Replace) workbook$/ });
const total = (page: Page) => page.getByTestId("year-total");
const region = (page: Page, name: string) => page.getByRole("region", { name });

/** Chooses a file the way a person does, through the browser's file dialog. */
async function chooseFile(page: Page, file: Upload) {
  const dialog = page.waitForEvent("filechooser");
  await fileInput(page).click();
  await (await dialog).setFiles(file);
}

async function openWorkbook(page: Page, file: Upload) {
  await page.getByLabel("Broker label").fill("Broker A");
  await chooseFile(page, file);
  await submitButton(page).click();
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
}

/** What the browser's own form validation says about a field. */
function validity(field: Locator) {
  return field.evaluate((input: HTMLInputElement) => {
    const { valueMissing, patternMismatch } = input.validity;
    return { valueMissing, patternMismatch };
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("follows a year's total to its source row", async ({ page }) => {
  await expectAccessible(page);
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));

  await openWorkbook(page, SAMPLE);
  await expect(page.getByRole("heading", { name: "Reported dividends in 2026" })).toBeVisible();
  await expect(total(page)).toHaveText("Rp 437.500");

  await page.getByLabel("Year").selectOption("2025");
  await expect(total(page)).toHaveText("Rp 1.040.812");

  // PADX is missing from the Index sheet, as after selling it.
  await region(page, "Companies").getByRole("button", { name: /PADX/ }).click();
  const entry = region(page, "PADX in 2025").getByRole("row", { name: /20 Jun 2025/ });
  await expect(entry).toContainText("Rp 96.750");
  await expect(entry).toContainText("Summary, row 9");
  await expect(entry).toContainText("invented-dividends.xlsx");
  await expectAccessible(page);

  // The workbook stays in the memory of the tab.
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0);
  await page.reload();
  await expect(total(page)).toBeHidden();
});

test("shows what is not in the total and why", async ({ page }) => {
  await openWorkbook(page, SAMPLE);
  const excluded = region(page, "Not in the total");
  const row = (number: number) =>
    excluded.getByRole("listitem").filter({ hasText: `Summary, row ${number}` });

  await expect(row(15)).toContainText("Possible duplicate: same date, ticker and amount as row 16");
  await page.getByLabel("Year").selectOption("2024");
  await expect(row(17)).toContainText("Conflicting amounts: same date and ticker as row 18");
  await page.getByLabel("Year").selectOption("2099");
  await expect(row(14)).toContainText("The date is still in the future.");
  await expect(total(page)).toHaveText("No counted payments");

  await page.getByLabel("Year").selectOption("2025");
  await expect(page.getByText("This total may be incomplete.")).toBeVisible();
  await page.getByRole("link", { name: "See which and why" }).click();
  await expect(row(11)).toBeInViewport();
  await expect(row(11)).toContainText("Nominal (G11) is a formula without a saved result.");
  await expect(row(12)).toContainText("Date (F12) is empty.");
  await expect(row(19)).toContainText("Ticker (H19) is not a ticker of four letters.");
  await expect(row(22)).toContainText("Below the end of the dividend list");
  await expect(region(page, "Companies")).not.toContainText(/total|bank/i);
  await expectAccessible(page);
});

test("keeps the total when the same workbook is opened again", async ({ page }) => {
  await openWorkbook(page, SAMPLE);
  await page.getByLabel("Year").selectOption("2025");
  await expect(total(page)).toHaveText("Rp 1.040.812");
  // Everything a screen reader could announce from here on.
  await page.evaluate(() => {
    const status = document.querySelector("[role=status]");
    const heard: string[] = [];
    Object.assign(window, { heard });
    new MutationObserver(() => heard.push(status?.textContent ?? "")).observe(status!, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });

  await openWorkbook(page, SAMPLE);

  await expect
    .poll(() => page.evaluate(() => (window as unknown as { heard: string[] }).heard.length))
    .toBeGreaterThanOrEqual(2);
  await expect(total(page)).toHaveText("Rp 1.040.812");
  await expect(page.getByRole("status").first()).toContainText("Counted rows: 4.");
});

test("shows only the figures of the workbook that replaced another", async ({ page }, testInfo) => {
  await openWorkbook(page, SAMPLE);
  await page.getByLabel("Year").selectOption("2024");
  await expect(total(page)).toHaveText("Rp 585.500");

  const changed = workbookFile({ Summary: { ...inventedSummary, G5: 500_000 } });
  await openWorkbook(page, upload("changed.xlsx", changed));
  await expect(total(page)).toHaveText("Rp 685.500");

  const headingMissing = workbookFile({ Summary: { ...inventedSummary, G4: "Amount" } });
  await openWorkbook(page, upload("other-layout.xlsx", headingMissing));
  await expect(page.getByRole("alert")).toContainText("No figures from other-layout.xlsx");
  await expect(total(page)).toBeHidden();
  await expectAccessible(page);

  // The chosen year survives the file that failed.
  await openWorkbook(page, SAMPLE);
  await expect(total(page)).toHaveText("Rp 585.500");
  await expect(page.getByRole("alert")).toBeHidden();

  const edited = testInfo.outputPath("edited.xlsx");
  await writeFile(edited, changed);
  await chooseFile(page, edited);
  await writeFile(edited, "changed after it was chosen");
  await submitButton(page).click();
  await expect(page.getByRole("alert")).toContainText("choose it again");
  await expect(total(page)).toBeHidden();
});

test("asks for a label and a file before it opens anything", async ({ page }) => {
  const label = page.getByLabel("Broker label");

  await submitButton(page).click();
  await expect(label).toBeFocused();
  expect(await validity(label)).toMatchObject({ valueMissing: true });

  await label.fill("   ");
  await submitButton(page).click();
  await expect(label).toBeFocused();
  expect(await validity(label)).toMatchObject({ patternMismatch: true });

  await label.fill("Broker A");
  await submitButton(page).click();
  await expect(fileInput(page)).toBeFocused();
  expect(await validity(fileInput(page))).toMatchObject({ valueMissing: true });
  await expect(total(page)).toBeHidden();
});

test("works with the keyboard alone and leaves the focus where it was", async ({ page }) => {
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Broker label")).toBeFocused();
  await page.keyboard.type("Broker A");
  await page.keyboard.press("Tab");
  await expect(fileInput(page)).toBeFocused();
  const dialog = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (await dialog).setFiles(SAMPLE);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(total(page)).toHaveText("Rp 437.500");
  await expect(submitButton(page)).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Year")).toBeFocused();
  await page.keyboard.type("2025");
  await expect(total(page)).toHaveText("Rp 1.040.812");
  await expect(page.getByLabel("Year")).toBeFocused();

  const padx = page.getByRole("button", { name: /PADX/ });
  for (let i = 0; i < 6 && !(await padx.evaluate((e) => e === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Space");
  await expect(padx).toBeFocused();
  await expect(padx).toHaveAttribute("aria-pressed", "true");
  await expect(region(page, "PADX in 2025")).toBeVisible();
});

test("fits the screen without scrolling sideways", async ({ page }) => {
  await openWorkbook(page, SAMPLE);
  await page.getByLabel("Year").selectOption("2025");
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const overflowing = await page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll("main *:not(.sr-only)")]
        .filter(
          (element) => element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1,
        )
        .map((element) => `${element.tagName} ${element.className}`),
    );
    expect(overflowing, `at ${width} px`).toEqual([]);
  }
});

test("keeps a file that was chosen while another one was being read", async ({ page }) => {
  // Reading takes until the test says so, as with a large workbook.
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      await new Promise((resolve) => Object.assign(window, { finishReading: resolve }));
      return read.call(this);
    };
  });
  const finishReading = () =>
    page.evaluate(() => (window as unknown as { finishReading: () => void }).finishReading());
  const second = workbookFile({ Summary: { ...inventedSummary, G13: 500_000 } });

  await openWorkbook(page, SAMPLE);
  await expect(page.getByRole("status").first()).toHaveText("Reading the workbook.");
  await expect(submitButton(page)).toBeFocused();
  await chooseFile(page, upload("second.xlsx", second));
  await finishReading();
  await expect(total(page)).toHaveText("Rp 437.500");
  await expect(fileInput(page)).toHaveValue(/second\.xlsx$/);
  await expect(fileInput(page)).toBeFocused();

  await submitButton(page).click();
  await finishReading();
  await expect(total(page)).toHaveText("Rp 500.000");
  await expect(fileInput(page)).toHaveValue("");
});

test("does not count a payment whose date and amount were swapped", async ({ page }) => {
  const swapped = workbookFile({
    Summary: {
      F4: "Date",
      G4: "Nominal",
      H4: "Ticker",
      F5: 46_000,
      G5: { date: "2025-05-14" },
      H5: "KOPX",
    },
  });
  await openWorkbook(page, upload("swapped.xlsx", swapped));

  await expect(total(page)).toHaveText("No counted payments");
  await expect(region(page, "Not in the total")).toContainText(
    "Nominal (G5) is formatted as a date or time, not as an amount.",
  );
});

test("does not count interest listed below the dividends", async ({ page }) => {
  // The heading "Bank" reads like the ticker of the company above it.
  const withInterest = workbookFile({
    Summary: {
      F4: "Date",
      G4: "Nominal",
      H4: "Ticker",
      F5: { date: "2025-05-14" },
      G5: 100,
      H5: "BANK",
      F6: "Date",
      G6: "Interest",
      H6: "Bank",
      F7: { date: "2025-06-30" },
      G7: 55,
      H7: "BANK",
    },
  });
  await openWorkbook(page, upload("with-interest.xlsx", withInterest));

  await expect(total(page)).toHaveText("Rp 100");
  await expect(page.getByText("This total may be incomplete.")).toBeVisible();
  const excluded = region(page, "Not in the total").getByRole("listitem");
  await expect(excluded).toHaveCount(2);
  for (const [index, row] of [6, 7].entries()) {
    await expect(excluded.nth(index)).toContainText(`Summary, row ${row}`);
    await expect(excluded.nth(index)).toContainText("because row 6 starts another section");
  }
  await expectAccessible(page);
});
