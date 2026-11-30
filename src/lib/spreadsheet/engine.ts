import type { Cell, CellFormat, Sheet, Workbook } from "./types";

/* ------------------------------------------------------------------ */
/* Address helpers                                                     */
/* ------------------------------------------------------------------ */

export function indexToCol(i: number): string {
  let s = "";
  let n = i;
  while (n >= 0) {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

export function colToIndex(c: string): number {
  let n = 0;
  for (const ch of c.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function addr(col: number, row: number): string {
  return `${indexToCol(col)}${row}`;
}

export type RefAddr = {
  sheet?: string;
  col: number;
  row: number;
  colAbs?: boolean;
  rowAbs?: boolean;
};

export function parseAddr(ref: string): { col: number; row: number } | null {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,5})$/.exec(ref.trim());
  if (!m) return null;
  return { col: colToIndex(m[1]), row: parseInt(m[2], 10) };
}

export type CrossSheetRef = { sheet: string; col: number; row: number };

const RE_ALL_CROSS_REF = new RegExp(
  String.raw`(?:'([^']+)'|([A-Za-z_][A-Za-z0-9_.]*))!\$?([A-Za-z]{1,3})\$?(\d{1,5})`,
  "g",
);

/**
 * Every cross-sheet reference inside a raw formula, in order of appearance —
 * e.g. "='IMRANA'!U20+BABANGIDA!D32" gives
 * [{ sheet: "IMRANA", col: 20, row: 20 }, { sheet: "BABANGIDA", col: 3, row: 32 }].
 */
export function crossSheetRefs(raw: string): CrossSheetRef[] {
  const out: CrossSheetRef[] = [];
  RE_ALL_CROSS_REF.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = RE_ALL_CROSS_REF.exec(raw))) {
    const sheet = (m[1] ?? m[2]).trim();
    if (sheet) out.push({ sheet, col: colToIndex(m[3]), row: parseInt(m[4], 10) });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Values                                                              */
/* ------------------------------------------------------------------ */

export type Value =
  | { k: "num"; n: number }
  | { k: "str"; s: string }
  | { k: "bool"; b: boolean }
  | { k: "err"; e: string }
  | { k: "empty" }
  | { k: "range"; vals: Value[] };

const ERR = (e: string): Value => ({ k: "err", e });
const NUM = (n: number): Value => ({ k: "num", n });

export function valueToString(v: Value): string {
  switch (v.k) {
    case "num":
      return String(Math.round(v.n * 1e10) / 1e10);
    case "str":
      return v.s;
    case "bool":
      return v.b ? "TRUE" : "FALSE";
    case "err":
      return v.e;
    case "empty":
      return "";
    case "range":
      return "#VALUE!";
  }
}

function toNumber(v: Value): number | null {
  if (v.k === "num") return v.n;
  if (v.k === "empty") return 0;
  if (v.k === "bool") return v.b ? 1 : 0;
  if (v.k === "str") {
    if (v.s.trim() === "") return 0;
    const n = Number(v.s.replace(/[$,%\s]/g, ""));
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Tokenizer                                                           */
/* ------------------------------------------------------------------ */

type Tok =
  | { t: "num"; n: number }
  | { t: "str"; s: string }
  | { t: "ref"; a: RefAddr }
  | { t: "range"; a: RefAddr; b: RefAddr }
  | { t: "func"; name: string }
  | { t: "op"; op: string }
  | { t: "lp" }
  | { t: "rp" }
  | { t: "comma" };

const REF_PART = String.raw`(\$?)([A-Za-z]{1,3})(\$?)(\d{1,5})`;
// Sheet names may contain dots, spaces and digits (e.g. A.Production, '3.Bakery Shop').
// Unquoted identifiers must still start with a letter/underscore; quote names with
// spaces or other specials: ='My Sheet'!B2.
const SHEET_PART = String.raw`(?:'([^']+)'|([A-Za-z_][A-Za-z0-9_.]*))!`;
const RE_REF = new RegExp(
  String.raw`^(?:${SHEET_PART})?${REF_PART}(?::(?:${SHEET_PART})?${REF_PART})?`,
);

function mkRef(
  sheet: string | undefined,
  colAbs: string,
  col: string,
  rowAbs: string,
  row: string,
): RefAddr {
  return {
    sheet,
    col: colToIndex(col),
    row: parseInt(row, 10),
    colAbs: colAbs === "$",
    rowAbs: rowAbs === "$",
  };
}

function tokenize(src: string): Tok[] | null {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    const ch = rest[0];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "(") {
      toks.push({ t: "lp" });
      i++;
      continue;
    }
    if (ch === ")") {
      toks.push({ t: "rp" });
      i++;
      continue;
    }
    if (ch === "," || ch === ";") {
      toks.push({ t: "comma" });
      i++;
      continue;
    }
    if (ch === '"') {
      const m = /^"((?:[^"]|"")*)"/.exec(rest);
      if (!m) return null;
      toks.push({ t: "str", s: m[1].replace(/""/g, '"') });
      i += m[0].length;
      continue;
    }
    const opm = /^(<=|>=|<>|[-+*/^%<>=&])/.exec(rest);
    if (opm) {
      toks.push({ t: "op", op: opm[1] });
      i += opm[0].length;
      continue;
    }
    const fm = /^([A-Za-z_][A-Za-z0-9_.]*)\s*\(/.exec(rest);
    if (fm) {
      toks.push({ t: "func", name: fm[1].toUpperCase() });
      toks.push({ t: "lp" });
      i += fm[0].length;
      continue;
    }
    const rm = RE_REF.exec(rest);
    if (rm) {
      const a = mkRef(rm[1] ?? rm[2], rm[3], rm[4], rm[5], rm[6]);
      if (rm[9] || rm[10] !== undefined) {
        const b = mkRef(rm[7] ?? rm[8] ?? a.sheet, rm[9], rm[10], rm[11], rm[12]);
        toks.push({ t: "range", a, b });
      } else {
        toks.push({ t: "ref", a });
      }
      i += rm[0].length;
      continue;
    }
    const nm = /^(\d+(\.\d+)?|\.\d+)/.exec(rest);
    if (nm) {
      toks.push({ t: "num", n: Number(nm[1]) });
      i += nm[0].length;
      continue;
    }
    return null;
  }
  return toks;
}

