import { describe, it, expect } from "vitest";
import { GENERATED_SHEETS } from "./reference-sheets";
import { addr } from "./engine";
import { sheetDayMode, sheetSyncDate, todayKey } from "./date-filter";
import type { Sheet } from "./types";

function clone(s: Sheet): Sheet {
  return JSON.parse(JSON.stringify(s)) as Sheet;
}

function rowStampedSheet(): Sheet {
  const rows = GENERATED_SHEETS.map(clone).find((s) => sheetDayMode(s) === "rows");
  if (!rows) throw new Error("expected a row-stamped reference sheet");
  return rows;
}

describe("sheetSyncDate (pending-edit bucket day)", () => {
  it("keys row-stamped sheets to today even when no day filter is set", () => {
    // Regression: edits on these sheets were queued under today's day, but the
    // flush looked them up under the (null) filter day, so they were never saved.
    const rows = rowStampedSheet();
    expect(sheetSyncDate(rows, null)).toBe(todayKey());
    expect(sheetSyncDate(rows, "2026-08-05")).toBe(todayKey());
  });

  it("keys date-column sheets to the active filter day, or today when unset", () => {
    const sheet = rowStampedSheet();
    // A date value in a data row turns the sheet into a date-column sheet.
    const dataRow = (sheet.headerRows ?? 1) + 1;
    sheet.cells[addr(0, dataRow)] = { v: "2026-08-05" } as Sheet["cells"][string];
    expect(sheetDayMode(sheet)).toBe("column");
    expect(sheetSyncDate(sheet, "2026-08-05")).toBe("2026-08-05");
    expect(sheetSyncDate(sheet, null)).toBe(todayKey());
  });
});
