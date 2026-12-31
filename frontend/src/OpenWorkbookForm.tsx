import { useRef, useState, type FormEvent } from "react";

interface OpenWorkbookFormProps {
  isReplacing: boolean;
  isReading: boolean;
  onOpen: (broker: string, file: File) => Promise<void>;
}

export function OpenWorkbookForm({ isReplacing, isReading, onOpen }: OpenWorkbookFormProps) {
  const [broker, setBroker] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const input = fileInput.current;
    const file = input?.files?.[0];
    if (!input || !file || isReading) return;

    // Otherwise the browser ignores choosing the same file again after it was edited. It is cleared
    // before reading, so a file chosen in the meantime stays.
    input.value = "";
    await onOpen(broker.trim(), file);
  }

  return (
    <form onSubmit={submit} className="rounded border border-line bg-surface p-4">
      <div className="grid items-end gap-4 sm:grid-cols-[14rem_1fr_auto]">
        <label className="block text-sm font-medium">
          Broker label
          <input
            value={broker}
            onChange={(event) => setBroker(event.target.value)}
            required
            pattern=".*\S.*"
            title="A name for this broker account"
            autoComplete="off"
            className="mt-1 block h-10 w-full rounded border border-control px-3 text-base font-normal"
          />
        </label>
        <label className="block min-w-0 text-sm font-medium">
          Workbook (.xlsx)
          <input
            ref={fileInput}
            type="file"
            accept=".xlsx"
            required
            className="mt-1 block h-10 w-full rounded border border-control text-base font-normal file:mr-3 file:h-full file:border-0 file:bg-selected file:px-3 file:text-ink"
          />
        </label>
        <button
          // A disabled button would lose the keyboard focus.
          aria-disabled={isReading}
          className="h-10 rounded bg-primary px-4 font-medium text-primary-ink aria-disabled:opacity-60"
        >
          {isReplacing ? "Replace workbook" : "Open workbook"}
        </button>
      </div>
      <p className="mt-3 text-sm text-muted">
        The file stays in this browser tab. Nothing is uploaded or saved.
      </p>
    </form>
  );
}