/* ------------------------------------------------------------------ */
/* Evaluation context                                                  */
/* ------------------------------------------------------------------ */

type Ctx = {
  wb: Workbook;
  sheetId: string;
  visiting: Set<string>;
  memo: Map<string, Value>;
};

function findSheet(wb: Workbook, name: string): Sheet | undefined {
  const n = name.trim().toLowerCase();
  return wb.sheets.find((s) => s.name.toLowerCase() === n);
}

const ARITH_OPS = new Set(["+", "-", "*", "/", "^", "%"]);

/** IDs like "SKU-001" or "M-123" are text, not subtraction. */
const ID_LIKE = /^[A-Za-z]+-\d/;

/** Dates like "05/08/2026", "6-8-26" or "2026.08.06" are text, not division. */
const DATE_LIKE = /^\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}$/;

/**
 * True when a raw (non-"=…") value should be evaluated as plain arithmetic —
 * e.g. "5*3", "A2+B2", "SUM(B2:B10)". Requires a full tokenization and at
 * least one arithmetic operator / function so plain text stays literal.
 */
function isImplicitMath(raw: string): boolean {
  const s = raw.trim();
  if (ID_LIKE.test(s)) return false;
  if (DATE_LIKE.test(s)) return false;
  const toks = tokenize(s);
  if (!toks) return false;
  return toks.some(
    (t) => (t.t === "op" && ARITH_OPS.has(t.op)) || t.t === "func" || t.t === "lp" || t.t === "rp",
  );
}

function readCell(ctx: Ctx, a: RefAddr): Value {
  const sheet = a.sheet
    ? findSheet(ctx.wb, a.sheet)
    : ctx.wb.sheets.find((s) => s.id === ctx.sheetId);
  if (!sheet) return ERR("#REF!");
  const key = addr(a.col, a.row);
  const memoKey = `${sheet.id}!${key}`;
  if (ctx.memo.has(memoKey)) return ctx.memo.get(memoKey)!;
  if (ctx.visiting.has(memoKey)) return ERR("#CIRC!");

  const raw = sheet.cells[key]?.v ?? "";
  if (raw === "") return { k: "empty" };
  if (raw.startsWith("=")) {
    ctx.visiting.add(memoKey);
    const val = evalFormula(raw, { ...ctx, sheetId: sheet.id });
    ctx.visiting.delete(memoKey);
    ctx.memo.set(memoKey, val);
    return val;
  }
  const n = Number(raw);
  if (raw.trim() !== "" && !Number.isNaN(n)) {
    const val = NUM(n);
    ctx.memo.set(memoKey, val);
    return val;
  }
  if (isImplicitMath(raw)) {
    ctx.visiting.add(memoKey);
    const val = evalFormula(raw, { ...ctx, sheetId: sheet.id });
    ctx.visiting.delete(memoKey);
    ctx.memo.set(memoKey, val);
    return val;
  }
  const val: Value = { k: "str", s: raw };
  ctx.memo.set(memoKey, val);
  return val;
}

