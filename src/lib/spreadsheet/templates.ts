import type { Cell, ColumnDef, MergedRange, Sheet } from "./types";

export type SheetTemplate = {
  id: string;
  name: string;
  description: string;
  columns: ColumnDef[];
  defaultRows: number;
  /** sticky header rows: 1 (default) or 2 (a group header row above sub-columns) */
  headerRows?: 1 | 2;
  /** Rows that are structural/template-only and should not be stamped with days. */
  structuralRows?: number[];
  /** pre-filled cells copied into the sheet when it is created */
  cells?: Record<string, Cell>;
  /** merged ranges copied into the sheet when it is created */
  merges?: MergedRange[];
};

const REPORT_RED = "#CC0000";

/** Fixed labels of the production report book (per-day blocks and footer). */
function productionReportCells(): Record<string, Cell> {
  const red = { bold: true, align: "left" as const, color: REPORT_RED };
  const cells: Record<string, Cell> = {};
  for (let d = 0; d < 7; d++) {
    const r = 3 + d * 2;
    cells[`B${r}`] = { v: "BAGS USED", f: { ...red } };
    cells[`B${r + 1}`] = { v: "PRODUCED", f: { ...red } };
  }
  cells["A17"] = { v: "MD/CEO", f: { ...red } };
  cells["C17"] = { v: "REMARKS:", f: { ...red } };
  cells["W17"] = { v: "DATE", f: { bold: true, align: "center", color: REPORT_RED } };
  return cells;
}

/**
 * Templates for the main-page sheets that are not imported from the workbook
 * (the 13 reference sheets come from reference-sheets.ts). Each template is
 * exactly what the main page shows, so resetting a sheet restores that layout.
 * Users cannot add sheets; headers are coded and protected.
 */
