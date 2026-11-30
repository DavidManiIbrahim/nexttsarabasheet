import { describe, it, expect } from "vitest";
import { addr, evaluateWorkbook } from "./engine";
import {
  findDateColumn,
  rowDay,
  sheetDate,
  parseDayValue,
  parseLabelDate,
  sheetDayMode,
  sheetAvailableDates,
  rowVisibleOnDay,
} from "./date-filter";
import { GENERATED_SHEETS } from "./reference-sheets";
import type { Sheet } from "./types";

function cashSummary(): Sheet {
  const s = GENERATED_SHEETS.find((x) => x.id === "s-a-cash-summary")!;
  return JSON.parse(JSON.stringify(s)) as Sheet;
}

describe("date filter", () => {
  it("parses DMY and ISO cells into canonical YYYY-MM-DD day keys", () => {
    expect(parseDayValue({ k: "str", s: "05/08/2026" }, "", true)).toBe("2026-08-05");
    expect(parseDayValue({ k: "str", s: "7/8/26" }, "", true)).toBe("2026-08-07");
    expect(parseDayValue({ k: "str", s: "2026-08-06 10:30:00" }, "", true)).toBe("2026-08-06");
    expect(parseDayValue({ k: "str", s: "05/08/2026 10:00" }, "", true)).toBe("2026-08-05");
    expect(parseDayValue(undefined, "05/08/2026", true)).toBe("2026-08-05");
  });

  it("rowDay returns strict YYYY-MM-DD keys", () => {
    const s = cashSummary();
    s.cells["A3"] = { v: "05/08/2026" };
    s.cells["A4"] = { v: "2026-08-06 10:30:00" };
    s.cells["A5"] = { v: "7/8/26" };
    const ev = evaluateWorkbook({ sheets: [s], activeSheetId: s.id });
    const values = ev[s.id]!;
    const col = findDateColumn(s);
    expect(col).not.toBeNull();
    expect(rowDay(s, values, 3, col!)).toBe("2026-08-05");
    expect(rowDay(s, values, 4, col!)).toBe("2026-08-06");
    expect(rowDay(s, values, 5, col!)).toBe("2026-08-07");
  });

  it("calendar day keys (DateFilter format) match the rows shown for that day", () => {
    const s = cashSummary();
    for (let r = 3; r <= 12; r++) {
      s.cells[addr(0, r)] = { v: `${((r - 3) % 3) + 1}/08/2026` };
    }
    const ev = evaluateWorkbook({ sheets: [s], activeSheetId: s.id });
    const values = ev[s.id]!;
    const col = findDateColumn(s)!;
    const rowsFor = (day: string) =>
      Array.from({ length: s.rowCount }, (_, i) => i + 3).filter(
        (r) => rowDay(s, values, r, col) === day,
      );
    expect(rowsFor("2026-08-01")).toHaveLength(4);
    expect(rowsFor("2026-08-02")).toHaveLength(3);
    expect(rowsFor("2026-08-03")).toHaveLength(3);
    expect(rowsFor("2026-08-01")).not.toEqual(rowsFor("2026-08-02"));
  });

  it("parses snapshot header labels", () => {
    expect(parseLabelDate("Wed, 5th Aug 2026")).toBe("2026-08-05");
    expect(parseLabelDate("05/08/2026")).toBe("2026-08-05");
  });

  it("detects a snapshot sheet date from its header", () => {
    const s: Sheet = {
      id: "s-x",
      name: "SNAPSHOT",
      templateId: "reference",
      headerRows: 2,
      rowCount: 5,
      columns: [
        { header: "Wed, 5th Aug 2026", label: "DATE", type: "text" },
        { label: "QTY", type: "text" },
      ],
      cells: { A3: { v: "10" }, B3: { v: "20" } },
      merges: [],
      is_locked: false,
    };
    expect(sheetDate(s)).toBe("2026-08-05");
  });
});