function readRange(ctx: Ctx, a: RefAddr, b: RefAddr): Value {
  const r1 = Math.min(a.row, b.row);
  const r2 = Math.max(a.row, b.row);
  const c1 = Math.min(a.col, b.col);
  const c2 = Math.max(a.col, b.col);
  if ((r2 - r1 + 1) * (c2 - c1 + 1) > 20000) return ERR("#VALUE!");
  const vals: Value[] = [];
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      vals.push(readCell(ctx, { sheet: a.sheet, col: c, row: r }));
    }
  }
  return { k: "range", vals };
}

/* ------------------------------------------------------------------ */
/* Functions                                                           */
/* ------------------------------------------------------------------ */

function flatten(args: Value[]): Value[] {
  const out: Value[] = [];
  for (const a of args) {
    if (a.k === "range") out.push(...a.vals);
    else out.push(a);
  }
  return out;
}

function numbers(args: Value[]): number[] | Value {
  const out: number[] = [];
  for (const v of flatten(args)) {
    if (v.k === "err") return v;
    if (v.k === "empty") continue;
    if (v.k === "str" && v.s.trim() === "") continue;
    const n = toNumber(v);
    if (n === null) continue;
    out.push(n);
  }
  return out;
}

const FUNCS: Record<string, (args: Value[]) => Value> = {
  SUM: (a) => {
    const ns = numbers(a);
    return Array.isArray(ns) ? NUM(ns.reduce((x, y) => x + y, 0)) : ns;
  },
  AVERAGE: (a) => {
    const ns = numbers(a);
    if (!Array.isArray(ns)) return ns;
    return ns.length ? NUM(ns.reduce((x, y) => x + y, 0) / ns.length) : ERR("#DIV/0!");
  },
  MIN: (a) => {
    const ns = numbers(a);
    if (!Array.isArray(ns)) return ns;
    return ns.length ? NUM(Math.min(...ns)) : NUM(0);
  },
  MAX: (a) => {
    const ns = numbers(a);
    if (!Array.isArray(ns)) return ns;
    return ns.length ? NUM(Math.max(...ns)) : NUM(0);
  },
  COUNT: (a) => {
    const ns = numbers(a);
    return Array.isArray(ns) ? NUM(ns.length) : ns;
  },
  COUNTA: (a) => NUM(flatten(a).filter((v) => v.k !== "empty").length),
  ROUND: (a) => {
    const n = toNumber(a[0] ?? { k: "empty" });
    const d = toNumber(a[1] ?? NUM(0)) ?? 0;
    if (n === null) return ERR("#VALUE!");
    const p = Math.pow(10, d);
    return NUM(Math.round(n * p) / p);
  },
  ABS: (a) => {
    const n = toNumber(a[0] ?? { k: "empty" });
    return n === null ? ERR("#VALUE!") : NUM(Math.abs(n));
  },
  IF: (a) => {
    const c = a[0];
    if (c && c.k === "err") return c;
    const truthy = c
      ? c.k === "bool"
        ? c.b
        : c.k === "num"
          ? c.n !== 0
          : c.k === "str"
            ? c.s !== ""
            : false
      : false;
    return truthy ? (a[1] ?? { k: "empty" }) : (a[2] ?? { k: "empty" });
  },
  CONCAT: (a) => ({ k: "str", s: flatten(a).map(valueToString).join("") }),
  PRODUCT: (a) => {
    const ns = numbers(a);
    return Array.isArray(ns) ? NUM(ns.reduce((x, y) => x * y, 1)) : ns;
  },
};

/* ------------------------------------------------------------------ */
/* Parser (recursive descent, evaluates as it parses)                  */
/* ------------------------------------------------------------------ */

