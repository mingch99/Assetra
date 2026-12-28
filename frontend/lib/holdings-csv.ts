import Papa from "papaparse";
import type { AssetType } from "@/types/asset";

// Pure module, used in two places: the browser shows a preview without a request, and
// the server parses the same text again because it cannot trust the browser's result.

export const MAX_CSV_BYTES = 100 * 1024;
export const MAX_CSV_ROWS = 200;

const REQUIRED_COLUMNS = ["symbol", "type", "quantity", "avg_cost"] as const;
type Column = (typeof REQUIRED_COLUMNS)[number] | "name" | "group";

export type HoldingRow = {
  symbol: string;
  type: AssetType;
  quantity: number;
  avgCost: number;
  name: string;
  /** Group name, or null when the cell is empty. */
  group: string | null;
};

export type CsvErrorCode =
  | "not_utf8"
  | "malformed"
  | "empty"
  | "too_large"
  | "too_many_rows"
  | "missing_column"
  | "too_many_fields"
  | "required"
  | "invalid_symbol"
  | "invalid_type"
  | "invalid_quantity"
  | "invalid_avg_cost"
  | "duplicate_holding";

export type CsvError = {
  code: CsvErrorCode;
  /** Row number as a spreadsheet shows it (the header is row 1); null for the whole file. */
  row: number | null;
  column: Column | null;
  value?: string;
};

export type CsvParseResult =
  | { ok: true; rows: HoldingRow[] }
  | { ok: false; errors: CsvError[] };

// US tickers are 1-5 letters, plus an optional share class (BRK.B). This also rejects
// Taiwan (2330.TW) and most other foreign symbols, which are out of scope.
const US_SYMBOL = /^[A-Z]{1,5}(\.[AB])?$/;
// Strict on purpose. "1,5" is 1.5 in some countries and a typo in others, and Number()
// also accepts "", "0x10" and "1e3". A wrong guess here becomes a wrong holding.
const PLAIN_NUMBER = /^\d+(\.\d+)?$/;

const TYPES: Partial<Record<string, AssetType>> = { stock: "Stock", etf: "ETF" };

/**
 * The same symbol in two groups is two holdings, so a holding is identified by both.
 * Groups match by name, ignoring case, because a file cannot know their ids.
 */
export function holdingKey(symbol: string, groupName: string | null): string {
  return JSON.stringify([symbol, groupName?.toLowerCase() ?? null]);
}

function parseNumber(text: string): number | null {
  if (!PLAIN_NUMBER.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

function fileError(
  code: CsvErrorCode,
  column: Column | null = null
): CsvParseResult {
  return { ok: false, errors: [{ code, row: null, column }] };
}

/** Parse and validate the whole file. Any error means no rows, so nothing is half imported. */
export function parseHoldingsCsv(text: string): CsvParseResult {
  if (new TextEncoder().encode(text).length > MAX_CSV_BYTES) {
    return fileError("too_large");
  }
  // Decoding a non-UTF-8 file (such as Big5 from Excel) leaves this replacement character.
  if (text.includes("\uFFFD")) return fileError("not_utf8");

  const parsed = Papa.parse<string[]>(text, { delimiter: "," });
  if (parsed.errors.length > 0) return fileError("malformed");

  const [header = [], ...body] = parsed.data;
  const columns = header.map((cell) => cell.trim().toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((name) => !columns.includes(name));
  if (missing.length > 0) {
    return {
      ok: false,
      errors: missing.map((column) => ({
        code: "missing_column",
        row: null,
        column,
      })),
    };
  }

  // Number rows before dropping blank ones, so errors point at the right spreadsheet row.
  const records = body
    .map((cells, index) => ({
      cells: cells.map((cell) => cell.trim()),
      row: index + 2,
    }))
    .filter(({ cells }) => cells.some((cell) => cell !== ""));
  if (records.length === 0) return fileError("empty");
  if (records.length > MAX_CSV_ROWS) return fileError("too_many_rows");

  const errors: CsvError[] = [];
  const rows: HoldingRow[] = [];
  const seen = new Set<string>();

  for (const { cells, row } of records) {
    // An unquoted "1,234.50" adds a column and shifts the rest of the row.
    if (cells.slice(columns.length).some((cell) => cell !== "")) {
      errors.push({ code: "too_many_fields", row, column: null });
      continue;
    }

    const cell = (column: Column) => cells[columns.indexOf(column)] ?? "";
    const check = <T>(
      column: Column,
      code: CsvErrorCode,
      parse: (value: string) => T | null
    ): T | null => {
      const value = cell(column);
      if (value === "") {
        errors.push({ code: "required", row, column });
        return null;
      }
      const result = parse(value);
      if (result === null) errors.push({ code, row, column, value });
      return result;
    };

    const symbol = check("symbol", "invalid_symbol", (value) => {
      const upper = value.toUpperCase();
      return US_SYMBOL.test(upper) ? upper : null;
    });
    const type = check(
      "type",
      "invalid_type",
      (value) => TYPES[value.toLowerCase()] ?? null
    );
    const quantity = check("quantity", "invalid_quantity", (value) => {
      const number = parseNumber(value);
      return number !== null && number > 0 ? number : null;
    });
    const avgCost = check("avg_cost", "invalid_avg_cost", parseNumber);

    if (symbol !== null) {
      const key = holdingKey(symbol, cell("group") || null);
      if (seen.has(key)) {
        errors.push({
          code: "duplicate_holding",
          row,
          column: "symbol",
          value: symbol,
        });
      }
      seen.add(key);
    }

    if (
      symbol !== null &&
      type !== null &&
      quantity !== null &&
      avgCost !== null
    ) {
      rows.push({
        symbol,
        type,
        quantity,
        avgCost,
        name: cell("name") || symbol,
        group: cell("group") || null,
      });
    }
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, rows };
}
