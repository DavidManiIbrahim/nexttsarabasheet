import { describe, it, expect } from "vitest";
import { addr, evaluateWorkbook } from "./engine";
import { findDateColumn, rowDay, sheetDate, parseDayValue, parseLabelDate } from "./date-filter";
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
      s.cells[addr(0, r)] = { v: `${(r - 3) % 3 + 1}/08/2026` };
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
