import type { Cell, ColumnDef, MergedRange, Sheet } from "./types";
import { CASH_SUMMARY_REFERENCE } from "./reference-sheets";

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

/**
 * Coded table headers modelled on the NEXT TSARABA bakery workbook
 * (B_FEB_BAKERY_2026.xlsx). Users can never type or move headers on the grid —
 * the layout (and therefore every formula reference) is protected.
 */
export const TEMPLATES: SheetTemplate[] = [
  {
    id: "stock-inventory",
    name: "Stock Inventory",
    description: "Flour, sugar, salt & preservatives — stock qty, cost and usage per product",
    defaultRows: 23,
    headerRows: 2,
    structuralRows: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25],
    columns: [
      {
        header: "FLOUR, SUGAR,SALT AND PRESERVATIVES",
        label: "Wed, 5th Aug 2026",
        type: "number",
        f: { align: "center" },
        width: 93,
      },
      { label: "FLOUR/BGS", type: "number", width: 199, f: { align: "center" } },
      { label: "SUGAR/GRMS", type: "number", f: { align: "center" } },
      { label: "SALT/GRMS", type: "number" },
      { label: "SUGAR/GRMS", type: "number", f: { align: "center" } },
      { label: "TOTAL", type: "number" },
      { label: "SALT/GRMS", type: "number", f: { align: "center" } },
      { label: "", type: "number" },
      { label: "PRESERVATIVES/GRMS", type: "number", f: { align: "center" } },
      { label: "TOTAL", type: "number" },
      { label: "TOTAL", type: "number", width: 221, f: { align: "center" } },
      { label: "", type: "number" },
      { label: "", type: "number" },
      { label: "", type: "number" },
      { label: "", type: "number" },
      { label: "", type: "number" },
      { label: "", type: "number" },
      { label: "", type: "number" },
      { label: "", type: "number" },
      { label: "", type: "number" },
      { label: "", type: "number" },
      { label: "", type: "number" },
      { label: "", type: "number" },
    ],
  },
  {
    id: "production",
    name: "PRODUCTION",
    description: "Morning/evening bags produced, damages and quantity ready for sale",
    defaultRows: 22,
    structuralRows: [2, 3],
    columns: [
      {
        label: "Product",
        type: "text",
        header: "date",
      },
      {
        label: "Amount/Bag",
        type: "currency",
        header: "GENERAL RECORDS",
        f: {
          align: "center",
        },
      },
      {
        label: "Price/Loaf",
        type: "currency",
        header: "",
      },
      {
        label: "Morning Bags",
        type: "number",
        header: "",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "Morning Qty",
        type: "number",
        header: "",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "Evening Qty",
        type: "number",
        header: "",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "Damage Qty",
        type: "number",
        header: "",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
    ],
    cells: {
      A3: {
        v: "Product",
      },
      B3: {
        v: "Amount/Bag",
      },
      C3: {
        v: "Price/Loaf",
      },
      D3: {
        v: "Morning Bags produced",
      },
      E3: {
        v: "Total Bags produced /day",
      },
      L3: {
        v: "Damage morning",
      },
      H3: {
        v: "Evening productiion",
      },
      F3: {
        v: "Morning production",
      },
      G3: {
        v: "Amount",
      },
      I3: {
        v: "Amount",
      },
      J3: {
        v: "old stock",
      },
      K3: {
        v: "amount",
      },
      M3: {
        v: "Damage Evening",
        f: {
          numFmt: "currency",
        },
      },
      N3: {
        v: "total damage",
      },
      B2: {
        v: "PRODUCTION",
        f: {
          align: "center",
          bold: true,
        },
      },
    },
    merges: [
      {
        r1: 1,
        c1: 1,
        r2: 1,
        c2: 13,
      },
      {
        r1: 2,
        c1: 1,
        r2: 2,
        c2: 13,
      },
    ],
  },
  {
    id: "general-sales",
    name: "SALES",
    description: "Per-product production, damage and sales quantity/amount roll-up",
    defaultRows: 20,
    columns: [
      {
        label: "Product",
        type: "text",
        header: "",
      },
      {
        label: "Price/Loaf",
        type: "currency",
        header: "",
        width: 112,
      },
      {
        label: "Production Qty",
        type: "number",
        header: "PRODUCTION",
        f: {
          align: "center",
        },
      },
      {
        label: "Production Amount",
        type: "formula",
        formula: "=B{row}*C{row}",
        header: "",
      },
      {
        label: "Damage Qty",
        type: "number",
        header: "Damage",
        f: {
          align: "center",
        },
      },
      {
        label: "Damage Amount",
        type: "formula",
        formula: "=B{row}*E{row}",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
        header: "Total Sold",
        f: {
          align: "center",
        },
      },
      {
        label: "",
        type: "number",
        header: "T",
      },
      {
        label: "Left Over Qty",
        type: "number",
        f: {
          align: "center",
        },
      },
      {
        label: "Left Over Amount",
        type: "formula",
        formula: "=B{row}*G{row}",
      },
      {
        label: "",
        type: "number",
      },
    ],
    cells: {
      A2: {
        v: "Product",
      },
      D2: {
        v: "Amount",
        f: {
          numFmt: "currency",
        },
      },
      F2: {
        v: "Amount",
        f: {
          numFmt: "currency",
        },
      },
      M2: {
        v: "Amount",
        f: {
          numFmt: "currency",
        },
      },
      B2: {
        v: "Price/Loaf",
      },
      C2: {
        v: "Quantity",
      },
      E2: {
        v: "Quantity",
      },
      L2: {
        v: "Quantity",
      },
      J2: {
        v: "Quantity",
      },
      K2: {
        v: "Amount",
      },
    },
    merges: [
      {
        r1: 1,
        c1: 2,
        r2: 1,
        c2: 3,
      },
      {
        r1: 1,
        c1: 4,
        r2: 1,
        c2: 5,
      },
      {
        r1: 1,
        c1: 11,
        r2: 1,
        c2: 12,
      },
      {
        r1: 1,
        c1: 9,
        r2: 1,
        c2: 10,
      },
    ],
  },
  {
    id: "sales-record",
    name: "BAKERY",
    description: "Per-salesperson daily record: damage, return, qty sold, fuel, commission, salary",
    defaultRows: 20,
    structuralRows: [2, 3],
    columns: [
      {
        label: "Product",
        type: "text",
        header: "Name",
      },
      {
        label: "Price/Loaf",
        type: "currency",
        header: "Sales Record",
      },
      {
        label: "Quantity",
        type: "number",
        header: "",
      },
      {
        label: "Damage Qty",
        type: "number",
        header: "",
      },
      {
        label: "Return Qty",
        type: "number",
        header: "",
      },
      {
        label: "Fuel",
        type: "currency",
        header: "",
      },
      {
        label: "Salary",
        type: "currency",
        header: "",
      },
    ],
    cells: {
      A3: {
        v: "Product",
      },
      B3: {
        v: "Price/Loaf",
      },
      C3: {
        v: "Quantity",
      },
      D3: {
        v: "Amount",
      },
      A2: {
        v: "Date",
      },
    },
    merges: [
      {
        r1: 1,
        c1: 1,
        r2: 1,
        c2: 3,
      },
      {
        r1: 2,
        c1: 1,
        r2: 2,
        c2: 3,
      },
    ],
  },
  {
    id: "shop-sales",
    name: "FACTORY",
    description: "Shop/agent record with discount, commission and balance",
    defaultRows: 20,
    columns: [
      {
        label: "Product",
        type: "text",
        header: "Name:",
      },
      {
        label: "Price/Loaf",
        type: "currency",
        header: "",
      },
      {
        label: "Discount",
        type: "currency",
        header: "",
      },
      {
        label: "Quantity",
        type: "number",
        header: "SALES RECORD",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
      {
        label: "",
        type: "number",
      },
    ],
    cells: {
      A3: {
        v: "Product",
      },
      B3: {
        v: "Price/Loaf",
      },
      C3: {
        v: "Discount",
      },
      D3: {
        v: "Quantity",
      },
      E3: {
        v: "Amount",
      },
      F3: {
        v: "Comission",
      },
      G3: {
        v: "Balance",
      },
      A2: {
        v: "Date",
      },
      I3: {
        v: "Total",
      },
      J3: {
        v: "Comission",
      },
      K3: {
        v: "Paid",
      },
      L3: {
        v: "Balance",
      },
      I2: {
        v: "CASH RECORDS",
      },
    },
    merges: [
      {
        r1: 1,
        c1: 1,
        r2: 1,
        c2: 2,
      },
      {
        r1: 2,
        c1: 1,
        r2: 2,
        c2: 6,
      },
      {
        r1: 1,
        c1: 3,
        r2: 1,
        c2: 6,
      },
      {
        r1: 2,
        c1: 8,
        r2: 2,
        c2: 11,
      },
    ],
  },
  {
    id: "cash-summary",
    name: "Cash Summary",
    description: "Daily cash summary: product, left over, damage, commission, balance and expenses",
    defaultRows: 36,
    headerRows: 2,
    structuralRows: [3],
    columns: [
      { header: "CASH SUMARY", label: "DATE", type: "text", f: { align: "center" } },
      { label: "PRODUCTION", type: "text" },
      { label: "LEFT OVER", type: "text" },
      { label: "DAMAGE", type: "text" },
      { label: "COMMISION", type: "text" },
      { label: "S/N", type: "text" },
      { label: "BALANCE", type: "text" },
      { label: "CASH AT HAND", type: "text" },
      { label: "CREDIT", type: "text" },
      { label: "EXPENSES", type: "text" },
      { label: "FUEL", type: "text" },
      { label: "SALARIES", type: "text" },
      { label: "DIFFERENCES", type: "text" },
      { label: "BALANCE B/F", type: "text" },
      { label: "CFTD", type: "text" },
      { label: "AMOUNT", type: "text" },
      { label: "BALANCE", type: "text" },
      { label: "", type: "text" },
    ],
    cells: CASH_SUMMARY_REFERENCE.cells,
    merges: CASH_SUMMARY_REFERENCE.merges,
  },
  {
    id: "production-report",
    name: "Production Report Book",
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
  },
  {
    id: "cash-flow",
    name: "Cash Flow",
    description: "Cash returned per sales point per day",
    defaultRows: 31,
    columns: [
      { label: "Date", type: "text" },
      { label: "Sales Point", type: "text" },
      { label: "Cash In", type: "currency" },
      { label: "Cash Out", type: "currency" },
      { label: "Credit", type: "currency" },
      { label: "Net", type: "formula", formula: "=C{row}-D{row}-E{row}" },
    ],
  },
  {
    id: "expenditure",
    name: "EXPENDITURE",
    description: "Daily itemised spend with running total",
    defaultRows: 30,
    columns: [
      {
        label: "Date",
        type: "text",
      },
      {
        label: "Item",
        type: "text",
        header: "",
      },
      {
        label: "Qty",
        type: "number",
        header: "",
      },
      {
        label: "Unit Cost",
        type: "currency",
        header: "",
      },
    ],
    cells: {
      B2: {
        v: "Item",
      },
      C2: {
        v: "Amount",
      },
      A2: {
        v: "S/N",
      },
    },
    merges: [
      {
        r1: 1,
        c1: 1,
        r2: 1,
        c2: 2,
      },
    ],
  },
  {
    id: "figures",
    name: "FIGURES",
    description: "Profit per bag, margin, damages, tithes/savings/spendings split",
    defaultRows: 20,
    columns: [
      {
        label: "Product",
        type: "text",
      },
      {
        label: "Profit/Bag",
        type: "currency",
      },
      {
        label: "No. Of Bags (NOBP)",
        type: "number",
      },
      {
        label: "",
        type: "number",
        header: "Margin",
      },
      {
        label: "",
        type: "number",
        header: "Damages",
      },
      {
        label: "Damages",
        type: "currency",
        header: "Profit",
      },
      {
        label: "",
        type: "number",
        header: "Tithes (10%)",
      },
      {
        label: "",
        type: "number",
        header: "Savings (60%)",
      },
      {
        label: "",
        type: "number",
        header: "Spendings (30%)",
      },
      {
        label: "",
        type: "number",
        header: "Balance",
      },
      {
        label: "",
        type: "number",
      },
    ],
  },
  {
    id: "pro-forma",
    name: "Pro Forma",
    description: "Weekly bags used, products produced and damages per product",
    defaultRows: 20,
    columns: [
      { label: "Date", type: "text" },
      { label: "Product", type: "text" },
      { label: "Bags Used", type: "number" },
      { label: "Products Produced", type: "number" },
      { label: "Damaged", type: "number" },
      { label: "Net Produced", type: "formula", formula: "=D{row}-E{row}" },
      { label: "Sign", type: "text" },
    ],
  },
  {
    id: "printing",
    name: "Printing (Waybill)",
    description: "Per-salesperson waybill: product, price, quantity and amount",
    defaultRows: 20,
    columns: [
      { label: "Date", type: "text" },
      { label: "Name", type: "text" },
      { label: "Product", type: "text" },
      { label: "Price/Loaf", type: "currency" },
      { label: "Quantity", type: "number" },
      { label: "Amount", type: "formula", formula: "=D{row}*E{row}" },
    ],
  },
  {
    id: "kitchen",
    name: "Kitchen",
    description: "Staff meals per weekday with number of plates and payment",
    defaultRows: 25,
    columns: [
      { label: "S/N", type: "number" },
      { label: "Name", type: "text" },
      { label: "Price", type: "currency" },
      { label: "Mon", type: "number" },
      { label: "Tue", type: "number" },
      { label: "Wed", type: "number" },
      { label: "Thu", type: "number" },
      { label: "Fri", type: "number" },
      { label: "Total Plates", type: "formula", formula: "=SUM(D{row}:H{row})" },
      { label: "Total", type: "formula", formula: "=C{row}*I{row}" },
      { label: "Paid", type: "currency" },
      { label: "Balance", type: "formula", formula: "=J{row}-K{row}" },
    ],
  },
  {
    id: "pay-roll",
    name: "Pay Roll",
    description: "Daily wages, days worked, food, extra and uniform deductions",
    defaultRows: 40,
    columns: [
      { label: "S/N", type: "number" },
      { label: "Name", type: "text" },
      { label: "Daily Wages", type: "currency" },
      { label: "No. Of Days", type: "number" },
      { label: "Total Wages", type: "formula", formula: "=C{row}*D{row}" },
      { label: "Food", type: "currency" },
      { label: "Extra", type: "currency" },
      { label: "Uniform", type: "currency" },
      { label: "Balance", type: "formula", formula: "=E{row}-F{row}+G{row}-H{row}" },
      { label: "Marking", type: "text" },
    ],
  },
  {
    id: "payment",
    name: "Payment (Working Days)",
    description: "Attendance across a 3-week cycle with wages and deductions",
    defaultRows: 40,
    columns: [
      { label: "S/N", type: "number" },
      { label: "Name", type: "text" },
      { label: "Wages", type: "currency" },
      { label: "Mon", type: "number" },
      { label: "Tue", type: "number" },
      { label: "Wed", type: "number" },
      { label: "Thu", type: "number" },
      { label: "Fri", type: "number" },
      { label: "Sat", type: "number" },
      { label: "Total No Of Days", type: "formula", formula: "=SUM(D{row}:I{row})" },
      { label: "Amount", type: "formula", formula: "=C{row}*J{row}" },
      { label: "Description", type: "text" },
      { label: "Deduction", type: "currency" },
      { label: "Balance", type: "formula", formula: "=K{row}-M{row}" },
    ],
  },
  {
    id: "sales-point",
    name: "Sales Point",
    description: "Customer register per sales point with product counts and balance",
    defaultRows: 30,
    columns: [
      { label: "Date", type: "text" },
      { label: "S/N", type: "number" },
      { label: "Name", type: "text" },
      { label: "Phone", type: "text" },
      { label: "Location", type: "text" },
      { label: "Quantity", type: "number" },
      { label: "Price", type: "currency" },
      { label: "Total", type: "formula", formula: "=F{row}*G{row}" },
      { label: "Paid", type: "currency" },
      { label: "Balance", type: "formula", formula: "=H{row}-I{row}" },
    ],
  },
  {
    id: "creditors",
    name: "Creditors",
    description: "Client, purpose, amount, paid and outstanding balance",
    defaultRows: 25,
    columns: [
      { label: "S/N", type: "number" },
      { label: "Client", type: "text" },
      { label: "Purpose", type: "text" },
      { label: "Amount", type: "currency" },
      { label: "Paid", type: "currency" },
      { label: "Balance", type: "formula", formula: "=D{row}-E{row}" },
    ],
  },
  {
    id: "budget",
    name: "Budget (Weekly)",
    description: "Weekly budget by client/purpose with paid and balance",
    defaultRows: 25,
    columns: [
      { label: "S/N", type: "number" },
      { label: "Week", type: "text" },
      { label: "Client", type: "text" },
      { label: "Purpose", type: "text" },
      { label: "Amount", type: "currency" },
      { label: "Paid", type: "currency" },
      { label: "Balance", type: "formula", formula: "=E{row}-F{row}" },
    ],
  },
  {
    id: "target",
    name: "Production Target",
    description: "Daily product target by scale",
    defaultRows: 25,
    columns: [
      { label: "S/N", type: "number" },
      { label: "Day", type: "text" },
      { label: "Product", type: "text" },
      { label: "Scale", type: "number" },
      { label: "Target Bags", type: "number" },
      { label: "Target Value", type: "formula", formula: "=D{row}*E{row}" },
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