function evalTokens(toks: Tok[], ctx: Ctx): Value {
  let p = 0;
  const peek = () => toks[p];

  function primary(): Value {
    const t = toks[p];
    if (!t) return ERR("#ERR!");
    if (t.t === "op" && (t.op === "-" || t.op === "+")) {
      p++;
      const v = primary();
      if (v.k === "err") return v;
      const n = toNumber(v);
      if (n === null) return ERR("#VALUE!");
      return NUM(t.op === "-" ? -n : n);
    }
    if (t.t === "num") {
      p++;
      return NUM(t.n);
    }
    if (t.t === "str") {
      p++;
      return { k: "str", s: t.s };
    }
    if (t.t === "ref") {
      p++;
      return readCell(ctx, t.a);
    }
    if (t.t === "range") {
      p++;
      return readRange(ctx, t.a, t.b);
    }
    if (t.t === "func") {
      const name = t.name;
      p += 2; // func + lp
      const args: Value[] = [];
      if (peek() && peek().t !== "rp") {
        args.push(expr());
        while (peek() && peek().t === "comma") {
          p++;
          args.push(expr());
        }
      }
      if (!peek() || peek().t !== "rp") return ERR("#ERR!");
      p++;
      const fn = FUNCS[name];
      if (!fn) return ERR("#NAME?");
      const err = args.find((a) => a.k === "err");
      if (err && name !== "IF") return err;
      return fn(args);
    }
    if (t.t === "lp") {
      p++;
      const v = expr();
      if (!peek() || peek().t !== "rp") return ERR("#ERR!");
      p++;
      return v;
    }
    return ERR("#ERR!");
  }

  function power(): Value {
    let left = primary();
    while (peek() && peek().t === "op" && (peek() as { op: string }).op === "^") {
      p++;
      const right = primary();
      left = binary(left, right, "^");
    }
    return left;
  }

  function term(): Value {
    let left = power();
    while (peek() && peek().t === "op" && ["*", "/"].includes((peek() as { op: string }).op)) {
      const op = (toks[p] as { op: string }).op;
      p++;
      left = binary(left, power(), op);
    }
    return left;
  }

  function additive(): Value {
    let left = term();
    while (peek() && peek().t === "op" && ["+", "-", "&"].includes((peek() as { op: string }).op)) {
      const op = (toks[p] as { op: string }).op;
      p++;
      left = binary(left, term(), op);
    }
    return left;
  }

  function expr(): Value {
    let left = additive();
    while (
      peek() &&
      peek().t === "op" &&
      ["=", "<", ">", "<=", ">=", "<>"].includes((peek() as { op: string }).op)
    ) {
      const op = (toks[p] as { op: string }).op;
      p++;
      left = binary(left, additive(), op);
    }
    return left;
  }

  const out = expr();
  if (p !== toks.length) return ERR("#ERR!");
  return out;
}

function binary(a: Value, b: Value, op: string): Value {
  if (a.k === "err") return a;
  if (b.k === "err") return b;
  if (a.k === "range" || b.k === "range") return ERR("#VALUE!");
  if (op === "&") return { k: "str", s: valueToString(a) + valueToString(b) };
  if (["=", "<", ">", "<=", ">=", "<>"].includes(op)) {
    const x = a.k === "str" ? a.s : valueToString(a);
    const y = b.k === "str" ? b.s : valueToString(b);
    const na = toNumber(a);
    const nb = toNumber(b);
    const cmp =
      na !== null && nb !== null ? (na < nb ? -1 : na > nb ? 1 : 0) : x < y ? -1 : x > y ? 1 : 0;
    const res =
      op === "="
        ? cmp === 0
        : op === "<>"
          ? cmp !== 0
          : op === "<"
            ? cmp < 0
            : op === ">"
              ? cmp > 0
              : op === "<="
                ? cmp <= 0
                : cmp >= 0;
    return { k: "bool", b: res };
  }
  const na = toNumber(a);
  const nb = toNumber(b);
  if (na === null || nb === null) return ERR("#VALUE!");
  switch (op) {
    case "+":
      return NUM(na + nb);
    case "-":
      return NUM(na - nb);
    case "*":
      return NUM(na * nb);
    case "/":
      return nb === 0 ? ERR("#DIV/0!") : NUM(na / nb);
    case "^":
      return NUM(Math.pow(na, nb));
  }
  return ERR("#ERR!");
}

function evalFormula(raw: string, ctx: Ctx): Value {
  const body = raw.startsWith("=") ? raw.slice(1) : raw;
  if (body.trim() === "") return { k: "empty" };
  const toks = tokenize(body);
  if (!toks || toks.length === 0) return ERR("#ERR!");
  try {
    return evalTokens(toks, ctx);
  } catch {
    return ERR("#ERR!");
  }
}

/* ------------------------------------------------------------------ */
/* Public evaluation API                                               */
/* ------------------------------------------------------------------ */

export type Evaluated = Record<string, Record<string, Value>>; // sheetId -> cellKey -> value

