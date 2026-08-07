import { describe, it, expect } from "vitest";
import { reconcileReferenceHeaders } from "./reference-reconcile";
import type { Sheet } from "./types";

function sheet(over: Partial<Sheet>): Sheet {
  return {
    id: "s-test",
    name: "TEST",
    templateId: "reference",
    headerRows: 2,
    rowCount: 10,
    columns: [],
    cells: {},
    merges: [],
    is_locked: false,
    ...over,
  };
}

function proto(
  columns: { label: string }[],
  merges: { r1: number; c1: number; r2: number; c2: number }[] = [],
): Sheet {
  return sheet({
    columns: columns.map((c) => ({ label: c.label, type: "text" as const })),
    merges,
  });
}

describe("reconcileReferenceHeaders", () => {
  it("moves row-3 label cells into column labels and drops them", () => {
    const s = sheet({
      columns: [
        { label: "", type: "text" },
        { label: "", type: "text" },
      ],
      cells: { A3: { v: "S/N" }, B3: { v: "NAME" }, A4: { v: "1" }, B4: { v: "EKOM" } },
    });
    reconcileReferenceHeaders(s, proto([{ label: "S/N" }, { label: "NAME" }]));
    expect(s.columns[0].label).toBe("S/N");
    expect(s.columns[1].label).toBe("NAME");
    expect(s.cells["A3"]).toBeUndefined();
    expect(s.cells["B3"]).toBeUndefined();
    // data cells are untouched
    expect(s.cells["A4"].v).toBe("1");
    expect(s.cells["B4"].v).toBe("EKOM");
  });

  it("keeps sub-header cells that are not the column label", () => {
    const s = sheet({
      columns: [
        { label: "", type: "text" },
        { label: "", type: "text" },
      ],
      cells: { A3: { v: "MONDAY" }, A5: { v: "NOP" }, B5: { v: "PAID" }, A6: { v: "1" } },
    });
    reconcileReferenceHeaders(s, proto([{ label: "MONDAY" }, { label: "" }]));
    expect(s.columns[0].label).toBe("MONDAY");
    expect(s.columns[1].label).toBe("");
    expect(s.cells["A3"]).toBeUndefined();
    // NOP / PAID sub-labels (rows 5-6) are preserved
    expect(s.cells["A5"].v).toBe("NOP");
    expect(s.cells["B5"].v).toBe("PAID");
    expect(s.cells["A6"].v).toBe("1");
  });

  it("falls back to the stored cell label when the prototype differs", () => {
    const s = sheet({
      columns: [{ label: "", type: "text" }],
      cells: { A3: { v: "SN" }, A4: { v: "1" } },
    });
    reconcileReferenceHeaders(s, proto([{ label: "+" }]));
    expect(s.columns[0].label).toBe("SN");
    expect(s.cells["A3"]).toBeUndefined();
  });

  it("adds missing row-1/row-2 merges from the prototype", () => {
    const s = sheet({
      columns: [
        { label: "", type: "text" },
        { label: "", type: "text" },
        { label: "", type: "text" },
      ],
      cells: { A3: { v: "S/N" }, B3: { v: "NAME" } },
      merges: [{ r1: 1, c1: 0, r2: 1, c2: 2 }],
    });
    reconcileReferenceHeaders(
      s,
      proto(
        [{ label: "S/N" }, { label: "NAME" }, { label: "" }],
        [
          { r1: 1, c1: 0, r2: 1, c2: 2 },
          { r1: 2, c1: 0, r2: 2, c2: 1 },
          { r1: 6, c1: 0, r2: 6, c2: 2 }, // data-region merge: ignored
        ],
      ),
    );
    expect(s.merges).toContainEqual({ r1: 2, c1: 0, r2: 2, c2: 1 });
    expect(s.merges).not.toContainEqual({ r1: 6, c1: 0, r2: 6, c2: 2 });
  });

  it("leaves sheets that already carry labels untouched", () => {
    const s = sheet({
      columns: [
        { label: "S/N", type: "text" },
        { label: "NAME", type: "text" },
      ],
      cells: { A3: { v: "S/N" }, B4: { v: "EKOM" } },
    });
    const before = JSON.stringify(s);
    reconcileReferenceHeaders(s, proto([{ label: "S/N" }, { label: "NAME" }]));
    expect(JSON.stringify(s)).toBe(before);
  });

  it("leaves multi-row legacy headers (labels on rows 4-5) untouched", () => {
    const s = sheet({
      columns: [
        { label: "", type: "text" },
        { label: "", type: "text" },
        { label: "", type: "text" },
      ],
      cells: { A4: { v: "S/N" }, B4: { v: "SUNDAY" }, B5: { v: "PRODUCT" }, C5: { v: "SCALE" } },
    });
    const before = JSON.stringify(s);
    reconcileReferenceHeaders(
      s,
      proto([{ label: "S/N" }, { label: "SUNDAY" }, { label: "PRODUCT" }]),
    );
    expect(JSON.stringify(s)).toBe(before);
  });

  it("does nothing when the prototype has no labels", () => {
    const s = sheet({
      columns: [{ label: "", type: "text" }],
      cells: { A3: { v: "ITEM" } },
    });
    const before = JSON.stringify(s);
    reconcileReferenceHeaders(s, proto([{ label: "" }]));
    expect(JSON.stringify(s)).toBe(before);
  });
});
