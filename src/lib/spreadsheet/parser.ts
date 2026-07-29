// Minimal formula evaluator with cell references (e.g. A1, B2), +, -, *, /, parentheses, and numbers.
// Detects circular dependencies via a visited set passed by the evaluator.

export type CellMap = Record<string, string>; // raw values keyed by "A1" etc.

export const COLS = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));
export const ROWS = Array.from({ length: 100 }, (_, i) => i + 1);

export function cellId(col: number, row: number): string {
  return `${COLS[col]}${row + 1}`;
}

const CELL_REF_RE = /\b([A-Z])(\d{1,3})\b/g;

export function extractRefs(formula: string): string[] {
  const refs = new Set<string>();
  const body = formula.startsWith("=") ? formula.slice(1) : formula;
  for (const m of body.matchAll(CELL_REF_RE)) {
    refs.add(`${m[1]}${m[2]}`);
  }
  return [...refs];
}

/**
 * Evaluate a cell. Returns a string (either the computed value or an error token).
 */
export function evaluateCell(
  id: string,
  cells: CellMap,
  visiting: Set<string> = new Set(),
  memo: Map<string, string> = new Map(),
): string {
  if (memo.has(id)) return memo.get(id)!;
  const raw = cells[id];
  if (raw == null || raw === "") return "";

  if (!raw.startsWith("=")) {
    memo.set(id, raw);
    return raw;
  }

  if (visiting.has(id)) return "#CIRC";
  visiting.add(id);

  const body = raw.slice(1);
  // Replace cell refs with evaluated numeric values
  let replaced: string;
  let errored: string | null = null;
  try {
    replaced = body.replace(CELL_REF_RE, (_, col: string, row: string) => {
      const refId = `${col}${row}`;
      if (refId === id) {
        errored = "#CIRC";
        return "0";
      }
      const val = evaluateCell(refId, cells, visiting, memo);
      if (val === "#CIRC" || val === "#ERR") {
        errored = val;
        return "0";
      }
      if (val === "") return "0";
      const n = Number(val);
      if (Number.isNaN(n)) {
        // Treat as string — will likely make expression invalid; return quoted so eval fails safely
        return JSON.stringify(val);
      }
      return String(n);
    });
  } catch {
    visiting.delete(id);
    memo.set(id, "#ERR");
    return "#ERR";
  }

  visiting.delete(id);

  if (errored) {
    memo.set(id, errored);
    return errored;
  }

  // Only allow safe math characters
  if (!/^[-+*/().\d\s]*$/.test(replaced)) {
    memo.set(id, "#ERR");
    return "#ERR";
  }

  try {
    // eslint-disable-next-line no-new-func
    const result = Function(`"use strict"; return (${replaced || "0"});`)();
    if (typeof result === "number" && Number.isFinite(result)) {
      const out = String(result);
      memo.set(id, out);
      return out;
    }
    memo.set(id, "#ERR");
    return "#ERR";
  } catch {
    memo.set(id, "#ERR");
    return "#ERR";
  }
}

export function evaluateAll(cells: CellMap): Record<string, string> {
  const memo = new Map<string, string>();
  const out: Record<string, string> = {};
  for (const id of Object.keys(cells)) {
    out[id] = evaluateCell(id, cells, new Set(), memo);
  }
  return out;
}
