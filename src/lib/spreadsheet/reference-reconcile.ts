import { parseAddr } from "./engine";
import type { Sheet } from "./types";

/**
 * Reference-template sheets were persisted in an older layout where the row-2
 * sub-column labels lived as literal cells on row 3 (or rows 4-5) while the
 * column definitions carried no labels at all — so the two-tier header never
 * rendered. Move those labels back into the column definitions and drop the
 * now-redundant cells. Sheets that already carry labels, whose reference
 * prototype has no labels, or that keep a multi-row legacy header (labels on
 * rows 4-5) are left untouched.
 */
export function reconcileReferenceHeaders(s: Sheet, prototype?: Sheet): void {
  if (!prototype) return;
  const protoLabels = prototype.columns.map((c) => c.label ?? "");
  if (!protoLabels.some((l) => l.trim())) return;
  if (s.columns.some((c) => c.label && c.label.trim())) return;
  const cells = Object.entries(s.cells);
  const hasStringRow = (r: number) =>
    cells.some(([k, c]) => {
      const a = parseAddr(k);
      return a && a.row === r && typeof c.v === "string" && c.v.trim() !== "";
    });
  // A two-level legacy header (labels on rows 4-5, none on row 3) can't be
  // flattened into the 2-row header without shifting data — leave it alone.
  if (!hasStringRow(3) && (hasStringRow(4) || hasStringRow(5))) return;
  const deleted = new Set<string>();
  s.columns = s.columns.map((c, i) => {
    const pl = protoLabels[i] ?? "";
    if (!pl.trim()) return c;
    const exact = cells.find(([k, cell]) => {
      const a = parseAddr(k);
      return a && a.col === i && a.row === 3 && cell.v === pl;
    });
    if (exact) {
      deleted.add(exact[0]);
      return { ...c, label: pl };
    }
    const at3 = cells.find(([k, cell]) => {
      const a = parseAddr(k);
      return a && a.col === i && a.row === 3 && typeof cell.v === "string" && cell.v.trim() !== "";
    });
    if (at3) {
      deleted.add(at3[0]);
      return { ...c, label: at3[1].v };
    }
    return { ...c, label: pl };
  });
  for (const key of deleted) delete s.cells[key];
  const have = new Set(s.merges.map((m) => `${m.r1}:${m.c1}:${m.r2}:${m.c2}`));
  for (const m of prototype.merges ?? []) {
    if (m.r1 > 2) continue;
    const key = `${m.r1}:${m.c1}:${m.r2}:${m.c2}`;
    if (!have.has(key)) s.merges.push({ ...m });
  }
}
