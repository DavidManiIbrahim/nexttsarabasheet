import type { ColumnDef, Sheet } from "./types";

export type SheetTemplate = {
  id: string;
  name: string;
  description: string;
  columns: ColumnDef[];
  defaultRows: number;
};

/**
 * Coded table headers. Users can never type or move headers on the grid —
 * the layout (and therefore every formula reference) is protected.
 */
export const TEMPLATES: SheetTemplate[] = [
  {
    id: "budget",
    name: "Budget",
    description: "Item / Qty / Unit price with a coded Total column",
    defaultRows: 12,
    columns: [
      { label: "Item", type: "text" },
      { label: "Qty", type: "number" },
      { label: "Unit Price", type: "currency" },
      { label: "Total", type: "formula", formula: "=B{row}*C{row}" },
    ],
  },
  {
    id: "inventory",
    name: "Inventory",
    description: "SKU stock tracking with reorder value",
    defaultRows: 12,
    columns: [
      { label: "SKU", type: "text" },
      { label: "Product", type: "text" },
      { label: "On Hand", type: "number" },
      { label: "Cost", type: "currency" },
      { label: "Stock Value", type: "formula", formula: "=C{row}*D{row}" },
    ],
  },
  {
    id: "timesheet",
    name: "Timesheet",
    description: "Hours logged per person with billable amount",
    defaultRows: 12,
    columns: [
      { label: "Person", type: "text" },
      { label: "Task", type: "text" },
      { label: "Hours", type: "number" },
      { label: "Rate", type: "currency" },
      { label: "Amount", type: "formula", formula: "=C{row}*D{row}" },
    ],
  },
  {
    id: "summary",
    name: "Summary",
    description: "Blank label/value sheet for cross-sheet roll-ups",
    defaultRows: 10,
    columns: [
      { label: "Metric", type: "text" },
      { label: "Value", type: "number" },
      { label: "Notes", type: "text" },
    ],
  },
];

export function getTemplate(id: string): SheetTemplate {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];
}

export function rowFormula(formula: string, row: number): string {
  return formula.replace(/\{row\}/g, String(row));
}

export function createSheet(templateId: string, name: string, id: string): Sheet {
  const t = getTemplate(templateId);
  return {
    id,
    name,
    templateId: t.id,
    columns: t.columns.map((c) => ({ ...c })),
    rowCount: t.defaultRows,
    cells: {},
    merges: [],
    is_locked: false,
  };
}