export function evaluateWorkbook(wb: Workbook): Evaluated {
  const memo = new Map<string, Value>();
  const out: Evaluated = {};
  for (const sheet of wb.sheets) {
    out[sheet.id] = {};
    for (const key of Object.keys(sheet.cells)) {
      const ctx: Ctx = { wb, sheetId: sheet.id, visiting: new Set(), memo };
      const a = parseAddr(key);
      if (!a) continue;
      out[sheet.id][key] = readCell(ctx, { col: a.col, row: a.row });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Dependency graph (DAG) + cycle detection                            */
/* ------------------------------------------------------------------ */

export function extractRefs(formula: string, currentSheet: string): string[] {
  const body = formula.startsWith("=") ? formula.slice(1) : formula;
  const toks = tokenize(body);
  if (!toks) return [];
  const refs = new Set<string>();
  for (const t of toks) {
    if (t.t === "ref") refs.add(`${t.a.sheet ?? currentSheet}!${addr(t.a.col, t.a.row)}`);
    if (t.t === "range") {
      const r1 = Math.min(t.a.row, t.b.row);
      const r2 = Math.max(t.a.row, t.b.row);
      const c1 = Math.min(t.a.col, t.b.col);
      const c2 = Math.max(t.a.col, t.b.col);
      for (let r = r1; r <= r2; r++)
        for (let c = c1; c <= c2; c++) refs.add(`${t.a.sheet ?? currentSheet}!${addr(c, r)}`);
    }
  }
  return [...refs];
}

/** node id = "SheetName!A1" */
export function buildDependencyGraph(wb: Workbook): Map<string, string[]> {
  const graph = new Map<string, string[]>();
  for (const sheet of wb.sheets) {
    for (const [key, cell] of Object.entries(sheet.cells)) {
      if (!cell.v.startsWith("=")) continue;
      graph.set(`${sheet.name}!${key}`, extractRefs(cell.v, sheet.name));
    }
  }
  return graph;
}

/** Topologically sorts the graph; returns null when a cycle exists. */
export function topoSort(graph: Map<string, string[]>): string[] | null {
  const state = new Map<string, 0 | 1 | 2>();
  const order: string[] = [];
  let cyclic = false;

  const visit = (n: string) => {
    const s = state.get(n);
    if (s === 1) {
      cyclic = true;
      return;
    }
    if (s === 2) return;
    state.set(n, 1);
    for (const dep of graph.get(n) ?? []) visit(dep);
    state.set(n, 2);
    order.push(n);
  };

  for (const n of graph.keys()) visit(n);
  return cyclic ? null : order;
}

/* ------------------------------------------------------------------ */
/* Reference shifting (copy / paste)                                   */
/* ------------------------------------------------------------------ */

const RE_REF_G = new RegExp(RE_REF.source.slice(1), "g");

export function shiftFormula(formula: string, dRow: number, dCol: number): string {
  if (!formula.startsWith("=")) return formula;
  const body = formula.slice(1);
  const shifted = body.replace(
    RE_REF_G,
    (full, sq1, id1, ca, col, ra, row, sq2, id2, cb, col2, rb, row2) => {
      const one = (colAbs: string, c: string, rowAbs: string, r: string) => {
        const ci = colAbs === "$" ? colToIndex(c) : colToIndex(c) + dCol;
        const ri = rowAbs === "$" ? parseInt(r, 10) : parseInt(r, 10) + dRow;
        if (ci < 0 || ri < 1) return "#REF!";
        return `${colAbs}${indexToCol(ci)}${rowAbs}${ri}`;
      };
      const prefix = sq1 ? `'${sq1}'!` : id1 ? `${id1}!` : "";
      const first = one(ca, col, ra, row);
      if (col2 === undefined) return prefix + first;
      const prefix2 = sq2 ? `'${sq2}'!` : id2 ? `${id2}!` : "";
      return `${prefix}${first}:${prefix2}${one(cb, col2, rb, row2)}`;
    },
  );
  return `=${shifted}`;
}

/* ------------------------------------------------------------------ */
/* Display formatting                                                  */
/* ------------------------------------------------------------------ */

export function formatValue(
  v: Value | undefined,
  fmt: CellFormat | undefined,
  raw: string,
): string {
  if (v === undefined) return raw;
  if (v.k === "err") return v.e;
  const numFmt = fmt?.numFmt ?? "general";
  if (v.k === "num" && numFmt !== "general") {
    const d = fmt?.decimals ?? (numFmt === "currency" ? 2 : numFmt === "percent" ? 1 : 2);
    if (numFmt === "percent") return `${(v.n * 100).toFixed(d)}%`;
    const s = v.n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
    return numFmt === "currency" ? `₦${s}` : s;
  }
  return valueToString(v);
}

export function isFormula(cell: Cell | undefined): boolean {
  return !!cell?.v.startsWith("=");
}
