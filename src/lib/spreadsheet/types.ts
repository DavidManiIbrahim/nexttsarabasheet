export type Role = "admin" | "user";

export type NumFmt = "general" | "number" | "currency" | "percent";

export type CellFormat = {
  bold?: boolean;
  italic?: boolean;
  align?: "left" | "center" | "right" | "justify";
  numFmt?: NumFmt;
  decimals?: number;
  /** text color, e.g. "#FF0000" */
  color?: string;
  /** cell background, e.g. "#FFFF00" */
  bg?: string;
  /** font family, e.g. "Arial" */
  fontFamily?: string;
  /** font size in pixels */
  fontSize?: number;
  /** wrap long text inside the cell instead of truncating */
  wrap?: boolean;
  /** border styles */
  border?: {
    top?: string;
    right?: string;
    bottom?: string;
    left?: string;
  };
};

export type Cell = {
  v: string;
  f?: CellFormat;
};

export type ColumnType = "text" | "number" | "currency" | "formula";

/** Headers are defined in code, never typed by users. */
export type ColumnDef = {
  label: string;
  type: ColumnType;
  /** For type === "formula". Use {row} as the current row placeholder, e.g. "=B{row}*C{row}" */
  formula?: string;
  /** Header styling applied to the coded header cell (admins). */
  f?: CellFormat;
  /**
   * Top-tier (group) header label. Only used when the sheet has a two-row header
   * (headerRows === 2): it spans the group in header row 1, while `label` is the
   * sub-column shown in header row 2.
   */
  header?: string;
  /** Custom column width in pixels. If not set, width is auto-calculated. */
  width?: number;
};

/** 1-based rows, 0-based columns (same convention as addr). */
export type MergedRange = {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
};

export type Sheet = {
  id: string;
  name: string;
  templateId: string;
  columns: ColumnDef[];
  /** number of DATA rows (row 1 is always the coded header row) */
  rowCount: number;
  /** sticky header rows: 1 (default) or 2 (a group header row above sub-columns) */
  headerRows?: 1 | 2;
  cells: Record<string, Cell>;
  /** merged cell ranges; only the top-left anchor cell is visible/editable */
  merges: MergedRange[];
  /**
   * Entry day ("YYYY-MM-DD") per data row, keyed by row number. Only used for
   * sheets that have neither a DATE column nor a snapshot header date, so the
   * date filter can still scope rows to the day they were entered.
   */
  rowDays?: Record<string, string>;
  /** Template-only rows that are never stamped with a day, so the date filter
   *  always keeps them visible (e.g. a label row inside the data area). */
  structuralRows?: number[];
  is_locked: boolean;
};

export type Workbook = {
  /** display name of the whole workbook (admins can rename) */
  name?: string;
  /** last write timestamp (ms) — used to pick the freshest copy on reload */
  updatedAt?: number;
  sheets: Sheet[];
  activeSheetId: string;
};

export type AuditEntry = {
  id: string;
  ts: number;
  userId: string;
  userName: string;
  role: Role;
  action: string;
  detail: string;
  /** Sheet (page) the event happened on, when known. */
  sheet?: string;
};

export type User = {
  id: string;
  name: string;
  email: string;
  password: string;
  role: Role;
};