describe("day scoping for every sheet mode", () => {
  const undated = (): Sheet => ({
    id: "s-u",
    name: "KITCHEN",
    templateId: "reference",
    headerRows: 1,
    rowCount: 5,
    columns: [
      { label: "ITEM", type: "text" },
      { label: "QTY", type: "text" },
    ],
    cells: {},
    merges: [],
    is_locked: false,
  });

  it("treats a sheet with no date column and no header date as row-stamped", () => {
    expect(sheetDayMode(undated())).toBe("rows");
    const withDates = cashSummary();
    withDates.cells[addr(0, 3)] = { v: "07/08/2026" };
    expect(sheetDayMode(withDates)).toBe("column");
  });

  it("hides stamped rows on days they do not belong to and keeps blank rows", () => {
    const s = undated();
    s.cells["A2"] = { v: "Flour" };
    s.cells["B2"] = { v: "10" };
    s.rowDays = { "2": "2026-08-07" };
    const values = {};
    expect(rowVisibleOnDay(s, values, 2, "2026-08-07")).toBe(true);
    expect(rowVisibleOnDay(s, values, 2, "2026-08-05")).toBe(false);
    // blank rows stay usable on any day
    expect(rowVisibleOnDay(s, values, 3, "2026-08-05")).toBe(true);
    expect(sheetAvailableDates(s, values)).toEqual(["2026-08-07"]);
  });

  it("keeps structural rows visible across date filters while still hiding normal rows", () => {
    const s = undated();
    s.structuralRows = [2];
    s.cells["A2"] = { v: "Template label" };
    s.cells["A3"] = { v: "Data row" };
    s.rowDays = { "3": "2026-08-07" };
    const values = {};

    expect(rowVisibleOnDay(s, values, 2, "2026-08-05")).toBe(true);
    expect(rowVisibleOnDay(s, values, 2, "2026-08-07")).toBe(true);
    expect(rowVisibleOnDay(s, values, 3, "2026-08-07")).toBe(true);
    expect(rowVisibleOnDay(s, values, 3, "2026-08-05")).toBe(false);
    expect(sheetAvailableDates(s, values)).toEqual(["2026-08-07"]);
  });

  it("date-column sheets keep structural rows visible and hide day-specific rows", () => {
    const s = cashSummary();
    s.structuralRows = [3];
    for (let r = 3; r <= 12; r++) s.cells[addr(0, r)] = { v: "07/08/2026" };
    const ev = evaluateWorkbook({ sheets: [s], activeSheetId: s.id });
    const values = ev[s.id]!;
    const visible = Array.from({ length: 10 }, (_, i) => i + 3).filter((r) =>
      rowVisibleOnDay(s, values, r, "2026-08-05"),
    );
    expect(visible).toEqual([3]);
    expect(sheetAvailableDates(s, values)).toEqual(["2026-08-07"]);
  });

  it("keeps non-dated template rows visible when selecting a day with no saved rows", () => {
    const s = cashSummary();
    s.cells[addr(0, 3)] = { v: "" }; // date cell blank
    s.cells[addr(1, 3)] = { v: "Template row" };
    const ev = evaluateWorkbook({ sheets: [s], activeSheetId: s.id });
    const values = ev[s.id]!;
    expect(rowVisibleOnDay(s, values, 3, "2026-08-08")).toBe(true);
  });

  it("snapshot sheets only appear on their own day", () => {
    const s: Sheet = {
      id: "s-s",
      name: "SNAP",
      templateId: "reference",
      headerRows: 2,
      rowCount: 3,
      columns: [
        { header: "Fri, 7th Aug 2026", label: "DATE", type: "text" },
        { label: "QTY", type: "text" },
      ],
      cells: { A3: { v: "1" } },
      merges: [],
      is_locked: false,
    };
    expect(sheetDayMode(s)).toBe("snapshot");
    expect(rowVisibleOnDay(s, {}, 3, "2026-08-07")).toBe(true);
    expect(rowVisibleOnDay(s, {}, 3, "2026-08-05")).toBe(false);
  });

  it("keeps structural rows visible in snapshot sheets regardless of filter day", () => {
    const s: Sheet = {
      id: "s-s",
      name: "SNAP",
      templateId: "reference",
      headerRows: 2,
      rowCount: 4,
      columns: [
        { header: "Fri, 7th Aug 2026", label: "DATE", type: "text" },
        { label: "QTY", type: "text" },
      ],
      structuralRows: [3],
      cells: { A3: { v: "STATIC" }, A4: { v: "1" } },
      merges: [],
      is_locked: false,
    };
    expect(sheetDayMode(s)).toBe("snapshot");
    expect(rowVisibleOnDay(s, {}, 3, "2026-08-05")).toBe(true);
    expect(rowVisibleOnDay(s, {}, 3, "2026-08-07")).toBe(true);
    expect(rowVisibleOnDay(s, {}, 4, "2026-08-05")).toBe(false);
  });
});
