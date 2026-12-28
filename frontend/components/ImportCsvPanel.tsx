"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import type { ImportResult } from "@/lib/api/assets";
import {
  holdingKey,
  MAX_CSV_BYTES,
  parseHoldingsCsv,
  type CsvErrorCode,
  type CsvParseResult,
} from "@/lib/holdings-csv";
import { useI18n } from "@/lib/i18n/LanguageProvider";
import type { MessageKey } from "@/lib/i18n/messages/en";

type ImportCsvPanelProps = {
  onImport: (csv: string) => Promise<ImportResult>;
  onBack: () => void;
  onClose: () => void;
};

type SelectedFile = { name: string; text: string; parsed: CsvParseResult };

const ERROR_MESSAGES: Record<CsvErrorCode, MessageKey> = {
  not_utf8: "csvErrorNotUtf8",
  malformed: "csvErrorMalformed",
  empty: "csvErrorEmpty",
  too_large: "csvErrorTooLarge",
  too_many_rows: "csvErrorTooManyRows",
  missing_column: "csvErrorMissingColumn",
  too_many_fields: "csvErrorTooManyFields",
  required: "csvErrorRequired",
  invalid_symbol: "csvErrorInvalidSymbol",
  invalid_type: "csvErrorInvalidType",
  invalid_quantity: "csvErrorInvalidQuantity",
  invalid_avg_cost: "csvErrorInvalidAvgCost",
  duplicate_holding: "csvErrorDuplicateHolding",
};

export default function ImportCsvPanel({
  onImport,
  onBack,
  onClose,
}: ImportCsvPanelProps) {
  const { t } = useI18n();
  const [file, setFile] = useState<SelectedFile | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);

  // The panel opens near the bottom of the page, so the preview would grow off screen.
  useEffect(() => {
    panelRef.current?.scrollIntoView({ block: "nearest" });
  }, [file, result]);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const selected = input.files?.[0];
    if (!selected) return;

    setResult(null);
    setError("");
    // Do not read a huge file into memory just to reject it.
    const text = selected.size > MAX_CSV_BYTES ? "" : await selected.text();
    const parsed: CsvParseResult =
      selected.size > MAX_CSV_BYTES
        ? { ok: false, errors: [{ code: "too_large", row: null, column: null }] }
        : parseHoldingsCsv(text);
    setFile({ name: selected.name, text, parsed });
    // Without this, choosing the same file again after fixing it fires no change event.
    input.value = "";
  }

  async function handleImport() {
    if (!file) return;
    setIsImporting(true);
    setError("");
    try {
      setResult(await onImport(file.text));
      setFile(null);
    } catch {
      setError(t("importCsvFailed"));
    } finally {
      setIsImporting(false);
    }
  }

  return (
    <div
      ref={panelRef}
      className="w-[min(44rem,calc(100vw-3rem))] rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-md"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold text-[var(--accent)]">
          {t("importCsv")}
        </h2>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={onBack}
            disabled={isImporting}
            className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--muted)] transition hover:text-[var(--foreground)] disabled:opacity-50"
          >
            ← {t("back")}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--muted)] transition hover:text-[var(--foreground)]"
          >
            {t("close")}
          </button>
        </div>
      </div>

      <p className="mb-4 text-sm text-[var(--muted)]">{t("importCsvHint")}</p>

      <div className="flex flex-wrap items-center gap-4">
        <label className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-sm font-semibold text-[var(--foreground)] transition focus-within:border-[var(--accent)] hover:border-[var(--accent)]">
          {t("importCsvChoose")}
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            disabled={isImporting}
            className="sr-only"
          />
        </label>
        <a
          href="/holdings-import-template.csv"
          download
          className="text-sm text-[var(--accent)] underline"
        >
          {t("importCsvTemplate")}
        </a>
      </div>

      {file && !file.parsed.ok && (
        <div role="alert" className="mt-4 text-sm text-red-600">
          <p className="font-semibold">
            {t("importCsvErrors", { file: file.name })}
          </p>
          <ul className="mt-2 max-h-56 space-y-1 overflow-auto">
            {file.parsed.errors.map(({ code, row, column, value }) => (
              <li key={`${row}-${column}-${code}`}>
                {row !== null && (
                  <span className="mr-2 font-semibold">
                    {t("importCsvRow", { row })}
                  </span>
                )}
                {t(ERROR_MESSAGES[code], {
                  column: column ?? "",
                  value: value ?? "",
                })}
              </li>
            ))}
          </ul>
        </div>
      )}

      {file?.parsed.ok && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-semibold">
            {t("importCsvPreview", {
              count: file.parsed.rows.length,
              file: file.name,
            })}
          </p>
          <div className="max-h-56 overflow-auto rounded-lg border border-[var(--border)]">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-[var(--surface-2)] text-[var(--muted)]">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("instrument")}</th>
                  <th className="px-3 py-2 font-medium">{t("type")}</th>
                  <th className="px-3 py-2 text-right font-medium">
                    {t("position")}
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    {t("avgPrice")}
                  </th>
                  <th className="px-3 py-2 font-medium">{t("group")}</th>
                </tr>
              </thead>
              <tbody>
                {file.parsed.rows.map((row) => (
                  <tr
                    key={holdingKey(row.symbol, row.group)}
                    className="border-t border-[var(--border)]"
                  >
                    <td className="px-3 py-2">
                      <span className="font-semibold">{row.symbol}</span>
                      {row.name !== row.symbol && (
                        <span className="ml-2 text-[var(--muted)]">
                          {row.name}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">{row.type}</td>
                    <td className="px-3 py-2 text-right">{row.quantity}</td>
                    <td className="px-3 py-2 text-right">${row.avgCost}</td>
                    <td className="px-3 py-2">{row.group ?? t("ungrouped")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            onClick={handleImport}
            disabled={isImporting}
            className="mt-4 w-full rounded-lg bg-[var(--accent)] p-3 font-semibold text-black transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {isImporting
              ? t("importCsvSubmitting")
              : t("importCsvSubmit", { count: file.parsed.rows.length })}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {error}
        </p>
      )}

      {result && (
        <div role="status" className="mt-4 space-y-1 text-sm">
          <p className="font-semibold">
            {t("importCsvDone", { count: result.imported })}
          </p>
          {result.skipped.length > 0 && (
            <p>
              {t("importCsvSkipped", {
                holdings: result.skipped
                  .map(
                    ({ symbol, group }) =>
                      `${symbol} / ${group ?? t("ungrouped")}`
                  )
                  .join(", "),
              })}
            </p>
          )}
          {result.imported > 0 && (
            <p className="text-[var(--muted)]">{t("importCsvHistoryNote")}</p>
          )}
        </div>
      )}
    </div>
  );
}
