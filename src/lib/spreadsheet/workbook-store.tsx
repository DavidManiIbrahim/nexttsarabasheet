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
import { useAuth, ensureApiSession } from "@/lib/auth/auth-store";
import { idbGet, idbSet } from "@/lib/storage/idb";
import {
  ensureWorkbook as syncEnsureWorkbook,
  getWorkbookId as syncGetWorkbookId,
  listSheetDates as syncListSheetDates,
  loadQueuedCells as syncLoadQueuedCells,
  loadSheetCells as syncLoadSheetCells,
  loadWorkbook as syncLoad,
  initSync,
  onSyncStateChange,
  pushAuditEntries as syncPushAudit,
  queueCells as syncQueueCells,
  reportPendingChanges as syncReportPending,
  saveSheetCells as syncSaveCells,
  syncPendingChanges,
  type CellPayload,
  type SyncState,
} from "@/lib/sync-service";
import {
  addr,
  evaluateWorkbook,
  indexToCol,
  parseAddr,
  shiftFormula,
  valueToString,
  type Evaluated,
  type Value,
} from "@/lib/spreadsheet/engine";
import { createSheet, getTemplate, rowFormula } from "@/lib/spreadsheet/templates";
import { GENERATED_SHEETS } from "@/lib/spreadsheet/reference-sheets";
import {
  findDateColumn,
  isRowEmpty,
  isStructuralRow,
  parseDayValue,
  parseLabelDate,
  rowDay,
  rowDayAny,
  sheetAvailableDates,
  sheetDate,
  sheetDayMode,
  sheetSyncDate,
  todayKey,
} from "@/lib/spreadsheet/date-filter";
import { reconcileReferenceHeaders } from "@/lib/spreadsheet/reference-reconcile";
import type {
  AuditEntry,
  Cell,
  CellFormat,
  ColumnDef,
  ColumnType,
  Sheet,
  Workbook,
} from "@/lib/spreadsheet/types";

const WB_KEY = "sheets.workbook.v11";
const AUDIT_KEY = "sheets.audit.v3";
const MAX_HISTORY = 100;

export type CellRangeSel = { r1: number; c1: number; r2: number; c2: number };

export type Clipboard = {
  rows: (Cell | undefined)[][];
  /** true for cells that were actually selected (Ctrl multi-select) */
  mask: boolean[][];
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
  notice: string | null;
  clearError: () => void;
  setActiveSheet: (id: string) => void;
  activeDate: string | null;
  setActiveSheetDate: (date: string | null) => Promise<void>;
  renameWorkbook: (name: string) => void;
  setCell: (key: string, value: string) => boolean;
  clearCells: (keys: string[]) => void;
  clearFormats: (keys: string[]) => void;
  setFormat: (keys: string[], patch: CellFormat) => void;
  setBorder: (
    keys: string[],
    sides: { top?: string; right?: string; bottom?: string; left?: string },
  ) => void;
  setColumnWidth: (col: number, width: number) => void;
  /** Insert a row before `insertAt` (a data row number); appends at the end when omitted. */
  addRow: (insertAt?: number) => void;
  deleteRow: (row: number) => void;
  /** Insert a column before `insertAt` (0-based index); appends at the end when omitted. */
  addColumn: (label: string, type: ColumnType, formula?: string, insertAt?: number) => boolean;
  deleteColumn: (col: number) => void;
  /** Reorder the data rows of the rectangle (r1,c1)..(r2,c2) by `sortCol`, ascending or descending. */
  sortRange: (
    r1: number,
    c1: number,
    r2: number,
    c2: number,
    sortCol: number,
    desc: boolean,
  ) => void;
  setAsHeader: (key: string) => boolean;
  clearHeader: (key: string) => boolean;
  mergeRange: (r1: number, c1: number, r2: number, c2: number) => boolean;
  unmergeRange: (r1: number, c1: number, r2: number, c2: number) => boolean;
  addSheet: (templateId: string, name: string) => void;
  deleteSheet: (id: string) => void;
  setLocked: (id: string, locked: boolean) => void;
  finalizeSheet: () => void;
  recalcAndLock: () => void;
  undo: () => void;
  redo: () => void;
  copy: (sel: CellRangeSel, keys?: Set<string>) => void;
  cut: (sel: CellRangeSel, keys?: Set<string>) => void;
  paste: (target: { row: number; col: number }) => void;
  moveCells: (sel: CellRangeSel, target: { row: number; col: number }, keys?: Set<string>) => void;
  fill: (sel: CellRangeSel, extendTo: { row: number; col: number }) => boolean;
  clearAudit: () => void;
  /** Flush the active sheet's changed cells (active date) to the cells table. */
  saveSheet: () => Promise<void>;
  isSaving: boolean;
  syncState: SyncState;
  /** Dates that have saved cells on the server for the active sheet. */
  serverDates: string[];
};

const Ctx = createContext<WorkbookValue | null>(null);

function sheetFrom(
  templateId: string,
  name: string,
  id: string,
  cells: Record<string, Cell>,
): Sheet {
  const s = createSheet(templateId, name, id);
  s.cells = cells;
  return s;
}

/**
 * Some source tables were duplicated side-by-side (e.g. A.STOCK INVENTORY
 * repeated the stock table 6×, PRINTING 12×, PRODUCTION 3×). Collapse each to
 * its first block only, keeping one instance.
 */
const BLOCK_WIDTH: Record<string, number> = {
  "s-printing": 5,
  "s-production": 20,
};

function collapseRepeatedBlocks(sheet: Sheet): Sheet {
  const width = BLOCK_WIDTH[sheet.id];
  if (!width || sheet.columns.length <= width) return sheet;
  sheet.columns = sheet.columns.slice(0, width);
  sheet.merges = (sheet.merges ?? []).filter((m) => m.c1 < width && m.c2 < width);
  for (const k of Object.keys(sheet.cells)) {
    const a = parseAddr(k);
    if (a && a.col >= width) delete sheet.cells[k];
  }
  return sheet;
}

/** Drop trailing empty columns (most shop sheets declare ~1000, real tables are tiny). */
function trimTrailingColumns(sheet: Sheet): Sheet {
  let maxUsed = -1;
  for (const k of Object.keys(sheet.cells)) {
    const a = parseAddr(k);
    if (a && a.col > maxUsed) maxUsed = a.col;
  }
  for (const m of sheet.merges ?? []) maxUsed = Math.max(maxUsed, m.c2);
  sheet.columns.forEach((c, ci) => {
    if ((c.header && c.header.trim()) || (c.label && c.label.trim()))
      maxUsed = Math.max(maxUsed, ci);
  });
  if (maxUsed < 0) return sheet;
  const W = maxUsed + 1;
  if (W >= sheet.columns.length) return sheet;
  sheet.columns = sheet.columns.slice(0, W);
  sheet.merges = (sheet.merges ?? []).filter((m) => m.c1 < W && m.c2 < W);
  for (const k of Object.keys(sheet.cells)) {
    const a = parseAddr(k);
    if (a && a.col >= W) delete sheet.cells[k];
  }
  return sheet;
}