export const TEMPLATES: SheetTemplate[] = [
  {
    id: "production-report",
    name: "A.Production Report",
    description:
      "Next Tsaraba daily production report: bags used/produced, staff and damaged bread",
    defaultRows: 17,
    headerRows: 2,
    columns: [
      { label: "DATE", type: "text", f: { align: "center" } },
      { label: "", type: "text" },
      {
        label: "3CM",
        type: "number",
        f: { align: "right" },
        header: "TOTAL NUMBER OF BAGS PRODUCED USED/",
      },
      { label: "TOP", type: "number", f: { align: "right" } },
      { label: "SUP", type: "number", f: { align: "right" } },
      { label: "EZE", type: "number", f: { align: "right" } },
      { label: "BRY", type: "number", f: { align: "right" } },
      { label: "5CM", type: "number", f: { align: "right" } },
      { label: "MAT", type: "number", f: { align: "right" } },
      { label: "MAC", type: "number", f: { align: "right" } },
      {
        label: "TOTAL PROD",
        type: "formula",
        formula: "=C{row}+D{row}+E{row}+F{row}+G{row}+H{row}+I{row}+J{row}",
        f: { align: "right", numFmt: "number" },
      },
      {
        label: "BAKER:",
        type: "number",
        f: { align: "right" },
        header: "TOTAL NUMBER OF PRODUCTION STAFF",
      },
      { label: "PKGS", type: "number", f: { align: "right" } },
      { label: "MNGMT", type: "number", f: { align: "right" } },
      {
        label: "TOTAL",
        type: "formula",
        formula: "=L{row}+M{row}+N{row}",
        f: { align: "right", numFmt: "number" },
      },
      {
        label: "3CM",
        type: "number",
        f: { align: "right" },
        header: "TOTAL NUMBER OF DAMAGED BREAD PRODUCED",
      },
      { label: "TOP", type: "number", f: { align: "right" } },
      { label: "SUP", type: "number", f: { align: "right" } },
      { label: "EZE", type: "number", f: { align: "right" } },
      { label: "BRY", type: "number", f: { align: "right" } },
      { label: "5CM", type: "number", f: { align: "right" } },
      { label: "MAT", type: "number", f: { align: "right" } },
      { label: "MAC", type: "number", f: { align: "right" } },
      {
        label: "TOTAL",
        type: "formula",
        formula: "=P{row}+Q{row}+R{row}+S{row}+T{row}+U{row}+V{row}+W{row}",
        f: { align: "right", numFmt: "number" },
      },
      { label: "SIGN", type: "text", f: { align: "center" } },
    ],
    cells: productionReportCells(),
    merges: [
      // two-tier header: DATE / blank label / SIGN span both header rows; the three
      // groups (produced, staff, damaged) span header row 1 only
      { r1: 1, r2: 2, c1: 0, c2: 0 },
      { r1: 1, r2: 2, c1: 1, c2: 1 },
      { r1: 1, r2: 1, c1: 2, c2: 10 },
      { r1: 1, r2: 1, c1: 11, c2: 14 },
      { r1: 1, r2: 1, c1: 15, c2: 23 },
      { r1: 1, r2: 2, c1: 24, c2: 24 },
      // day blocks: date, staff columns and sign span both rows of each block
      ...[3, 5, 7, 9, 11, 13, 15].flatMap((r) => [
        { r1: r, r2: r + 1, c1: 0, c2: 0 },
        { r1: r, r2: r + 1, c1: 11, c2: 11 },
        { r1: r, r2: r + 1, c1: 12, c2: 12 },
        { r1: r, r2: r + 1, c1: 13, c2: 13 },
        { r1: r, r2: r + 1, c1: 14, c2: 14 },
        { r1: r, r2: r + 1, c1: 24, c2: 24 },
      ]),
      // footer
      { r1: 17, r2: 17, c1: 0, c2: 1 },
      { r1: 17, r2: 17, c1: 2, c2: 21 },
      { r1: 17, r2: 17, c1: 22, c2: 24 },
    ],
  },
  {
    id: "summary",
    name: "Summary",
    description: "Blank label/value sheet for cross-sheet roll-ups",
    defaultRows: 15,
    columns: [
      { label: "Metric", type: "text" },
      { label: "Value", type: "number" },
      { label: "Notes", type: "text" },
    ],
    cells: {
      A2: { v: "Total production value", f: { bold: true } },
      B2: { v: "=SUM('A.CASH SUMMARY'!B4:B30)", f: { numFmt: "currency", bold: true } },
      A3: { v: "Total damage value" },
      B3: { v: "=SUM('A.CASH SUMMARY'!D4:D30)", f: { numFmt: "currency" } },
      A4: { v: "Total sales amount" },
      B4: { v: "=SUM('A.CASH SUMMARY'!H4:H30)", f: { numFmt: "currency" } },
      A5: { v: "Total expenditure" },
      B5: { v: "=SUM('A.CASH SUMMARY'!K4:K30)", f: { numFmt: "currency" } },
      A6: { v: "Stock value" },
      B6: { v: "='A.STOCK INVENTORY'!I24", f: { numFmt: "currency" } },
      A7: { v: "Payroll balance" },
      B7: { v: "=SUM('PAY ROLL'!I3:I30)", f: { numFmt: "currency" } },
      A8: { v: "Cash summary balance" },
      B8: { v: "='A.CASH SUMMARY'!G30", f: { numFmt: "currency" } },
    },
  },
];

/** The template with this id, or undefined (e.g. sheets made with the removed "+ Sheet"). */
export function getTemplate(id: string): SheetTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

export function rowFormula(formula: string, row: number): string {
  return formula.replace(/\{row\}/g, String(row));
}

export function createSheet(templateId: string, name: string, id: string): Sheet {
  const t = getTemplate(templateId);
  if (!t) throw new Error(`Unknown sheet template "${templateId}"`);
  return {
    id,
    name,
    templateId: t.id,
    columns: t.columns.map((c) => ({ ...c })),
    rowCount: t.defaultRows,
    headerRows: t.headerRows,
    structuralRows: t.structuralRows ? [...t.structuralRows] : undefined,
    cells: t.cells ? cloneCells(t.cells) : {},
    merges: t.merges ? t.merges.map((m) => ({ ...m })) : [],
    is_locked: false,
  };
}

/** Deep-copies cells (values + formats) so template cells are never shared. */
function cloneCells(cells: Record<string, Cell>): Record<string, Cell> {
  const out: Record<string, Cell> = {};
  for (const key of Object.keys(cells)) {
    const c = cells[key];
    out[key] = c.f ? { v: c.v, f: { ...c.f } } : { v: c.v };
  }
  return out;
}
