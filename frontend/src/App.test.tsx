import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { inventedSummary, inventedWorkbook } from "./test/inventedWorkbook.ts";
import { workbookFile } from "./test/workbookFile.ts";

let user: UserEvent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30) });
  user = userEvent.setup();
  render(<App />);
});
afterEach(() => {
  vi.useRealTimers();
});

async function openWorkbook(bytes: Uint8Array<ArrayBuffer>) {
  await openFile(new File([bytes], "invented.xlsx"));
}

async function openFile(file: File) {
  const label = screen.getByLabelText("Broker label");
  await user.clear(label);
  await user.type(label, "Broker A");
  await user.upload(screen.getByLabelText("Workbook (.xlsx)"), file);
  // jsdom does not see an uploaded file when it checks `required`, so a click would not submit.
  const button = screen.getByRole("button", { name: /workbook/ });
  fireEvent.submit(button);
  expect(button).toHaveAttribute("aria-disabled", "true");
  await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "false"));
}

/** Intl writes a no-break space after Rp, which a test should not have to spell out. */
function yearTotal() {
  return screen.getByTestId("year-total").textContent.replaceAll("\u00a0", " ");
}

it("follows a year's total to a company and its source rows", async () => {
  await openWorkbook(inventedWorkbook());
  expect(await screen.findByText("Reported dividends in 2026")).toBeVisible();

  await user.selectOptions(screen.getByLabelText("Year"), "2025");
  expect(yearTotal()).toBe("Rp 1.040.812");

  await user.click(screen.getByRole("button", { name: /PADX/ }));
  const entries = screen.getByRole("region", { name: "PADX in 2025" });
  expect(within(entries).getByText("20 Jun 2025")).toBeVisible();
  expect(within(entries).getByText("Summary, row 9")).toBeVisible();
});

it("marks the total as incomplete and names the rows left out", async () => {
  await openWorkbook(inventedWorkbook());
  await user.selectOptions(await screen.findByLabelText("Year"), "2025");

  expect(screen.getByText("This total may be incomplete.")).toBeVisible();
  const excluded = screen.getByRole("region", { name: "Not in the total" });
  expect(within(excluded).getByText("Summary, row 11")).toBeVisible();
  expect(
    within(excluded).getByText("Nominal (G11) is a formula without a saved result."),
  ).toBeVisible();
  expect(within(excluded).getByText("Date (F12) is empty.")).toBeVisible();
});

it("keeps the total when the same workbook is opened again", async () => {
  await openWorkbook(inventedWorkbook());
  await screen.findByText("Reported dividends in 2026");
  const before = yearTotal();

  await openWorkbook(inventedWorkbook());

  expect(yearTotal()).toBe(before);
});

it("shows the new figures and keeps the chosen year when the workbook is replaced", async () => {
  await openWorkbook(inventedWorkbook());
  await user.selectOptions(await screen.findByLabelText("Year"), "2024");
  expect(yearTotal()).toBe("Rp 585.500");

  await openWorkbook(workbookFile({ Summary: { ...inventedSummary, G5: 500_000 } }));

  expect(yearTotal()).toBe("Rp 685.500");
});

it("replaces the old figures with an explanation when a file fails unexpectedly", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  await openWorkbook(inventedWorkbook());
  expect(screen.getByTestId("year-total")).toBeVisible();

  const broken = new File([], "broken.xlsx");
  broken.arrayBuffer = () => Promise.reject(new Error("unexpected"));
  await openFile(broken);

  expect(screen.getByRole("alert")).toHaveTextContent("No figures from broken.xlsx");
  expect(screen.queryByTestId("year-total")).not.toBeInTheDocument();
  logged.mockRestore();
});

it("announces the total and the company when they change", async () => {
  const announced = () =>
    screen.getAllByRole("status").map((status) => status.textContent.replaceAll("\u00a0", " "));
  expect(announced()).toEqual(["", ""]);

  await openWorkbook(inventedWorkbook());
  await user.selectOptions(screen.getByLabelText("Year"), "2025");
  const total = "Reported dividends in 2025: Rp 1.040.812. Counted rows: 4. Rows to check: 5.";
  expect(announced()).toEqual([total, "KOPX in 2025: Rp 734.062. Counted rows: 2."]);

  await user.click(screen.getByRole("button", { name: /PADX/ }));
  expect(announced()).toEqual([total, "PADX in 2025: Rp 96.750. Counted rows: 1."]);
});

it("explains an unsupported layout and shows no total", async () => {
  await openWorkbook(workbookFile({ Summary: { F4: "Date", G4: "Ticker", H4: "Nominal" } }));

  expect(await screen.findByRole("alert")).toHaveTextContent("No dividend list found in Summary.");
  expect(screen.queryByTestId("year-total")).not.toBeInTheDocument();
});

it("sorts the companies without changing the selected one", async () => {
  await openWorkbook(inventedWorkbook());
  await user.selectOptions(screen.getByLabelText("Year"), "2025");
  const companies = () =>
    within(screen.getByRole("region", { name: "Companies" }))
      .getAllByRole("listitem")
      .map((item) => item.textContent.slice(0, 4));
  expect(companies()).toEqual(["KOPX", "TEHX", "PADX"]);

  await user.selectOptions(screen.getByLabelText("Sort by"), "Payment date");
  expect(companies()).toEqual(["KOPX", "PADX", "TEHX"]);
  await user.click(screen.getByRole("button", { name: "DESC, change to ASC" }));
  expect(companies()).toEqual(["TEHX", "PADX", "KOPX"]);

  await user.click(screen.getByRole("button", { name: /TEHX/ }));
  await user.selectOptions(screen.getByLabelText("Sort by"), "Name");
  expect(companies()).toEqual(["KOPX", "PADX", "TEHX"]);
  expect(screen.getByRole("region", { name: "TEHX in 2025" })).toBeVisible();
});
