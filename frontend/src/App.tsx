import { useState } from "react";
import { DividendReport } from "./dividends/DividendReport";
import {
  readDividends,
  UnsupportedLayoutError,
  type DividendHistory,
} from "./dividends/readDividends";
import { OpenWorkbookForm } from "./OpenWorkbookForm";
import { readWorkbook, UnreadableWorkbookError } from "./workbook/readWorkbook";

export interface OpenedWorkbook {
  broker: string;
  fileName: string;
  history: DividendHistory;
  /** Its day decides what counts as a future payment. */
  openedAt: Date;
}

type Screen =
  | { status: "empty" }
  | { status: "failed"; fileName: string; message: string }
  | { status: "open"; workbook: OpenedWorkbook };

/**
 * Holds the one opened workbook. It lives only in this component's state, so closing or reloading
 * the page forgets it. Opening a workbook replaces the previous one and never adds to it.
 */
export function App() {
  const [screen, setScreen] = useState<Screen>({ status: "empty" });
  const [isReading, setIsReading] = useState(false);

  async function open(broker: string, file: File) {
    setIsReading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const history = readDividends(readWorkbook(bytes));
      const workbook = { broker, fileName: file.name, history, openedAt: new Date() };
      setScreen({ status: "open", workbook });
    } catch (error) {
      // Whatever went wrong, the figures of the previous workbook must not stay on the screen.
      setScreen({ status: "failed", fileName: file.name, message: explain(error) });
    } finally {
      setIsReading(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <header className="mb-6">
        <p className="text-sm font-medium text-primary">Fintrackr</p>
        <h1 className="text-2xl font-semibold">Dividend history</h1>
      </header>
      <main className="space-y-6">
        <OpenWorkbookForm
          isReplacing={screen.status === "open"}
          isReading={isReading}
          onOpen={open}
        />
        {screen.status === "failed" && (
          <div
            role="alert"
            className="rounded border border-warning-line bg-warning-surface p-4 text-warning"
          >
            <p className="font-semibold">No figures from {screen.fileName}</p>
            <p>{screen.message}</p>
          </div>
        )}
        <DividendReport
          workbook={screen.status === "open" ? screen.workbook : undefined}
          isReading={isReading}
        />
      </main>
    </div>
  );
}

function explain(error: unknown): string {
  if (error instanceof UnreadableWorkbookError || error instanceof UnsupportedLayoutError) {
    return error.message;
  }
  if (error instanceof DOMException) {
    return "The browser could not read this file. If it changed after you chose it, choose it again.";
  }
  console.error(error);
  return "Something in this file could not be read, so no figures are shown.";
}
