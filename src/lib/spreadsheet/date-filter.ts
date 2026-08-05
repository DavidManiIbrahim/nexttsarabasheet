import { addr, type Value } from "./engine";
import type { Sheet } from "./types";

const RE_ISO = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[\sT].*)?$/;
const RE_DMY = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[\sT].*)?$/;

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Parse a cell value into a day key "YYYY-MM-DD", or null when it does not look
 * like a date. Strings accept ISO (2026-01-01, with optional time) and
 * DD/MM/YYYY. Numbers are only treated as Excel-style serial dates when the
 * column is known to be a date column (isDateColumn).
 */
export function parseDayValue(v: Value | undefined, raw: string, isDateColumn: boolean): string | null {
  if (v) {
    if (v.k === "num") {
      if (!isDateColumn) return null;
      // Excel serial dates: 25569 = 1970-01-01, 80000 = 2089 (sane range)
      if (!(v.n > 25569 && v.n < 80000)) return null;
      const d = new Date(Date.UTC(1899, 11, 30) + v.n * 86400000);
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    }
    if (v.k !== "str") return null;
  }
  const text = (v?.k === "str" ? v.s : raw ?? "").trim();
  if (!text) return null;
  let m = RE_ISO.exec(text);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = RE_DMY.exec(text);
  if (m) return `${m[3]}-${pad(+m[1])}-${pad(+m[2])}`;
  return null;
}

/**
 * Locate the column that holds dates: prefer a column whose header/label
 * mentions "date", otherwise fall back to the first column with a date-like
 * value in any data cell.
 */
export function findDateColumn(sheet: Sheet): number | null {
  for (let ci = 0; ci < sheet.columns.length; ci++) {
    const col = sheet.columns[ci];
    const name = `${col.header ?? ""} ${col.label ?? ""}`;
    if (/date/i.test(name)) return ci;
  }
  const startRow = (sheet.headerRows ?? 1) + 1;
  for (let ci = 0; ci < sheet.columns.length; ci++) {
    for (let r = startRow; r <= startRow + sheet.rowCount; r++) {
      const cell = sheet.cells[addr(ci, r)];
      if (cell && parseDayValue(undefined, cell.v, false)) return ci;
    }
  }
  return null;
}

/** Day key of the date cell in `dateCol` for a data row, respecting merges. */
export function rowDay(sheet: Sheet, values: Record<string, Value>, row: number, dateCol: number): string | null {
  const merge = (sheet.merges ?? []).find(
    (m) => row >= m.r1 && row <= m.r2 && dateCol >= m.c1 && dateCol <= m.c2,
  );
  const anchorKey = merge ? addr(merge.c1, merge.r1) : addr(dateCol, row);
  const cell = sheet.cells[anchorKey];
  return parseDayValue(values[anchorKey], cell?.v ?? "", true);
}
