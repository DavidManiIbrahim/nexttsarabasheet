import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/lib/auth/auth-store";
import {
  addr,
  evaluateWorkbook,
  indexToCol,
  parseAddr,
  shiftFormula,
  type Evaluated,
} from "@/lib/spreadsheet/engine";
import { createSheet, rowFormula } from "@/lib/spreadsheet/templates";
import type {
  AuditEntry,
  Cell,
  CellFormat,
  ColumnDef,
  ColumnType,
  Sheet,
  Workbook,
} from "@/lib/spreadsheet/types";

const WB_KEY = "sheets.workbook.v2";
const AUDIT_KEY = "sheets.audit.v1";
const MAX_HISTORY = 100;

export type CellRangeSel = { r1: number; c1: number; r2: number; c2: number };

export type Clipboard = {
  rows: (Cell | undefined)[][];
  origin: { row: number; col: number };
};

type WorkbookValue = {
  workbook: Workbook;
  sheet: Sheet;
  evaluated: Evaluated;
  audit: AuditEntry[];
  canUndo: boolean;
  canRedo: boolean;
  clipboard: Clipboard | null;
  lastError: string | null;
  clearError: () => void;
  setActiveSheet: (id: string) => void;
  setCell: (key: string, value: string) => boolean;
  clearCells: (keys: string[]) => void;
  setFormat: (keys: string[], patch: CellFormat) => void;
  addRow: () => void;
  deleteRow: (row: number) => void;
  addColumn: (label: string, type: ColumnType, formula?: string) => boolean;
  mergeRange: (r1: number, c1: number, r2: number, c2: number) => boolean;
  unmergeRange: (r1: number, c1: number, r2: number, c2: number) => boolean;
  addSheet: (templateId: string, name: string) => void;
  deleteSheet: (id: string) => void;
  setLocked: (id: string, locked: boolean) => void;
  finalizeSheet: () => void;
  recalcAndLock: () => void;
  undo: () => void;
  redo: () => void;
  copy: (sel: CellRangeSel) => void;
  paste: (target: { row: number; col: number }) => void;
  clearAudit: () => void;
};

const Ctx = createContext<WorkbookValue | null>(null);

const PRODUCTS: Array<[string, number, number]> = [
  // product, price/loaf, amount/bag
  ["COCOANUT", 800, 52000],
  ["TOP", 550, 48000],
  ["SUPPER", 550, 48000],
  ["EXECUTIVE", 420, 42000],
  ["BROWN", 300, 38000],
  ["ROUND", 300, 38000],
  ["SCONT", 800, 52000],
  ["NATURAL", 100, 26000],
  ["MACHINE", 150, 30000],
  ["DONUT", 1200, 60000],
];

const INGREDIENTS: Array<[string, number, number]> = [
  ["FLOUR", 50000, 62000],
  ["SUGAR", 50000, 58000],
  ["SALT", 50000, 12000],
  ["PRESERVATIVES", 20000, 26000],
];

function sheetFrom(templateId: string, name: string, id: string, cells: Record<string, Cell>): Sheet {
  const s = createSheet(templateId, name, id);
  s.cells = cells;
  return s;
}