function initialWorkbook(): Workbook {
  const REPORT_RED = "#CC0000";
  const reportCells: Record<string, Cell> = {};
  for (let d = 0; d < 7; d++) {
    const r = 3 + d * 2;
    reportCells[`B${r}`] = { v: "BAGS USED", f: { bold: true, align: "left", color: REPORT_RED } };
    reportCells[`B${r + 1}`] = {
      v: "PRODUCED",
      f: { bold: true, align: "left", color: REPORT_RED },
    };
  }
  reportCells["A17"] = { v: "MD/CEO", f: { bold: true, align: "left", color: REPORT_RED } };
  reportCells["C17"] = { v: "REMARKS:", f: { bold: true, align: "left", color: REPORT_RED } };
  reportCells["W17"] = { v: "DATE", f: { bold: true, align: "center", color: REPORT_RED } };
  const productionReport = sheetFrom(
    "production-report",
    "A.Production Report",
    "s-production-report",
    reportCells,
  );
  productionReport.rowCount = 17;
  productionReport.merges = [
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
  ];

  const summary = sheetFrom("summary", "Summary", "s-summary", {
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
  });

  return rollSnapshotDates({
    name: "nextTsaraba Workbook",
    sheets: [
      ...clone(GENERATED_SHEETS)
        .map(collapseRepeatedBlocks)
        .map((s) => (BLOCK_WIDTH[s.id] ? s : trimTrailingColumns(s))),
      productionReport,
      summary,
    ],
    activeSheetId: GENERATED_SHEETS[0].id,
  });
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const ordinal = (n: number) => {
  const r = n % 100;
  if (r > 10 && r < 20) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
};

/** Today's snapshot label in the template style, e.g. "Thu, 6th Aug 2026". */
function todayLabel(): string {
  const d = new Date();
  return `${WEEKDAY_NAMES[d.getDay()]}, ${ordinal(d.getDate())} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Snapshot sheets (no per-row DATE column) carry a single day's date in their
 * header label. Roll that label forward to today so each sheet self-identifies
 * as the current day's snapshot — otherwise the baked template date would make
 * the sheet show as an old day and the date filter would hide it.
 */
function rollSnapshotDates(wb: Workbook): Workbook {
  const next = clone(wb);
  for (const s of next.sheets) {
    if (sheetDate(s) == null) continue;
    const label = todayLabel();
    for (const col of s.columns) {
      if (parseLabelDate(col.header ?? "")) col.header = label;
      if (parseLabelDate(col.label ?? "")) col.label = label;
    }
  }
  return next;
}

/**
 * Sheets with no DATE column and no snapshot header date keep an entry day per
 * row so the date filter can still scope them. Stamp the row being written.
 */
function resetSheetToTemplate(sheet: Sheet): Sheet {
  if (sheet.templateId === "reference") {
    const prototype = GENERATED_SHEETS.find((s) => s.id === sheet.id);
    if (prototype) {
      const reset = clone(prototype);
      reset.name = sheet.name;
      reset.id = sheet.id;
      reset.is_locked = false;
      return reset;
    }
  }

  const template = getTemplate(sheet.templateId);
  if (template) {
    const reset = createSheet(template.id, sheet.name, sheet.id);
    reset.is_locked = false;
    return reset;
  }

  const empty = clone(sheet);
  empty.cells = {};
  delete empty.rowDays;
  return empty;
}

function cloneCell(cell: Cell): Cell {
  return cell.f ? { v: cell.v, f: { ...cell.f } } : { v: cell.v };
}

function sheetRowMatchesDate(
  sheet: Sheet,
  values: Record<string, Value>,
  row: number,
  date: string | null,
): boolean {
  if (!date) return false;
  if (isStructuralRow(sheet, row)) return false;
  const mode = sheetDayMode(sheet);
  if (mode === "snapshot") return sheetDate(sheet) === date;
  return rowDayAny(sheet, values, row) === date;
}

function filterSheetByDate(
  sheet: Sheet,
  values: Record<string, Value>,
  date: string | null,
): Sheet {
  // No day selected means "show everything" — returning the blank template here
  // made every saved row vanish until a date was picked (e.g. right after a reload).
  if (!date) return clone(sheet);
  const filtered = resetSheetToTemplate(sheet);

  const mode = sheetDayMode(sheet);
  if (mode === "snapshot") {
    const sd = sheetDate(sheet);
    if (sd !== date) {
      for (const col of filtered.columns) {
        const header = col.header ?? "";
        if (parseLabelDate(header)) col.header = date;
        const label = col.label ?? "";
        if (parseLabelDate(label)) col.label = date;
      }
      return filtered;
    }
    filtered.cells = {};
    for (const [key, cell] of Object.entries(sheet.cells)) filtered.cells[key] = cloneCell(cell);
    if (sheet.rowDays) filtered.rowDays = { ...sheet.rowDays };
    return filtered;
  }

  const start = (sheet.headerRows ?? 1) + 1;
  for (let row = start; row <= start + sheet.rowCount; row++) {
    if (!sheetRowMatchesDate(sheet, values, row, date)) continue;
    for (const [key, cell] of Object.entries(sheet.cells)) {
      const a = parseAddr(key);
      if (!a || a.row !== row) continue;
      filtered.cells[key] = cloneCell(cell);
    }
    if (sheetDayMode(sheet) === "rows") {
      filtered.rowDays = { ...(filtered.rowDays ?? {}), [String(row)]: date };
    }
  }
  return filtered;
}

function renderWorkbookForDate(wb: Workbook, date: string | null): Workbook {
  const values = evaluateWorkbook(wb);
  const activeSheetId = wb.activeSheetId;
  const next = clone(wb);
  next.sheets = next.sheets.map((sheet) =>
    sheet.id === activeSheetId ? filterSheetByDate(sheet, values[sheet.id] ?? {}, date) : sheet,
  );
  return next;
}

/** The pending-cells bucket key for a (sheet, date) pair. */
function bucketKey(sheetId: string, date: string | null): string {
  return `${sheetId}|${date ?? ""}`;
}

/** Merge the newer cells over the older ones (queued offline edits win). */
function mergeCellPayloads(a: CellPayload[], b: CellPayload[]): CellPayload[] {
  const map = new Map<string, CellPayload>();
  for (const c of a) map.set(c.address, c);
  for (const c of b) map.set(c.address, c);
  return [...map.values()];
}

/**
 * Overlay loaded cells (server + queued) into the (already date-filtered)
 * active sheet. `pending` addresses are skipped — unsynced local edits win.
 * Row-stamped ("rows") sheets rebuild their rowDays from the loaded rows.
 */
function applyCellPayloads(
  wb: Workbook,
  sheetId: string,
  payloads: CellPayload[],
  date: string,
  pending: Set<string> | undefined,
): Workbook {
  if (payloads.length === 0) return wb;
  const next = clone(wb);
  const idx = next.sheets.findIndex((s) => s.id === sheetId);
  if (idx < 0) return wb;
  const s = next.sheets[idx];
  const mode = sheetDayMode(s);
  const start = (s.headerRows ?? 1) + 1;
  for (const p of payloads) {
    if (pending?.has(p.address)) continue;
    if (p.value === "") delete s.cells[p.address];
    else s.cells[p.address] = { v: p.value, ...(p.format ? { f: p.format } : {}) };
    if (mode === "rows") {
      const a = parseAddr(p.address);
      if (a && a.row >= start) s.rowDays = { ...(s.rowDays ?? {}), [String(a.row)]: date };
    }
  }
  next.sheets[idx] = s;
  return next;
}

function stampRowDay(sheet: Sheet, row: number, day: string) {
  if (sheetDayMode(sheet) === "snapshot") return;
  if (row <= (sheet.headerRows ?? 1)) return;
  if (isStructuralRow(sheet, row)) {
    if (sheet.rowDays) {
      delete sheet.rowDays[String(row)];
      if (!Object.keys(sheet.rowDays).length) delete sheet.rowDays;
    }
    return;
  }
  sheet.rowDays = { ...(sheet.rowDays ?? {}), [String(row)]: day };
}

/**
 * One-time migration for workbooks saved before row stamping existed: any
 * non-empty row on an undated sheet is attributed to today, so previous days
 * correctly show an empty sheet from now on.
 */
function stampLegacyRows(wb: Workbook): Workbook {
  const day = todayKey();
  const next = clone(wb);
  for (const s of next.sheets) {
    if (s.templateId === "reference") {
      const prototype = GENERATED_SHEETS.find((sheet) => sheet.id === s.id);
      if (prototype) {
        reconcileReferenceHeaders(s, prototype);
        // Mirror the prototype exactly so saved workbooks pick up new
        // structural rows and also drop stale ones (e.g. the old A.CASH
        // SUMMARY row-3 workaround labels now moved into the header).
        s.structuralRows = prototype.structuralRows?.length
          ? [...prototype.structuralRows]
          : undefined;
      }
    } else if (!s.structuralRows || !s.structuralRows.length) {
      const template = getTemplate(s.templateId);
      if (template.structuralRows?.length) {
        s.structuralRows = [...template.structuralRows];
      }
      if ((!s.structuralRows || !s.structuralRows.length) && GENERATED_SHEETS) {
        const prototype = GENERATED_SHEETS.find((sheet) => sheet.id === s.id);
        if (prototype?.structuralRows?.length) s.structuralRows = [...prototype.structuralRows];
      }
    }
    if (sheetDayMode(s) === "snapshot") continue;
    const start = (s.headerRows ?? 1) + 1;
    const map: Record<string, string> = { ...(s.rowDays ?? {}) };
    for (const row of s.structuralRows ?? []) delete map[String(row)];
    for (let r = start; r <= start + s.rowCount; r++) {
      if (map[String(r)]) continue;
      if (isStructuralRow(s, r)) continue;
      if (isRowEmpty(s, r)) continue;
      map[String(r)] = day;
    }
    s.rowDays = map;
  }
  return next;
}

export function WorkbookProvider({ children }: { children: ReactNode }) {
  const { currentUser, isAdmin } = useAuth();
  const [workbook, setWorkbook] = useState<Workbook>(() => stampLegacyRows(initialWorkbook()));
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [past, setPast] = useState<Workbook[]>([]);
  const [future, setFuture] = useState<Workbook[]>([]);
  const [clipboard, setClipboard] = useState<Clipboard | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeDate, setActiveDateState] = useState<string | null>(null);
  const rawWorkbookRef = useRef<Workbook | null>(null);
  const rawEvaluatedRef = useRef<Evaluated | null>(null);
  // Undo/redo snapshots of the unfiltered (all-days) workbook, kept in step
  // with the `past` / `future` view stacks.
  const rawPastRef = useRef<(Workbook | null)[]>([]);
  const rawFutureRef = useRef<(Workbook | null)[]>([]);
  const loadRequestIdRef = useRef(0);

  const noticeTimer = useRef<number | null>(null);
  // Dirty cell addresses awaiting sync, bucketed by `${sheetId}|${date}`.
  const pendingCellsRef = useRef<Record<string, Set<string>>>({});
  // Dates with saved cells on the server, per sheet.
  const serverDatesRef = useRef<Record<string, string[]>>({});
  const activeDateRef = useRef<string | null>(null);
  activeDateRef.current = activeDate;
  const [serverDates, setServerDates] = useState<string[]>([]);
  const flash = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 1800);
  }, []);
  const [hydrated, setHydrated] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>({
    status: "offline",
    lastSynced: null,
    pendingChanges: 0,
    error: null,
  });
  const wbRef = useRef(workbook);
  wbRef.current = workbook;

  // Initialize sync service and subscribe to status changes
  useEffect(() => {
    initSync();
    const unsub = onSyncStateChange(setSyncState);
    return unsub;
  }, []);

  // Dates with saved cells on the server for the active sheet, refreshed on
  // load / date switch so the filter shows dates that exist only in the cells
  // table.
  const refreshServerDates = useCallback(async (wbId: string | null, sheetId: string) => {
    if (!wbId || !sheetId) return;
    try {
      const dates = await syncListSheetDates(wbId, sheetId);
      serverDatesRef.current = { ...serverDatesRef.current, [sheetId]: dates };
      setServerDates(dates);
    } catch {
      /* offline — keep what we have */
    }
  }, []);

  /** Number of unsynced cell addresses across all (sheet, date) buckets. */
  const totalPending = useCallback(() => {
    let n = 0;
    for (const set of Object.values(pendingCellsRef.current)) n += set.size;
    return n;
  }, []);

  /** Mark cell addresses as dirty (unsynced) for the sheet's current day. */
  const markPending = useCallback(
    (sheetId: string, keys: string[]) => {
      const target = wbRef.current.sheets.find((s) => s.id === sheetId) ?? wbRef.current.sheets[0];
      const date = sheetSyncDate(target, activeDateRef.current);
      const key = bucketKey(sheetId, date);
      const set = pendingCellsRef.current[key] ?? new Set<string>();
      for (const k of keys) {
        const a = parseAddr(k);
        if (a) {
          const hr = target.headerRows ?? 1;
          // Headers are structure, not cells — never queued for cell sync.
          if (a.row <= hr || (hr === 2 && a.row === 2)) continue;
        }
        set.add(k);
      }
      if (set.size > 0) pendingCellsRef.current[key] = set;
      syncReportPending(totalPending());
    },
    [totalPending],
  );

  const loadLatestWorkbook = useCallback(
    async (date: string | null = activeDate) => {
      // Keep the in-memory workbook as the raw base until a saved copy loads,
      // so edits made while loading are never written into a null raw copy.
      rawWorkbookRef.current = clone(wbRef.current);
      rawEvaluatedRef.current = evaluateWorkbook(rawWorkbookRef.current);
      const currentLoadId = ++loadRequestIdRef.current;
      try {
        const { workbook: loadedWb, audit: loadedAudit, source } = await syncLoad();
        if (currentLoadId !== loadRequestIdRef.current) return;
        if (loadedWb) {
          const normalized = stampLegacyRows(rollSnapshotDates(loadedWb as Workbook));
          rawWorkbookRef.current = normalized;
          rawEvaluatedRef.current = evaluateWorkbook(normalized);
          const target = date ?? null;
          let view = renderWorkbookForDate(normalized, target);
          const wbId = syncGetWorkbookId();
          const activeId = view.activeSheetId;
          if (wbId && target) {
            // Layer the cells-table data over the structure without rebuilding.
            const server = await syncLoadSheetCells(wbId, activeId, target).catch(() => []);
            const queued = await syncLoadQueuedCells(wbId, activeId, target);
            view = applyCellPayloads(
              view,
              activeId,
              mergeCellPayloads(server, queued),
              target,
              undefined,
            );
          }
          setWorkbook(view);
          if (wbId) refreshServerDates(wbId, activeId);
        }

        if (loadedAudit) setAudit(loadedAudit as AuditEntry[]);
        console.log(`Loaded workbook from ${source}`);
      } catch {
        if (currentLoadId !== loadRequestIdRef.current) return;
        // Fallback to direct IndexedDB read, then localStorage
        try {
          const raw = await idbGet(WB_KEY);
          if (raw) {
            const normalized = stampLegacyRows(rollSnapshotDates(JSON.parse(raw) as Workbook));
            rawWorkbookRef.current = normalized;
            rawEvaluatedRef.current = evaluateWorkbook(normalized);
            setWorkbook(renderWorkbookForDate(normalized, date ?? null));
          }
          const a = await idbGet(AUDIT_KEY);
          if (a) setAudit(JSON.parse(a) as AuditEntry[]);
        } catch {
          /* keep defaults */
        }
      }
    },
    [activeDate, refreshServerDates],
  );

  const setActiveSheetDate = useCallback(
    async (date: string | null) => {
      const prevDate = activeDateRef.current;
      // Selecting the day that is already active must not rebuild the view —
      // rebuilding discards uncommitted edits and can loop with render effects.
      if (date === prevDate) return;
      const activeId = wbRef.current.activeSheetId;
      const target = wbRef.current.sheets.find((s) => s.id === activeId);

      // Flush any edits made on the previous day before switching views.
      if (target) {
        // Same bucket markPending() wrote to. Keying by prevDate instead missed
        // row-stamped sheets (saved under today) when no day filter was set.
        const syncDay = sheetSyncDate(target, prevDate);
        const key = bucketKey(target.id, syncDay);
        const addresses = pendingCellsRef.current[key];
        if (addresses && addresses.size > 0) {
          const cells: CellPayload[] = [...addresses].map((a) => ({
            address: a,
            value: target.cells[a]?.v ?? "",
            format: target.cells[a]?.f ?? null,
          }));
          const d = syncDay;
          const wbId = await syncEnsureWorkbook(wbRef.current);
          if (wbId) {
            const res = await syncSaveCells(wbId, target.id, d, cells);
            if (res.ok) {
              addresses.clear();
              delete pendingCellsRef.current[key];
            } else {
              syncQueueCells(wbId, target.id, d, cells);
            }
            syncReportPending(totalPending());
          } else {
            syncQueueCells("__wb__", target.id, d, cells);
          }
        }
      }
      setActiveDateState(date);
      const raw = rawWorkbookRef.current;
      if (raw) {
        const base = { ...raw, activeSheetId: activeId };
        let view = renderWorkbookForDate(base, date);
        const wbId = syncGetWorkbookId();
        if (wbId && date) {
          const server = await syncLoadSheetCells(wbId, activeId, date).catch(() => []);
          const queued = await syncLoadQueuedCells(wbId, activeId, date);
          const viewSheet = view.sheets.find((s) => s.id === activeId);
          const pending = viewSheet
            ? pendingCellsRef.current[bucketKey(activeId, sheetSyncDate(viewSheet, date))]
            : undefined;
          view = applyCellPayloads(
            view,
            activeId,
            mergeCellPayloads(server, queued),
            date,
            pending,
          );
        }
        setWorkbook(view);
        if (wbId) refreshServerDates(wbId, activeId);
      } else {
        setWorkbook((prev) => ({ ...prev, activeSheetId: activeId }));
      }
    },
    [refreshServerDates, totalPending],
  );

  // Load the saved workbook ONCE on mount. `loadLatestWorkbook` closes over
  // `activeDate`, so depending on it re-ran a full load on every date switch and
  // overwrote the in-memory (already edited) workbook with the copy on disk —
  // that is what made freshly entered data disappear.
  const didLoadRef = useRef(false);
  useEffect(() => {
    if (didLoadRef.current) return;
    didLoadRef.current = true;
    loadLatestWorkbook().finally(() => setHydrated(true));
  }, [loadLatestWorkbook]);

  // Local accounts have no API token yet — sign them in against the API so
  // saves are not rejected with "Not logged in", then flush anything that was
  // queued while offline.
  useEffect(() => {
    const user = currentUser;
    if (!user || !user.password) return;
    let cancelled = false;
    ensureApiSession(user).then((ok) => {
      if (ok && !cancelled) syncPendingChanges();
    });
    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  // Persist the workbook to IndexedDB, serialized so rapid edits cannot
  // interleave out of order. Once a copy is safely in IndexedDB, drop the
  // legacy localStorage copies from older releases so stale sheet data there
  // can never be re-read (or confuse users inspecting storage).
  // IMPORTANT: persist the RAW (all-days) workbook, never the date-filtered
  // view — saving the view would erase every other day's rows on disk.
  const persistQueueRef = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (!hydrated) return;
    const json = JSON.stringify(rawWorkbookRef.current ?? workbook);

    persistQueueRef.current = persistQueueRef.current
      .then(async () => {
        await idbSet(WB_KEY, json);
        try {
          localStorage.setItem(WB_KEY, json);
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        // Storage unavailable — keep working in memory, sync may recover later
      });
  }, [workbook, hydrated]);

  // Auto-sync to API with debouncing (500ms after last change) — defined below
  // next to saveSheet (it needs the derived `sheet`).

  useEffect(() => {
    if (!hydrated) return;
    const json = JSON.stringify(audit.slice(0, 500));
    persistQueueRef.current = persistQueueRef.current
      .then(async () => {
        await idbSet(AUDIT_KEY, json);
        try {
          localStorage.setItem(AUDIT_KEY, json);
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        /* storage unavailable — keep working in memory */
      });
  }, [audit, hydrated]);

  const log = useCallback(
    (action: string, detail: string, sheet?: string) => {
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
            sheet,
          },
          ...prev,
        ].slice(0, 500),
      );
    },
    [currentUser],
  );

  /**
   * Applies a change with undo history.
   *
   * `workbook` only holds the rows of the *currently selected day* (the view
   * produced by renderWorkbookForDate). `rawWorkbookRef` holds every day. A
   * mutation must therefore be applied to BOTH: if only the view is updated,
   * the next date switch / sheet switch / reload rebuilds from the stale raw
   * copy and the freshly entered data vanishes.
   */
  const mutate = useCallback((fn: (draft: Workbook) => void) => {
    const rawPrev = rawWorkbookRef.current ? clone(rawWorkbookRef.current) : null;
    if (rawWorkbookRef.current) {
      const rawNext = clone(rawWorkbookRef.current);
      fn(rawNext);
      rawNext.updatedAt = Date.now();
      rawWorkbookRef.current = rawNext;
      rawEvaluatedRef.current = evaluateWorkbook(rawNext);
    }
    setWorkbook((prev) => {
      const snapshot = clone(prev);
      const next = clone(prev);
      fn(next);
      next.updatedAt = Date.now();
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), snapshot]);
      rawPastRef.current = [...rawPastRef.current.slice(-(MAX_HISTORY - 1)), rawPrev];
      rawFutureRef.current = [];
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
        const d = new Date();
        const pad = (n: number) => String(n).padStart(2, "0");
        const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        const dateCol = findDateColumn(target);
        // Rows that belong to a past (or future) day are read-only: standard
        // users can browse history through the date filter but only edit today.
        if (dateCol != null) {
          const day = rowDay(target, evaluated[target.id] ?? {}, a.row, dateCol);
          if (day && day !== today)
            return deny("Past entries are read-only — only admins can edit previous days.");
          // Prevent backdating: a non-admin cannot stamp a date that isn't today.
          if (a.col === dateCol) {
            const nd = parseDayValue(undefined, nextValue, true);
            if (nd && nd !== today) return deny("Standard users can only enter today's date.");
          }
        }
        if (existing !== "" && nextValue !== existing)
          return deny("Standard users can add new data but cannot update existing values.");
        if (nextValue === "" && existing !== "") return deny("Standard users cannot delete data.");
      }
      return true;
    },
    [currentUser, isAdmin, deny, evaluated],
  );

  const setCell = useCallback(
    (key: string, value: string) => {
      const target = sheet;
      const a = parseAddr(key);
      if (!a) return deny("Invalid cell.");
      const twoTier = (target.headerRows ?? 1) === 2;
      const isHeaderRow = a.row === 1 || (twoTier && a.row === 2);
      // Admins can rename a coded header by editing a header row.
      if (isHeaderRow) {
        if (!isAdmin) return deny("Only admins can edit headers.");
        if (target.is_locked) return deny(`"${target.name}" is locked. An admin must unlock it.`);
        const col = target.columns[a.col];
        if (!col) return deny("Cell is outside the coded table.");
        const label = value.trim();
        // Row 1 of a two-tier sheet edits the group header — unless the column
        // spans both header rows (DATE / SIGN), in which case it edits the label.
        const rowSpanMerge =
          a.row === 1 && twoTier
            ? (target.merges ?? []).some(
                (m) => m.r1 === 1 && m.r2 === 2 && a.col >= m.c1 && a.col <= m.c2,
              )
            : false;
        const current = a.row === 2 || rowSpanMerge ? col.label : (col.header ?? col.label);
        if (label === current) return true;
        mutate((draft) => {
          const s = draft.sheets.find((x) => x.id === target.id)!;
          const c = s.columns[a.col];
          if (!c) return;
          if (a.row === 2 || rowSpanMerge) c.label = label;
          else c.header = label;
        });
        log(
          "column.update",
          `${target.name}: header ${indexToCol(a.col)}${a.row} renamed to "${label}"`,
        );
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
        if (value !== "") stampRowDay(s, a.row, activeDateRef.current ?? todayKey());
        else if (isRowEmpty(s, a.row) && s.rowDays) delete s.rowDays[String(a.row)];
        // keep coded formula columns populated for a touched row
        s.columns.forEach((col, ci) => {
          if (col.type !== "formula" || !col.formula) return;
          const fkey = addr(ci, a.row);
          if (!s.cells[fkey]) {
            s.cells[fkey] = {
              v: rowFormula(col.formula, a.row),
              f: { numFmt: col.f?.numFmt ?? "currency" },
            };
          }
        });
      });
      log("cell.update", `${target.name}!${key}: "${before}" → "${value}"`, target.name);
      markPending(target.id, [key]);
      return true;
    },
    [sheet, isAdmin, guardWrite, mutate, log, deny, markPending],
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
      log("cell.delete", `${target.name}: cleared ${editable.length} cell(s)`, target.name);
      markPending(target.id, editable);
    },
    [isAdmin, sheet, mutate, log, deny, markPending],
  );

  const clearFormats = useCallback(
    (keys: string[]) => {
      const target = sheet;
      if (!isAdmin) {
        deny("Standard users cannot change formatting.");
        return;
      }
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return;
      }
      const twoTier = (target.headerRows ?? 1) === 2;
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        for (const k of keys) {
          const a = parseAddr(k);
          if (!a) continue;
          if (a.row === 1 || (twoTier && a.row === 2)) {
            const c = s.columns[a.col];
            if (c && c.f) {
              const rest: ColumnDef = { ...c };
              delete rest.f;
              s.columns[a.col] = rest;
            }
          } else {
            const cur = s.cells[k];
            if (cur && cur.f) s.cells[k] = { v: cur.v };
          }
        }
      });
      log(
        "cell.format.clear",
        `${target.name}: cleared formatting on ${keys.length} cell(s)`,
        target.name,
      );
      markPending(target.id, keys);
    },
    [sheet, isAdmin, mutate, log, deny, markPending],
  );

  const sortRange = useCallback(
    (r1: number, c1: number, r2: number, c2: number, sortCol: number, desc: boolean) => {
      const target = sheet;
      if (!isAdmin) return deny("Only admins can sort rows.");
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return;
      }
      const headerRows = target.headerRows ?? 1;
      const top = Math.max(headerRows + 1, r1);
      if (r2 < top || sortCol < c1 || sortCol > c2) return;
      if ((target.merges ?? []).some((m) => !(r2 < m.r1 || top > m.r2 || c2 < m.c1 || c1 > m.c2))) {
        return deny("Cannot sort a range that contains merged cells.");
      }
      const vmap = evaluated[target.id] ?? {};
      const numOf = (r: number): number | null => {
        const v = vmap[addr(sortCol, r)];
        if (v?.k === "num") return v.n;
        if (v?.k === "str") {
          const n = parseFloat(v.s.replace(/[^0-9.-]/g, ""));
          return Number.isNaN(n) ? null : n;
        }
        if (v?.k === "bool") return v.b ? 1 : 0;
        return null;
      };
      const strOf = (r: number): string => {
        const v = vmap[addr(sortCol, r)];
        return v && v.k !== "empty" ? valueToString(v) : (target.cells[addr(sortCol, r)]?.v ?? "");
      };
      const rows: { row: number; n: number | null; s: string }[] = [];
      for (let r = top; r <= r2; r++) rows.push({ row: r, n: numOf(r), s: strOf(r) });
      rows.sort((a, b) => {
        const blankA = a.n == null && a.s === "";
        const blankB = b.n == null && b.s === "";
        if (blankA && blankB) return 0;
        if (blankA) return 1;
        if (blankB) return -1;
        const cmp = a.n != null && b.n != null ? a.n - b.n : a.s.localeCompare(b.s);
        return desc ? -cmp : cmp;
      });
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        const next: Record<string, Cell> = { ...s.cells };
        const per = c2 - c1 + 1;
        const buf: { key: string; cell: Cell }[] = [];
        for (const rw of rows) {
          for (let c = c1; c <= c2; c++) {
            const k = addr(c, rw.row);
            if (next[k]) {
              buf.push({ key: k, cell: next[k] });
              delete next[k];
            }
          }
        }
        rows.forEach((_rw, i) => {
          for (let c = c1; c <= c2; c++) {
            const item = buf[i * per + (c - c1)];
            if (item) next[addr(c, top + i)] = item.cell;
          }
        });
        s.cells = next;
      });
      log(
        "sheet.sort",
        `${target.name}: sorted ${addr(c1, top)}:${addr(c2, r2)} ${desc ? "desc" : "asc"} by column ${indexToCol(sortCol)}`,
      );
    },
    [sheet, isAdmin, evaluated, mutate, log, deny],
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
      const twoTier = (target.headerRows ?? 1) === 2;
      const isHeaderRow = (k: string) => {
        const r = parseAddr(k)?.row ?? 1;
        return r === 1 || (twoTier && r === 2);
      };
      const headers = keys.filter(isHeaderRow);
      const editable = keys.filter((k) => !isHeaderRow(k));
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
      log(
        "cell.format",
        `${target.name}: ${JSON.stringify(patch)} on ${keys.length} cell(s)`,
        target.name,
      );
      markPending(target.id, editable);
    },
    [sheet, currentUser, isAdmin, mutate, log, deny, markPending],
  );

  const setBorder = useCallback(
    (keys: string[], sides: { top?: string; right?: string; bottom?: string; left?: string }) => {
      const target = sheet;
      if (!currentUser) return;
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return;
      }
      if (!isAdmin) {
        deny("Standard users cannot change borders.");
        return;
      }
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        for (const k of keys) {
          const cur = s.cells[k] ?? { v: "" };
          s.cells[k] = {
            ...cur,
            f: {
              ...cur.f,
              border: {
                ...cur.f?.border,
                ...sides,
              },
            },
          };
        }
      });
      log(
        "cell.border",
        `${target.name}: border ${JSON.stringify(sides)} on ${keys.length} cell(s)`,
      );
      markPending(target.id, keys);
    },
    [sheet, currentUser, isAdmin, mutate, log, deny, markPending],
  );

  const setColumnWidth = useCallback(
    (col: number, width: number) => {
      const target = sheet;
      if (!currentUser) return;
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return;
      }
      if (!isAdmin) {
        deny("Standard users cannot change column width.");
        return;
      }
      if (col < 0 || col >= target.columns.length) return;
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        s.columns[col].width = Math.max(40, Math.min(500, width));
      });
      log(
        "column.width",
        `${target.name}: column ${indexToCol(col)} width set to ${width}px`,
        target.name,
      );
    },
    [sheet, currentUser, isAdmin, mutate, log, deny],
  );

  const addRow = useCallback(
    (insertAt?: number) => {
      const target = sheet;
      if (!currentUser) return;
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return;
      }
      const headerRows = target.headerRows ?? 1;
      // The row the new data row gets. When omitted, append at the bottom.
      const insert =
        insertAt != null ? Math.max(headerRows + 1, insertAt) : sheet.rowCount + headerRows + 1;
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        // shift cells at/above the insertion row down by one
        const next: Record<string, Cell> = {};
        for (const [k, cell] of Object.entries(s.cells)) {
          const a = parseAddr(k);
          if (!a) continue;
          next[a.row >= insert ? addr(a.col, a.row + 1) : k] = cell;
        }
        s.cells = next;
        s.rowCount += 1;
        // shift merges below the insertion row down, keep the rest in place
        s.merges = (s.merges ?? []).map((m) =>
          m.r1 >= insert ? { ...m, r1: m.r1 + 1, r2: m.r2 + 1 } : m,
        );
        s.columns.forEach((col, ci) => {
          if (col.type === "formula" && col.formula) {
            s.cells[addr(ci, insert)] = {
              v: rowFormula(col.formula, insert),
              f: { numFmt: col.f?.numFmt ?? "currency" },
            };
          }
        });
      });
      log("row.create", `${target.name}: added row ${insert}`, target.name);
    },
    [sheet, currentUser, mutate, log, deny],
  );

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
      if (row <= (target.headerRows ?? 1)) return;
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
      log("row.delete", `${target.name}: deleted row ${row}`, target.name);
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
      log("cell.merge", `${target.name}: merged ${addr(c1, r1)}:${addr(c2, r2)}`, target.name);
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
        // Find the merged ranges that will be unmerged and copy their values to all cells
        const rangesToUnmerge = (s.merges ?? []).filter(
          (x) => !(t2 < x.r1 || t1 > x.r2 || c2n < x.c1 || c1n > x.c2),
        );
        for (const m of rangesToUnmerge) {
          const srcKey = addr(m.c1, m.r1);
          const srcCell = s.cells[srcKey];
          if (srcCell && (m.r2 > m.r1 || m.c2 > m.c1)) {
            // Copy the value and format to all cells in the unmerged range
            for (let r = m.r1; r <= m.r2; r++) {
              for (let c = m.c1; c <= m.c2; c++) {
                if (r === m.r1 && c === m.c1) continue; // skip source cell
                const key = addr(c, r);
                if (!s.cells[key]) {
                  s.cells[key] = { v: srcCell.v, ...(srcCell.f ? { f: { ...srcCell.f } } : {}) };
                }
              }
            }
          }
        }
        // Remove the merges
        s.merges = s.merges.filter((x) => t2 < x.r1 || t1 > x.r2 || c2n < x.c1 || c1n > x.c2);
      });
      log("cell.unmerge", `${target.name}: split ${addr(c1, r1)}:${addr(c2, r2)}`, target.name);
      return true;
    },
    [sheet, isAdmin, mutate, log, deny],
  );

  const setAsHeader = useCallback(
    (key: string): boolean => {
      const target = sheet;
      if (!isAdmin) return deny("Only admins can edit headers.");
      if (target.is_locked) return deny(`"${target.name}" is locked. An admin must unlock it.`);
      const a = parseAddr(key);
      if (!a) return deny("Invalid cell.");
      const twoTier = (target.headerRows ?? 1) === 2;
      const isAlreadyHeader = a.row === 1 || (twoTier && a.row === 2);
      if (isAlreadyHeader) return deny("This cell is already a header.");
      const col = target.columns[a.col];
      if (!col) return deny("Cell is outside the coded table.");
      const cellValue = target.cells[key]?.v ?? "";
      if (!cellValue.trim()) return deny("The cell must have a value to become a header.");
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        const c = s.columns[a.col];
        if (!c) return;
        // Set the cell value as the column label (sub-header)
        c.label = cellValue.trim();
        // If it's a two-tier sheet and row > 2, set as group header
        if (twoTier && a.row > 2) {
          c.header = cellValue.trim();
        }
        // Clear the original cell since it's now a header
        delete s.cells[key];
      });
      log(
        "header.create",
        `${target.name}: cell ${key} ("${cellValue}") promoted to header for column ${indexToCol(a.col)}`,
      );
      flash(`Cell ${key} is now a header for column ${indexToCol(a.col)}`);
      return true;
    },
    [sheet, isAdmin, mutate, log, deny, flash],
  );

  const clearHeader = useCallback(
    (key: string): boolean => {
      const target = sheet;
      if (!isAdmin) return deny("Only admins can edit headers.");
      if (target.is_locked) return deny(`"${target.name}" is locked. An admin must unlock it.`);
      const a = parseAddr(key);
      if (!a) return deny("Invalid cell.");
      const twoTier = (target.headerRows ?? 1) === 2;
      const isHeader = a.row === 1 || (twoTier && a.row === 2);
      if (!isHeader) return deny("This is not a header cell.");
      const col = target.columns[a.col];
      if (!col) return deny("Cell is outside the coded table.");
      const rowSpanMerge =
        a.row === 1 && twoTier
          ? (target.merges ?? []).some(
              (m) => m.r1 === 1 && m.r2 === 2 && a.col >= m.c1 && a.col <= m.c2,
            )
          : false;
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        const c = s.columns[a.col];
        if (!c) return;
        if (a.row === 2 || rowSpanMerge) {
          c.label = "";
        } else {
          c.header = "";
        }
      });
      log(
        "header.delete",
        `${target.name}: header ${indexToCol(a.col)}${a.row} cleared`,
        target.name,
      );
      flash(`Header ${indexToCol(a.col)}${a.row} cleared`);
      return true;
    },
    [sheet, isAdmin, mutate, log, deny, flash],
  );

  const addColumn = useCallback(
    (label: string, type: ColumnType, formula?: string, insertAt?: number): boolean => {
      const target = sheet;
      if (!isAdmin) return deny("Only admins can add columns.");
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return false;
      }
      if (type === "formula" && !formula?.trim())
        return deny("A formula column needs a formula, e.g. =B{row}*C{row}.");
      const name = label.trim();
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        const col: ColumnDef = {
          label: name,
          type,
          ...(type === "formula" && formula?.trim() ? { formula: formula.trim() } : {}),
        };
        const at =
          insertAt != null && insertAt >= 0 && insertAt <= s.columns.length
            ? insertAt
            : s.columns.length;
        s.columns.splice(at, 0, col);
        // shift cells at/right of the insertion column by one
        const next: Record<string, Cell> = {};
        for (const [k, cell] of Object.entries(s.cells)) {
          const a = parseAddr(k);
          if (!a) continue;
          next[a.col >= at ? addr(a.col + 1, a.row) : k] = cell;
        }
        s.cells = next;
        // shift merges right of the insertion column, keep the rest in place
        s.merges = (s.merges ?? []).map((m) =>
          m.c1 >= at ? { ...m, c1: m.c1 + 1, c2: m.c2 + 1 } : m,
        );
        if (type === "formula" && col.formula) {
          const headerRows = s.headerRows ?? 1;
          for (let row = headerRows + 1; row <= headerRows + s.rowCount; row++) {
            s.cells[addr(at, row)] = {
              v: rowFormula(col.formula, row),
              f: { numFmt: col.f?.numFmt ?? "currency" },
            };
          }
        }
      });
      log(
        "column.create",
        target.name + ": added column " + (name || "(unnamed)") + " (" + type + ")",
      );
      return true;
    },
    [sheet, isAdmin, mutate, log, deny],
  );

  const deleteColumn = useCallback(
    (col: number) => {
      const target = sheet;
      if (!isAdmin) return deny("Only admins can delete columns.");
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return;
      }
      if (col < 0 || col >= target.columns.length) return deny("Column is out of range.");
      if (target.columns.length <= 1) return deny("A sheet needs at least one column.");
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        s.columns.splice(col, 1);
        const next: Record<string, Cell> = {};
        for (const [k, cell] of Object.entries(s.cells)) {
          const a = parseAddr(k);
          if (!a) continue;
          if (a.col === col) continue;
          next[a.col > col ? addr(a.col - 1, a.row) : k] = cell;
        }
        s.cells = next;
        s.merges = s.merges.flatMap((m) => {
          if (m.c2 < col) return [m];
          if (m.c1 > col) return [{ ...m, c1: m.c1 - 1, c2: m.c2 - 1 }];
          return [];
        });
      });
      log("column.delete", `${target.name}: deleted column ${indexToCol(col)}`, target.name);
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
      log(
        "sheet.create",
        `Created "${name}" from template "${templateId}"`,
        name.trim() || "Sheet",
      );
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
      log("sheet.delete", `Deleted "${s.name}"`, s.name);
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
    log("sheet.finalize", `${sheet.name}: data entry submitted — auto-locking`, sheet.name);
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
            s.cells[key] = {
              ...(s.cells[key] ?? {}),
              v: rowFormula(col.formula, row),
              f: { numFmt: col.f?.numFmt ?? "currency", ...s.cells[key]?.f },
            };
          }
        });
      }
      s.is_locked = true; // auto-lock when a bulk calculation finishes
    });
    log(
      "sheet.bulk_calc",
      `${target.name}: bulk recalculation finished — auto-locked`,
      target.name,
    );
  }, [sheet, mutate, log]);

  const setActiveSheet = useCallback((id: string) => {
    setWorkbook((prev) => ({ ...prev, activeSheetId: id }));
  }, []);

  const renameWorkbook = useCallback(
    (name: string) => {
      if (!isAdmin) {
        deny("Only admins can rename the workbook.");
        return;
      }
      const clean = name.trim();
      if (!clean) return;
      const prev = workbook.name ?? "Tsaraba Workbook";
      if (clean === prev) return;
      setWorkbook((draft) => ({ ...draft, name: clean, updatedAt: Date.now() }));
      log("workbook.rename", `Workbook renamed "${prev}" → "${clean}"`);
    },
    [isAdmin, workbook.name, setWorkbook, log, deny],
  );

  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p;
      const prev = p[p.length - 1];
      setFuture((f) => [clone(wbRef.current), ...f].slice(0, MAX_HISTORY));
      // Roll the raw (all-days) copy back in step with the view.
      const rawPrev = rawPastRef.current.pop() ?? null;
      rawFutureRef.current = [
        rawWorkbookRef.current ? clone(rawWorkbookRef.current) : null,
        ...rawFutureRef.current,
      ].slice(0, MAX_HISTORY);
      if (rawPrev) {
        rawWorkbookRef.current = rawPrev;
        rawEvaluatedRef.current = evaluateWorkbook(rawPrev);
      }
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
      const rawNext = rawFutureRef.current.shift() ?? null;
      rawPastRef.current = [
        ...rawPastRef.current,
        rawWorkbookRef.current ? clone(rawWorkbookRef.current) : null,
      ].slice(-MAX_HISTORY);
      if (rawNext) {
        rawWorkbookRef.current = rawNext;
        rawEvaluatedRef.current = evaluateWorkbook(rawNext);
      }
      setWorkbook(next);
      return f.slice(1);
    });
    log("history.redo", "Reapplied change");
  }, [log]);

  const copy = useCallback(
    (sel: CellRangeSel, keys?: Set<string>) => {
      const rows: (Cell | undefined)[][] = [];
      const mask: boolean[][] = [];
      for (let r = sel.r1; r <= sel.r2; r++) {
        const line: (Cell | undefined)[] = [];
        const lineMask: boolean[] = [];
        for (let c = sel.c1; c <= sel.c2; c++) {
          const key = addr(c, r);
          line.push(sheet.cells[key]);
          lineMask.push(!keys || keys.has(key));
        }
        rows.push(line);
        mask.push(lineMask);
      }
      setClipboard({ rows, mask, origin: { row: sel.r1, col: sel.c1 } });
      const count = mask.flat().filter(Boolean).length;
      log(
        "clipboard.copy",
        `${sheet.name}: copied ${rows.length}×${rows[0]?.length ?? 0} range`,
        sheet.name,
      );
      flash(`Copied ${count} cell${count === 1 ? "" : "s"}`);
    },
    [sheet, log, flash],
  );

  const cut = useCallback(
    (sel: CellRangeSel, keys?: Set<string>) => {
      copy(sel, keys);
      const targets: string[] = [];
      for (let r = sel.r1; r <= sel.r2; r++)
        for (let c = sel.c1; c <= sel.c2; c++) {
          const key = addr(c, r);
          if (!keys || keys.has(key)) targets.push(key);
        }
      const editable = targets.filter((k) => (parseAddr(k)?.row ?? 1) > 1);
      clearCells(editable);
      flash(`Cut ${editable.length} cell${editable.length === 1 ? "" : "s"}`);
    },
    [copy, clearCells, flash],
  );

  const paste = useCallback(
    (target: { row: number; col: number }) => {
      if (!clipboard) return;
      const t = sheet;
      // validate all writes against RBAC before applying any
      for (let r = 0; r < clipboard.rows.length; r++) {
        for (let c = 0; c < clipboard.rows[r].length; c++) {
          if (!clipboard.mask[r][c]) continue;
          const src = clipboard.rows[r][c];
          const key = addr(target.col + c, target.row + r);
          const val = src ? src.v : "";
          if (val === "" && !t.cells[key]) continue;
          if (!guardWrite(t, key, val)) return;
        }
      }
      const written: string[] = [];
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === t.id)!;
        clipboard.rows.forEach((line, r) => {
          line.forEach((src, c) => {
            if (!clipboard.mask[r][c]) return;
            const key = addr(target.col + c, target.row + r);
            written.push(key);
            if (!src) {
              delete s.cells[key];
              return;
            }
            s.cells[key] = {
              v: src.v,
              ...(src.f ? { f: { ...src.f } } : {}),
            };
            if (src.v !== "") stampRowDay(s, target.row + r, activeDateRef.current ?? todayKey());
          });
        });
      });
      markPending(t.id, written);
      log(
        "clipboard.paste",
        `${t.name}: pasted at ${addr(target.col, target.row)} (values copied as-is)`,
      );
      flash(`Pasted at ${addr(target.col, target.row)}`);
    },
    [clipboard, sheet, guardWrite, mutate, log, flash, markPending],
  );

  const moveCells = useCallback(
    (sel: CellRangeSel, target: { row: number; col: number }, keys?: Set<string>) => {
      const srcSheet = sheet;
      if (srcSheet.is_locked) {
        deny(`"${srcSheet.name}" is locked.`);
        return;
      }
      if (!isAdmin) {
        deny("Only admins can move cells.");
        return;
      }

      const headerRows = srcSheet.headerRows ?? 1;

      // Calculate offset from source to target
      const rowOffset = target.row - sel.r1;
      const colOffset = target.col - sel.c1;

      // Collect source cells with their original positions (skip header rows)
      const sourceData: { srcKey: string; cell: Cell; srcRow: number; srcCol: number }[] = [];
      for (let r = sel.r1; r <= sel.r2; r++) {
        // Skip header rows - they cannot be moved
        if (r <= headerRows) continue;
        for (let c = sel.c1; c <= sel.c2; c++) {
          const key = addr(c, r);
          if (keys && !keys.has(key)) continue;
          const cell = srcSheet.cells[key];
          if (cell) {
            sourceData.push({
              srcKey: key,
              cell: { ...cell, f: cell.f ? { ...cell.f } : undefined },
              srcRow: r,
              srcCol: c,
            });
          }
        }
      }

      if (sourceData.length === 0) {
        flash("No movable cells selected (headers cannot be moved)");
        return;
      }

      // Check if any target position would land in a header row
      const hasTargetInHeader = sourceData.some(({ srcRow }) => {
        const newRow = srcRow + rowOffset;
        return newRow <= headerRows;
      });

      if (hasTargetInHeader) {
        deny("Cannot move cells to header rows");
        return;
      }

      const written: string[] = [];
      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === srcSheet.id)!;

        // Clear source cells first
        for (const { srcKey } of sourceData) {
          delete s.cells[srcKey];
        }

        // Paste at target location with offset
        for (const { cell, srcRow, srcCol } of sourceData) {
          const newCol = srcCol + colOffset;
          const newRow = srcRow + rowOffset;
          // Safety check: don't write to header rows
          if (newRow <= headerRows) continue;
          const newKey = addr(newCol, newRow);
          written.push(newKey);
          s.cells[newKey] = { ...cell, f: cell.f ? { ...cell.f } : undefined };
        }
      });
      markPending(srcSheet.id, written);

      const count = sourceData.length;
      log(
        "cell.move",
        `${srcSheet.name}: moved ${count} cell(s) to ${addr(target.col, target.row)}`,
      );
      flash(`Moved ${count} cell${count === 1 ? "" : "s"} to ${addr(target.col, target.row)}`);
    },
    [sheet, isAdmin, mutate, log, deny, flash, markPending],
  );

  /** Excel-style drag-to-fill: tiles the selected block across any direction. */
  const fill = useCallback(
    (sel: CellRangeSel, extendTo: { row: number; col: number }): boolean => {
      const target = sheet;
      if (target.is_locked) {
        deny(`"${target.name}" is locked.`);
        return false;
      }
      const rLo = Math.max(1, Math.min(sel.r1, extendTo.row));
      const rHi = Math.min(sheet.rowCount + 1, Math.max(sel.r2, extendTo.row));
      const cLo = Math.max(0, Math.min(sel.c1, extendTo.col));
      const cHi = Math.min(sheet.columns.length - 1, Math.max(sel.c2, extendTo.col));
      if (rLo === sel.r1 && rHi === sel.r2 && cLo === sel.c1 && cHi === sel.c2) return true;
      const srcH = sel.r2 - sel.r1 + 1;
      const srcW = sel.c2 - sel.c1 + 1;
      const mod = (a: number, b: number) => ((a % b) + b) % b;

      const writes: { key: string; value: string; f: CellFormat | undefined }[] = [];
      const touchedRows = new Set<number>();
      for (let r = rLo; r <= rHi; r++) {
        for (let c = cLo; c <= cHi; c++) {
          if (r >= sel.r1 && r <= sel.r2 && c >= sel.c1 && c <= sel.c2) continue; // source block
          const srcR = sel.r1 + mod(r - sel.r1, srcH);
          const srcC = sel.c1 + mod(c - sel.c1, srcW);
          const src = sheet.cells[addr(srcC, srcR)];
          const key = addr(c, r);
          const existing = sheet.cells[key];
          if (!src && !existing) continue;
          // Excel-style fill: values copy as-is, but formulas shift relative
          // to the source cell (=$B$4*$B$5 anchors, =B4*B5 moves with the row).
          let val = src ? src.v : "";
          if (val.startsWith("=") && (r !== srcR || c !== srcC)) {
            val = shiftFormula(val, r - srcR, c - srcC);
          }
          if (val === "" && !existing) continue;
          if (!guardWrite(target, key, val)) return false;
          writes.push({ key, value: val, f: src?.f });
          touchedRows.add(r);
        }
      }
      if (!writes.length) return true;

      mutate((draft) => {
        const s = draft.sheets.find((x) => x.id === target.id)!;
        for (const w of writes) {
          if (w.value === "") delete s.cells[w.key];
          else s.cells[w.key] = { v: w.value, ...(w.f ? { f: { ...w.f } } : {}) };
          if (w.value !== "") {
            const pa = parseAddr(w.key);
            if (pa) stampRowDay(s, pa.row, activeDateRef.current ?? todayKey());
          }
        }
        // keep coded formula columns populated for every touched row
        touchedRows.forEach((row) => {
          s.columns.forEach((col, ci) => {
            if (col.type !== "formula" || !col.formula) return;
            const fkey = addr(ci, row);
            if (!s.cells[fkey]) {
              s.cells[fkey] = {
                v: rowFormula(col.formula, row),
                f: { numFmt: col.f?.numFmt ?? "currency" },
              };
            }
          });
        });
      });
      log(
        "cell.fill",
        `${target.name}: filled ${addr(sel.c1, sel.r1)}:${addr(cHi, rHi)}`,
        target.name,
      );
      markPending(
        target.id,
        writes.map((w) => w.key),
      );
      return true;
    },
    [sheet, mutate, guardWrite, deny, log, markPending],
  );

  const clearAudit = useCallback(() => {
    if (!isAdmin) {
      deny("Only admins can clear the audit log.");
      return;
    }
    setAudit([]);
  }, [isAdmin, deny]);

  /** Flush the active sheet's changed cells for its day to the cells table. */
  const saveSheet = useCallback(async () => {
    const target = sheet;
    const date = sheetSyncDate(target, activeDate);
    const key = bucketKey(target.id, date);
    const addresses = pendingCellsRef.current[key];
    if (!addresses || addresses.size === 0) {
      return;
    }
    setIsSaving(true);
    try {
      const cells: CellPayload[] = [...addresses].map((a) => ({
        address: a,
        value: target.cells[a]?.v ?? "",
        format: target.cells[a]?.f ?? null,
      }));
      // Local accounts need a real API session before the save request is sent;
      // otherwise the API would reject it with "Not logged in".
      const user = currentUser;
      if (user?.password) {
        const ok = await ensureApiSession(user);
        if (!ok) {
          syncQueueCells("__wb__", target.id, date, cells);
          flash("Saved locally — API offline");
          log("workbook.save", "Saved locally (API offline)");
          return;
        }
      }
      const wbId = await syncEnsureWorkbook(wbRef.current);
      if (!wbId) {
        syncQueueCells("__wb__", target.id, date, cells);
        flash("Saved locally — API offline");
        return;
      }
      const res = await syncSaveCells(wbId, target.id, date, cells);
      if (res.ok) {
        addresses.clear();
        delete pendingCellsRef.current[key];
        syncReportPending(totalPending());
        syncPushAudit(audit.slice(0, 500), wbId);
        flash("Saved & synced!");
        log("workbook.save", `Synced ${cells.length} cell(s) on "${target.name}" (${date})`);
      } else {
        syncQueueCells(wbId, target.id, date, cells);
        setLastError(res.error || "Saved locally");
        flash(res.error || "Saved locally — queued for retry");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(`Save failed: ${msg}`);
      console.error("Save error:", err);
      flash(`Save failed: ${msg}`);
    } finally {
      setIsSaving(false);
    }
  }, [sheet, activeDate, currentUser, audit, log, flash, setLastError, totalPending]);

  // Auto-sync to API with debouncing (500ms after last change). Only flushes the
  // active sheet's changed cells — never rewrites the whole workbook.
  const autoSaveTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!hydrated) return;
    if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = window.setTimeout(() => {
      saveSheet();
    }, 500);
    return () => {
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    };
  }, [saveSheet, hydrated]);

  const getAvailableDates = useCallback((sheetId: string) => {
    const raw = rawWorkbookRef.current;
    const fromRaw: string[] = [];
    if (raw) {
      const s = raw.sheets.find((x) => x.id === sheetId);
      if (s) {
        const values = rawEvaluatedRef.current?.[s.id] ?? {};
        fromRaw.push(...sheetAvailableDates(s, values));
      }
    }
    const fromServer = serverDatesRef.current[sheetId] ?? [];
    return [...new Set([...fromRaw, ...fromServer])].sort();
  }, []);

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
      notice,
      clearError: () => setLastError(null),
      setActiveSheet,
      activeDate,
      setActiveSheetDate,
      getAvailableDates,
      renameWorkbook,
      setCell,
      clearCells,
      clearFormats,
      setFormat,
      setBorder,
      setColumnWidth,
      addRow,
      deleteRow,
      addColumn,
      deleteColumn,
      sortRange,
      setAsHeader,
      clearHeader,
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
      cut,
      paste,
      moveCells,
      fill,
      clearAudit,
      saveSheet,
      isSaving,
      syncState,
      serverDates,
    }),
    [
      workbook,
      sheet,
      evaluated,
      audit,
      activeDate,
      setActiveSheetDate,
      getAvailableDates,
      past.length,
      future.length,
      clipboard,
      lastError,
      notice,
      serverDates,
      setActiveSheet,
      renameWorkbook,
      setCell,
      clearCells,
      clearFormats,
      setFormat,
      setBorder,
      setColumnWidth,
      addRow,
      deleteRow,
      addColumn,
      deleteColumn,
      sortRange,
      setAsHeader,
      clearHeader,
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
      cut,
      paste,
      moveCells,
      fill,
      clearAudit,
      saveSheet,
      isSaving,
      syncState,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkbook(): WorkbookValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useWorkbook must be used inside <WorkbookProvider>");
  return ctx;
}