function initialWorkbook(): Workbook {
  const inventoryCells: Record<string, Cell> = {};
  INGREDIENTS.forEach(([label, unit, cost], i) => {
    const r = i + 2;
    inventoryCells[`A${r}`] = { v: label };
    inventoryCells[`B${r}`] = { v: String(unit) };
    inventoryCells[`C${r}`] = { v: String(cost), f: { numFmt: "currency" } };
  });
  const inventory = sheetFrom("stock-inventory", "A.Stock Inventory", "s-inventory", inventoryCells);

  const productionCells: Record<string, Cell> = {};
  PRODUCTS.forEach(([label, price, perBag], i) => {
    const r = i + 2;
    productionCells[`A${r}`] = { v: label };
    productionCells[`B${r}`] = { v: String(perBag), f: { numFmt: "currency" } };
    productionCells[`C${r}`] = { v: String(price), f: { numFmt: "currency" } };
  });
  const production = sheetFrom("production", "A.Production", "s-production", productionCells);

  const salesCells: Record<string, Cell> = {};
  PRODUCTS.forEach(([, , ], i) => {
    const r = i + 2;
    salesCells[`A${r}`] = { v: `=A.Production!A${r}` };
    salesCells[`B${r}`] = { v: `=A.Production!C${r}`, f: { numFmt: "currency" } };
    salesCells[`C${r}`] = { v: `=A.Production!I${r}` };
    salesCells[`E${r}`] = { v: `=A.Production!K${r}` };
  });
  const generalSales = sheetFrom("general-sales", "A.General Sales", "s-general-sales", salesCells);

  const routeCells: Record<string, Cell> = {};
  PRODUCTS.forEach((_, i) => {
    const r = i + 2;
    routeCells[`A${r}`] = { v: `=A.Production!A${r}` };
    routeCells[`B${r}`] = { v: `=A.Production!C${r}`, f: { numFmt: "currency" } };
  });
  const usman = sheetFrom("sales-record", "1.Usman", "s-usman", routeCells);
  const wakili = sheetFrom("sales-record", "1.Wakili", "s-wakili", clone(routeCells));
  const shop = sheetFrom("shop-sales", "3.Bakery Shop", "s-bakery-shop", {
    ...PRODUCTS.reduce<Record<string, Cell>>((acc, _, i) => {
      const r = i + 2;
      acc[`A${r}`] = { v: `=A.Production!A${r}` };
      acc[`B${r}`] = { v: `=A.Production!C${r}`, f: { numFmt: "currency" } };
      return acc;
    }, {}),
  });

  const cashSummary = sheetFrom("cash-summary", "A.Cash Summary", "s-cash-summary", {
    A2: { v: "Day 1" },
    B2: { v: "=SUM('A.General Sales'!J2:J21)", f: { numFmt: "currency" } },
    C2: { v: "=SUM('A.General Sales'!H2:H21)", f: { numFmt: "currency" } },
    D2: { v: "=SUM('A.General Sales'!F2:F21)", f: { numFmt: "currency" } },
    E2: { v: "='1.Usman'!K2+'1.Wakili'!K2", f: { numFmt: "currency" } },
    I2: { v: "=SUM(A.Expenditure!E2:E31)", f: { numFmt: "currency" } },
  });

  const cashFlow = sheetFrom("cash-flow", "A.Cash Flow", "s-cash-flow", {
    A2: { v: "Day 1" },
    B2: { v: "1.Usman" },
    C2: { v: "=SUM('1.Usman'!J2:J21)", f: { numFmt: "currency" } },
    A3: { v: "Day 1" },
    B3: { v: "1.Wakili" },
    C3: { v: "=SUM('1.Wakili'!J2:J21)", f: { numFmt: "currency" } },
    A4: { v: "Day 1" },
    B4: { v: "3.Bakery Shop" },
    C4: { v: "=SUM('3.Bakery Shop'!E2:E21)", f: { numFmt: "currency" } },
  });

  const expenditure = sheetFrom("expenditure", "A.Expenditure", "s-expenditure", {
    A2: { v: "Day 1" },
    B2: { v: "FUEL" },
    C2: { v: "1" },
    D2: { v: "4000", f: { numFmt: "currency" } },
    A3: { v: "Day 1" },
    B3: { v: "WATER" },
    C3: { v: "1" },
    D3: { v: "3600", f: { numFmt: "currency" } },
  });

  const figures = sheetFrom("figures", "Figures", "s-figures", {
    ...PRODUCTS.reduce<Record<string, Cell>>((acc, _, i) => {
      const r = i + 2;
      acc[`A${r}`] = { v: `=A.Production!A${r}` };
      acc[`C${r}`] = { v: `=A.Production!F${r}` };
      acc[`E${r}`] = { v: `='A.General Sales'!F${r}`, f: { numFmt: "currency" } };
      return acc;
    }, {}),
  });

  const proForma = sheetFrom("pro-forma", "Pro.Form", "s-pro-form", {});
  const printing = sheetFrom("printing", "Printing", "s-printing", {});
  const kitchen = sheetFrom("kitchen", "Kitchen", "s-kitchen", { A2: { v: "1" }, C2: { v: "150", f: { numFmt: "currency" } } });
  const payRoll = sheetFrom("pay-roll", "Pay Roll", "s-pay-roll", {
    A2: { v: "1" },
    B2: { v: "SAMSON YOHANNAH" },
    C2: { v: "1200", f: { numFmt: "currency" } },
    A3: { v: "2" },
    B3: { v: "CHRISTOPHER DENNIS" },
    C3: { v: "1000", f: { numFmt: "currency" } },
  });
  const payment = sheetFrom("payment", "Payment", "s-payment", {});
  const salesPoint = sheetFrom("sales-point", "Sales Point", "s-sales-point", {});
  const creditors = sheetFrom("creditors", "Creditors", "s-creditors", { A2: { v: "1" } });
  const budget = sheetFrom("budget", "Budget", "s-budget", {
    A2: { v: "1" },
    B2: { v: "WEEK 1" },
    C2: { v: "STAFF" },
    D2: { v: "WAGES" },
  });
  const target = sheetFrom("target", "Target", "s-target", {});

  const summary = sheetFrom("summary", "Summary", "s-summary", {
    A2: { v: "Total production value", f: { bold: true } },
    B2: { v: "=SUM(A.Production!J2:J21)", f: { numFmt: "currency", bold: true } },
    A3: { v: "Total damage value" },
    B3: { v: "=SUM(A.Production!L2:L21)", f: { numFmt: "currency" } },
    A4: { v: "Total sales amount" },
    B4: { v: "=SUM('A.General Sales'!J2:J21)", f: { numFmt: "currency" } },
    A5: { v: "Total expenditure" },
    B5: { v: "=SUM(A.Expenditure!E2:E31)", f: { numFmt: "currency" } },
    A6: { v: "Stock value" },
    B6: { v: "=SUM('A.Stock Inventory'!I2:I21)", f: { numFmt: "currency" } },
    A7: { v: "Payroll balance" },
    B7: { v: "=SUM('Pay Roll'!I2:I41)", f: { numFmt: "currency" } },
  });

  return {
    sheets: [
      inventory,
      production,
      generalSales,
      usman,
      wakili,
      shop,
      cashSummary,
      cashFlow,
      expenditure,
      figures,
      proForma,
      printing,
      kitchen,
      payRoll,
      payment,
      salesPoint,
      creditors,
      budget,
      target,
      summary,
    ],
    activeSheetId: production.id,
  };
}


function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function WorkbookProvider({ children }: { children: ReactNode }) {
  const { currentUser, isAdmin } = useAuth();
  const [workbook, setWorkbook] = useState<Workbook>(() => initialWorkbook());
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [past, setPast] = useState<Workbook[]>([]);
  const [future, setFuture] = useState<Workbook[]>([]);
  const [clipboard, setClipboard] = useState<Clipboard | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const wbRef = useRef(workbook);
  wbRef.current = workbook;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(WB_KEY);
      if (raw) setWorkbook(JSON.parse(raw) as Workbook);
      const a = window.localStorage.getItem(AUDIT_KEY);
      if (a) setAudit(JSON.parse(a) as AuditEntry[]);
    } catch {
      /* keep defaults */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) window.localStorage.setItem(WB_KEY, JSON.stringify(workbook));
  }, [workbook, hydrated]);

  useEffect(() => {
    if (hydrated) window.localStorage.setItem(AUDIT_KEY, JSON.stringify(audit.slice(0, 500)));
  }, [audit, hydrated]);

  const log = useCallback(
    (action: string, detail: string) => {
      setAudit((prev) =>
        [
          {
            id: `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            ts: Date.now(),
            userId: currentUser?.id ?? "anonymous",
            userName: currentUser?.name ?? "Anonymous",
            role: currentUser?.role ?? "user",
            action,
            detail,
          },
          ...prev,
        ].slice(0, 500),
      );
    },
    [currentUser],
  );

  /** Applies a change with undo history. */
  const mutate = useCallback((fn: (draft: Workbook) => void) => {
    setWorkbook((prev) => {
      const snapshot = clone(prev);
      const next = clone(prev);
      fn(next);
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), snapshot]);
      setFuture([]);
      return next;
    });
  }, []);

  const sheet = useMemo(
    () => workbook.sheets.find((s) => s.id === workbook.activeSheetId) ?? workbook.sheets[0],
    [workbook],
  );

  const evaluated = useMemo(() => evaluateWorkbook(workbook), [workbook]);

  const deny = useCallback((msg: string) => {
    setLastError(msg);
    return false;
  }, []);

  /* -------------------- RBAC guard for a cell write -------------------- */
  const guardWrite = useCallback(
    (target: Sheet, key: string, nextValue: string): boolean => {
      if (!currentUser) return deny("Sign in to edit.");
      const a = parseAddr(key);
      if (!a) return deny("Invalid cell.");
      if (a.row === 1) return deny("Header cells are locked by the sheet schema.");
      if (target.is_locked) return deny(`"${target.name}" is locked. An admin must unlock it.`);
      const col = target.columns[a.col];
      if (!col) return deny("Cell is outside the coded table.");
      if (col.type === "formula" && !isAdmin)
        return deny(`"${col.label}" is a coded formula column — admins only.`);
      const existing = target.cells[key]?.v ?? "";
      if (!isAdmin) {
        if (existing !== "" && nextValue !== existing)
          return deny("Standard users can add new data but cannot update existing values.");
        if (nextValue === "" && existing !== "")
          return deny("Standard users cannot delete data.");
      }
      return true;
    },
    [currentUser, isAdmin, deny],
  );

  const setCell = useCallback(
    (key: string, value: string) => {
      const target = sheet;
      const a = parseAddr(key);
      if (!a) return deny("Invalid cell.");
      // Admins can rename a coded header by editing row 1.
      if (a.row === 1) {
        if (!isAdmin) return deny("Only admins can edit headers.");
        if (target.is_locked) return deny(`"${target.name}" is locked. An admin must unlock it.`);
        const col = target.columns[a.col];
        if (!col) return deny("Cell is outside the coded table.");
        const label = value.trim();
        if (label === "") return deny("Header needs a name.");
        if (label === col.label) return true;
        mutate((draft) => {
          const s = draft.sheets.find((x) => x.id === target.id)!;
          const c = s.columns[a.col];
          if (c) c.label = label;
        });
        log("column.update", `${target.name}: header ${indexToCol(a.col)} renamed to "${label}"`);
        return true;
      }
      if (!guardWrite(target, key, value)) return false;
      const before = target.cells[key]?.v ?? "";
      if (before === value) return true;
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        const prevFmt = s.cells[key]?.f;
        if (value === "") delete s.cells[key];
        else s.cells[key] = { v: value, ...(prevFmt ? { f: prevFmt } : {}) };
        // keep coded formula columns populated for a touched row
        s.columns.forEach((col, ci) => {
          if (col.type !== "formula" || !col.formula) return;
          const fkey = addr(ci, a.row);
          if (!s.cells[fkey]) {
            s.cells[fkey] = { v: rowFormula(col.formula, a.row), f: { numFmt: "currency" } };
          }
        });
      });
      log("cell.update", `${target.name}!${key}: "${before}" → "${value}"`);
      return true;
    },
    [sheet, isAdmin, guardWrite, mutate, log, deny],
  );

  const clearCells = useCallback(
    (keys: string[]) => {
      if (!isAdmin) {
        deny("Standard users cannot delete data.");
        return;
      }
      const target = sheet;
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return;
      }
      const editable = keys.filter((k) => (parseAddr(k)?.row ?? 1) > 1);
      if (!editable.length) return;
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        for (const k of editable) delete s.cells[k];
      });
      log("cell.delete", `${target.name}: cleared ${editable.length} cell(s)`);
    },
    [isAdmin, sheet, mutate, log, deny],
  );

  const setFormat = useCallback(
    (keys: string[], patch: CellFormat) => {
      const target = sheet;
      if (!currentUser) return;
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return;
      }
      if (!isAdmin) {
        deny("Standard users cannot change formatting.");
        return;
      }
      const headers = keys.filter((k) => (parseAddr(k)?.row ?? 1) === 1);
      const editable = keys.filter((k) => (parseAddr(k)?.row ?? 1) > 1);
      if (!headers.length && !editable.length) return;
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        for (const k of headers) {
          const c = s.columns[parseAddr(k)!.col];
          if (c) c.f = { ...c.f, ...patch };
        }
        for (const k of editable) {
          const cur = s.cells[k] ?? { v: "" };
          s.cells[k] = { ...cur, f: { ...cur.f, ...patch } };
        }
      });
      log("cell.format", `${target.name}: ${JSON.stringify(patch)} on ${keys.length} cell(s)`);
    },
    [sheet, currentUser, isAdmin, mutate, log, deny],
  );

  const addRow = useCallback(() => {
    const target = sheet;
    if (!currentUser) return;
    if (target.is_locked) {
      deny(`"${target.name}" is locked.`);
      return;
    }
    mutate((draft) => {
      const s = draft.sheets.find((x) => x.id === target.id)!;
      s.rowCount += 1;
      const row = s.rowCount + 1;
      s.columns.forEach((col, ci) => {
        if (col.type === "formula" && col.formula) {
          s.cells[addr(ci, row)] = { v: rowFormula(col.formula, row), f: { numFmt: "currency" } };
        }
      });
    });
    log("row.create", `${target.name}: added row ${target.rowCount + 2}`);
  }, [sheet, currentUser, mutate, log, deny]);

  const deleteRow = useCallback(
    (row: number) => {
      const target = sheet;
      if (!isAdmin) {
        deny("Only admins can delete rows.");
        return;
      }
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return;
      }
      if (row < 2) return;
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        const next: Record<string, Cell> = {};
        for (const [k, cell] of Object.entries(s.cells)) {
          const a = parseAddr(k);
          if (!a) continue;
          if (a.row === row) continue;
          next[a.row > row ? addr(a.col, a.row - 1) : k] = cell;
        }
        s.cells = next;
        s.rowCount = Math.max(1, s.rowCount - 1);
        // keep merges consistent: shift rows below the deleted one, drop any touching it
        s.merges = s.merges.flatMap((m) => {
          if (m.r2 < row) return [m];
          if (m.r1 > row) return [{ ...m, r1: m.r1 - 1, r2: m.r2 - 1 }];
          return [];
        });
      });
      log("row.delete", `${target.name}: deleted row ${row}`);
    },
    [sheet, isAdmin, mutate, log, deny],
  );

  const mergeRange = useCallback(
    (r1: number, c1: number, r2: number, c2: number): boolean => {
      const target = sheet;
      if (!isAdmin) return deny("Only admins can merge cells.");
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return false;
      }
      const m = {
        r1: Math.min(r1, r2),
        c1: Math.min(c1, c2),
        r2: Math.max(r1, r2),
        c2: Math.max(c1, c2),
      };
      const area = (m.r2 - m.r1 + 1) * (m.c2 - m.c1 + 1);
      if (area < 2) return deny("Select at least two cells to merge.");
      const overlaps = (target.merges ?? []).some(
        (x) => !(m.r2 < x.r1 || m.r1 > x.r2 || m.c2 < x.c1 || m.c1 > x.c2),
      );
      if (overlaps) return deny("Selection overlaps an already-merged range. Unmerge it first.");
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        s.merges = [...(s.merges ?? []), m];
      });
      log("cell.merge", `${target.name}: merged ${addr(c1, r1)}:${addr(c2, r2)}`);
      return true;
    },
    [sheet, isAdmin, mutate, log, deny],
  );

  const unmergeRange = useCallback(
    (r1: number, c1: number, r2: number, c2: number): boolean => {
      const target = sheet;
      if (!isAdmin) return deny("Only admins can unmerge cells.");
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return false;
      }
      const t1 = Math.min(r1, r2);
      const c1n = Math.min(c1, c2);
      const t2 = Math.max(r1, r2);
      const c2n = Math.max(c1, c2);
      const overlapping = (target.merges ?? []).some(
        (x) => !(t2 < x.r1 || t1 > x.r2 || c2n < x.c1 || c1n > x.c2),
      );
      if (!overlapping) return deny("Selection does not cover a merged range.");
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        s.merges = s.merges.filter(
          (x) => t2 < x.r1 || t1 > x.r2 || c2n < x.c1 || c1n > x.c2,
        );
      });
      log("cell.unmerge", `${target.name}: split ${addr(c1, r1)}:${addr(c2, r2)}`);
      return true;
    },
    [sheet, isAdmin, mutate, log, deny],
  );

  const addColumn = useCallback(
    (label: string, type: ColumnType, formula?: string): boolean => {
      const target = sheet;
      if (!isAdmin) return deny("Only admins can add columns.");
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return false;
      }
      const name = label.trim();
      if (!name) return deny("Column needs a name.");
      if (type === "formula" && !formula?.trim())
        return deny("A formula column needs a formula, e.g. =B{row}*C{row}.");
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        const col: ColumnDef = {
          label: name,
          type,
          ...(type === "formula" && formula?.trim() ? { formula: formula.trim() } : {}),
        };
        const ci = s.columns.length;
        s.columns.push(col);
        if (type === "formula" && col.formula) {
          for (let row = 2; row <= s.rowCount + 1; row++) {
            s.cells[addr(ci, row)] = { v: rowFormula(col.formula, row), f: { numFmt: "currency" } };
          }
        }
      });
      log("column.create", `${target.name}: added column "${name}" (${type})`);
      return true;
    },
    [sheet, isAdmin, mutate, log, deny],
  );

  const addSheet = useCallback(
    (templateId: string, name: string) => {
      if (!isAdmin) {
        deny("Only admins can create sheets.");
        return;
      }
      const id = `s-${Date.now().toString(36)}`;
      mutate((draft) => {
        let finalName = name.trim() || "Sheet";
        let i = 2;
        while (draft.sheets.some((s) => s.name.toLowerCase() === finalName.toLowerCase())) {
          finalName = `${name} ${i++}`;
        }
        draft.sheets.push(createSheet(templateId, finalName, id));
        draft.activeSheetId = id;
      });
      log("sheet.create", `Created "${name}" from template "${templateId}"`);
    },
    [isAdmin, mutate, log, deny],
  );

  const deleteSheet = useCallback(
    (id: string) => {
      if (!isAdmin) {
        deny("Only admins can delete sheets.");
        return;
      }
      const s = workbook.sheets.find((x) => x.id === id);
      if (!s) return;
      if (workbook.sheets.length === 1) {
        deny("A workbook needs at least one sheet.");
        return;
      }
      mutate((draft) => {
        draft.sheets = draft.sheets.filter((x) => x.id !== id);
        if (draft.activeSheetId === id) draft.activeSheetId = draft.sheets[0].id;
      });
      log("sheet.delete", `Deleted "${s.name}"`);
    },
    [isAdmin, workbook, mutate, log, deny],
  );

  const setLocked = useCallback(
    (id: string, locked: boolean) => {
      if (!locked && !isAdmin) {
        deny("Only admins can unlock a sheet.");
        return;
      }
      const s = workbook.sheets.find((x) => x.id === id);
      mutate((draft) => {
        const t = draft.sheets.find((x) => x.id === id);
        if (t) t.is_locked = locked;
      });
      log(locked ? "sheet.lock" : "sheet.unlock", `${s?.name ?? id} is_locked = ${locked}`);
    },
    [isAdmin, workbook, mutate, log, deny],
  );

  const finalizeSheet = useCallback(() => {
    log("sheet.finalize", `${sheet.name}: data entry submitted — auto-locking`);
    setLocked(sheet.id, true);
  }, [sheet, setLocked, log]);

  const recalcAndLock = useCallback(() => {
    const target = sheet;
    mutate((draft) => {
      const s = draft.sheets.find((x) => x.id === target.id)!;
      for (let row = 2; row <= s.rowCount + 1; row++) {
        s.columns.forEach((col, ci) => {
          if (col.type === "formula" && col.formula) {
            const key = addr(ci, row);
            s.cells[key] = { ...(s.cells[key] ?? {}), v: rowFormula(col.formula, row), f: { numFmt: "currency", ...s.cells[key]?.f } };
          }
        });
      }
      s.is_locked = true; // auto-lock when a bulk calculation finishes
    });
    log("sheet.bulk_calc", `${target.name}: bulk recalculation finished — auto-locked`);
  }, [sheet, mutate, log]);

  const setActiveSheet = useCallback((id: string) => {
    setWorkbook((prev) => ({ ...prev, activeSheetId: id }));
  }, []);

  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p;
      const prev = p[p.length - 1];
      setFuture((f) => [clone(wbRef.current), ...f].slice(0, MAX_HISTORY));
      setWorkbook(prev);
      return p.slice(0, -1);
    });
    log("history.undo", "Reverted last change");
  }, [log]);

  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      const next = f[0];
      setPast((p) => [...p, clone(wbRef.current)].slice(-MAX_HISTORY));
      setWorkbook(next);
      return f.slice(1);
    });
    log("history.redo", "Reapplied change");
  }, [log]);

  const copy = useCallback(
    (sel: CellRangeSel) => {
      const rows: (Cell | undefined)[][] = [];
      for (let r = sel.r1; r <= sel.r2; r++) {
        const line: (Cell | undefined)[] = [];
        for (let c = sel.c1; c <= sel.c2; c++) line.push(sheet.cells[addr(c, r)]);
        rows.push(line);
      }
      setClipboard({ rows, origin: { row: sel.r1, col: sel.c1 } });
      log("clipboard.copy", `${sheet.name}: copied ${rows.length}×${rows[0]?.length ?? 0} range`);
    },
    [sheet, log],
  );

  const paste = useCallback(
    (target: { row: number; col: number }) => {
      if (!clipboard) return;
      const dRow = target.row - clipboard.origin.row;
      const dCol = target.col - clipboard.origin.col;
      const t = sheet;
      // validate all writes against RBAC before applying any
      for (let r = 0; r < clipboard.rows.length; r++) {
        for (let c = 0; c < clipboard.rows[r].length; c++) {
          const src = clipboard.rows[r][c];
          const key = addr(target.col + c, target.row + r);
          const val = src ? (src.v.startsWith("=") ? shiftFormula(src.v, dRow, dCol) : src.v) : "";
          if (val === "" && !(t.cells[key])) continue;
          if (!guardWrite(t, key, val)) return;
        }
      }
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === t.id)!;
        clipboard.rows.forEach((line, r) => {
          line.forEach((src, c) => {
            const key = addr(target.col + c, target.row + r);
            if (!src) {
              delete s.cells[key];
              return;
            }
            s.cells[key] = {
              v: src.v.startsWith("=") ? shiftFormula(src.v, dRow, dCol) : src.v,
              ...(src.f ? { f: { ...src.f } } : {}),
            };
          });
        });
      });
      log("clipboard.paste", `${t.name}: pasted at ${addr(target.col, target.row)} (refs shifted ${dRow}/${dCol})`);
    },
    [clipboard, sheet, guardWrite, mutate, log],
  );

  const clearAudit = useCallback(() => {
    if (!isAdmin) {
      deny("Only admins can clear the audit log.");
      return;
    }
    setAudit([]);
  }, [isAdmin, deny]);

  const value = useMemo<WorkbookValue>(
    () => ({
      workbook,
      sheet,
      evaluated,
      audit,
      canUndo: past.length > 0,
      canRedo: future.length > 0,
      clipboard,
      lastError,
      clearError: () => setLastError(null),
      setActiveSheet,
      setCell,
      clearCells,
      setFormat,
      addRow,
      deleteRow,
      addColumn,
      mergeRange,
      unmergeRange,
      addSheet,
      deleteSheet,
      setLocked,
      finalizeSheet,
      recalcAndLock,
      undo,
      redo,
      copy,
      paste,
      clearAudit,
    }),
    [
      workbook, sheet, evaluated, audit, past.length, future.length, clipboard, lastError,
      setActiveSheet, setCell, clearCells, setFormat, addRow, deleteRow, addColumn, mergeRange,
      unmergeRange, addSheet, deleteSheet, setLocked, finalizeSheet, recalcAndLock, undo, redo,
      copy, paste, clearAudit,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkbook(): WorkbookValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useWorkbook must be used inside <WorkbookProvider>");
  return ctx;
}
