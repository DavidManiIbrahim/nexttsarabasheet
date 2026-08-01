import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Grid, type Pos } from "./Grid";
import { SheetTabs } from "./SheetTabs";
import { Toolbar } from "./Toolbar";
import { AuditPanel } from "@/components/admin/AuditPanel";
import { UsersPanel } from "@/components/admin/UsersPanel";
import { useAuth } from "@/lib/auth/auth-store";
import { addr, crossSheetRefs } from "@/lib/spreadsheet/engine";
import { useWorkbook } from "@/lib/spreadsheet/workbook-store";

export function Spreadsheet() {
  const {
    workbook,
    sheet,
    setActiveSheet,
    setCell,
    clearCells,
    copy,
    cut,
    paste,
    undo,
    redo,
    deleteRow,
    mergeRange,
    unmergeRange,
    deleteColumn,
    fill,
    lastError,
    notice,
    clearError,
  } = useWorkbook();
  const { currentUser, isAdmin, signOut } = useAuth();

  const [anchor, setAnchor] = useState<Pos>({ row: 2, col: 0 });
  const [focus, setFocus] = useState<Pos>({ row: 2, col: 0 });
  // Every selected key (anchor..focus rectangle + Ctrl-clicked cells)
  const [selSet, setSelSet] = useState<Set<string>>(() => new Set([addr(0, 2)]));
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [barDraft, setBarDraft] = useState<string | null>(null);
  const [panel, setPanel] = useState<"none" | "audit" | "users">("none");
  const pendingJumpRef = useRef<{ id: string; col: number; row: number } | null>(null);

  const maxRow = sheet.rowCount + 1;
  const maxCol = sheet.columns.length - 1;
  const focusKey = addr(focus.col, focus.row);
  const focusColDef = sheet.columns[focus.col];
  const focusRaw =
    focus.row === 1
      ? focusColDef?.header ?? focusColDef?.label ?? ""
      : focus.row === 2 && (sheet.headerRows ?? 1) === 2
        ? focusColDef?.label ?? ""
        : sheet.cells[focusKey]?.v ?? "";

  /** First resolvable cross-sheet reference in the focused cell, if any. */
  const jumpRef = useMemo(() => {
    for (const r of crossSheetRefs(focusRaw)) {
      const target = workbook.sheets.find((s) => s.name.toLowerCase() === r.sheet.toLowerCase());
      if (!target || target.id === sheet.id) continue;
      if (r.col >= target.columns.length) continue;
      if (r.row > (target.headerRows ?? 1) + target.rowCount) continue;
      return { sheet: r.sheet, col: r.col, row: r.row, id: target.id };
    }
    return null;
  }, [workbook, focusRaw]);

  const goToJump = useCallback(() => {
    if (!jumpRef) return;
    pendingJumpRef.current = { id: jumpRef.id, col: jumpRef.col, row: jumpRef.row };
    setActiveSheet(jumpRef.id);
  }, [jumpRef, setActiveSheet]);

  const selectedKeys = useMemo(() => [...selSet], [selSet]);

  const selRange = useMemo(
    () => ({
      r1: Math.min(anchor.row, focus.row),
      c1: Math.min(anchor.col, focus.col),
      r2: Math.max(anchor.row, focus.row),
      c2: Math.max(anchor.col, focus.col),
    }),
    [anchor, focus],
  );

  const rectKeys = useCallback((a: Pos, b: Pos): Set<string> => {
    const s = new Set<string>();
    for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r++)
      for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col); c++) s.add(addr(c, r));
    return s;
  }, []);

  useEffect(() => {
    if (lastError) {
      const t = setTimeout(clearError, 4000);
      return () => clearTimeout(t);
    }
  }, [lastError, clearError]);

  // keep selection inside the current sheet when switching sheets
  useEffect(() => {
    const j = pendingJumpRef.current;
    if (j && j.id === sheet.id) {
      pendingJumpRef.current = null;
      const target = workbook.sheets.find((s) => s.id === j.id);
      const row = target ? Math.min(j.row, (target.headerRows ?? 1) + target.rowCount) : j.row;
      const col = target ? Math.min(j.col, target.columns.length - 1) : j.col;
      setAnchor({ row, col });
      setFocus({ row, col });
      setSelSet(new Set([addr(col, row)]));
    } else {
      const startRow = (sheet.headerRows ?? 1) + 1;
      setAnchor({ row: startRow, col: 0 });
      setFocus({ row: startRow, col: 0 });
      setSelSet(new Set([addr(0, startRow)]));
    }
    setEditing(null);
    setBarDraft(null);
  }, [sheet.id]);

  const select = useCallback(
    (pos: Pos, extend: boolean, additive: boolean) => {
      if (editing) {
        setCell(editing, draft);
        setEditing(null);
      }
      setFocus(pos);
      if (extend) {
        const rect = rectKeys(anchor, pos);
        setSelSet((prev) => new Set([...prev, ...rect]));
      } else if (additive) {
        // Ctrl+click toggles a single cell on top of the current selection;
        // the anchor moves here so a following Ctrl+drag adds a rectangle from this cell.
        setAnchor(pos);
        const key = addr(pos.col, pos.row);
        setSelSet((prev) => {
          const next = new Set(prev);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          return next;
        });
      } else {
        setAnchor(pos);
        setSelSet(new Set([addr(pos.col, pos.row)]));
      }
      setBarDraft(null);
    },
    [editing, draft, setCell, anchor, rectKeys],
  );

  const startEdit = useCallback(
    (pos: Pos, initial?: string) => {
      const key = addr(pos.col, pos.row);
      const col = sheet.columns[pos.col];
      const cellValue =
        pos.row === 1
          ? col?.header ?? col?.label ?? ""
          : pos.row === 2 && (sheet.headerRows ?? 1) === 2
            ? col?.label ?? ""
            : sheet.cells[key]?.v ?? "";
      setFocus(pos);
      setAnchor(pos);
      setEditing(key);
      setDraft(initial ?? cellValue);
    },
    [sheet],
  );

  const commit = useCallback(() => {
    if (!editing) return;
    setCell(editing, draft);
    setEditing(null);
    setDraft("");
  }, [editing, draft, setCell]);

  const move = useCallback(
    (dr: number, dc: number, extend: boolean) => {
      let row = Math.min(maxRow, Math.max(1, focus.row + dr));
      let col = Math.min(maxCol, Math.max(0, focus.col + dc));
      // jump past merged ranges instead of landing on a covered (hidden) cell
      const m = (sheet.merges ?? []).find(
        (x) => row >= x.r1 && row <= x.r2 && col >= x.c1 && col <= x.c2 && !(row === x.r1 && col === x.c1),
      );
      if (m) {
        if (dc > 0) col = Math.min(maxCol, m.c2 + 1);
        else if (dc < 0) col = Math.max(0, m.c1 - 1);
        if (dr > 0) row = Math.min(maxRow, m.r2 + 1);
        else if (dr < 0) row = Math.max(1, m.r1 - 1);
      }
      const next = { row, col };
      setFocus(next);
      if (extend) {
        const rect = rectKeys(anchor, next);
        setSelSet((prev) => new Set([...prev, ...rect]));
      } else {
        setAnchor(next);
        setSelSet(new Set([addr(next.col, next.row)]));
      }
    },
    [focus, maxRow, maxCol, sheet.merges, anchor, rectKeys],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (editing) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.key.toLowerCase() === "c") {
        e.preventDefault();
        copy(
          {
            r1: Math.min(anchor.row, focus.row),
            r2: Math.max(anchor.row, focus.row),
            c1: Math.min(anchor.col, focus.col),
            c2: Math.max(anchor.col, focus.col),
          },
          selectedKeys.length ? new Set(selectedKeys) : undefined,
        );
        return;
      }
      if (mod && e.key.toLowerCase() === "x") {
        e.preventDefault();
        cut(
          {
            r1: Math.min(anchor.row, focus.row),
            r2: Math.max(anchor.row, focus.row),
            c1: Math.min(anchor.col, focus.col),
            c2: Math.max(anchor.col, focus.col),
          },
          selectedKeys.length ? new Set(selectedKeys) : undefined,
        );
        return;
      }
      if (mod && e.key.toLowerCase() === "v") {
        e.preventDefault();
        paste(focus);
        return;
      }
      switch (e.key) {
        case "ArrowUp":
          e.preventDefault();
          move(-1, 0, e.shiftKey);
          return;
        case "ArrowDown":
          e.preventDefault();
          move(1, 0, e.shiftKey);
          return;
        case "ArrowLeft":
          e.preventDefault();
          move(0, -1, e.shiftKey);
          return;
        case "ArrowRight":
          e.preventDefault();
          move(0, 1, e.shiftKey);
          return;
        case "Enter":
          e.preventDefault();
          startEdit(focus);
          return;
        case "F2":
          e.preventDefault();
          startEdit(focus);
          return;
        case "Tab":
          e.preventDefault();
          move(0, e.shiftKey ? -1 : 1, false);
          return;
        case "Escape":
          e.preventDefault();
          setAnchor(focus);
          setSelSet(new Set([addr(focus.col, focus.row)]));
          return;
        case "Delete":
        case "Backspace":
          e.preventDefault();
          clearCells(selectedKeys);
          return;
        default:
          if (e.key.length === 1 && !mod && !e.altKey) {
            e.preventDefault();
            startEdit(focus, e.key);
          }
      }
    },
    [editing, anchor, focus, move, startEdit, clearCells, selectedKeys, copy, cut, paste, undo, redo],
  );
  return (
    <div className="flex h-screen w-full max-w-full flex-col overflow-hidden bg-background text-foreground">
      <header className="flex items-center justify-between border-b border-border bg-card px-3 py-2">
        <div className="flex items-baseline gap-2">
          <h1 className="text-sm font-semibold">Sheets</h1>
          <span className="text-xs text-muted-foreground">{sheet.name}</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={() => setPanel(panel === "audit" ? "none" : "audit")}
            className="rounded border border-border px-2 py-1 hover:bg-accent"
          >
            Audit log
          </button>
          <Link
            to="/analytics"
            className="rounded border border-border px-2 py-1 hover:bg-accent"
          >
            Analytics
          </Link>
          {isAdmin && (
            <button
              onClick={() => setPanel(panel === "users" ? "none" : "users")}
              className="rounded border border-border px-2 py-1 hover:bg-accent"
            >
              Users
            </button>
          )}
          <span className="rounded bg-muted px-2 py-1 text-muted-foreground">
            {currentUser?.name} · {isAdmin ? "Admin" : "Standard user"}
          </span>
          <button onClick={signOut} className="rounded border border-border px-2 py-1 hover:bg-accent">
            Sign out
          </button>
        </div>
      </header>

      <Toolbar
        selectedLabel={focusKey}
        selectedKeys={selectedKeys}
        selRange={selRange}
        formulaValue={barDraft ?? focusRaw}
        onFormulaChange={setBarDraft}
        onFormulaCommit={() => {
          if (barDraft !== null) setCell(focusKey, barDraft);
          setBarDraft(null);
        }}
        onFormulaCancel={() => setBarDraft(null)}
        selectedCol={focus.col}
        onDeleteRow={() => deleteRow(focus.row)}
        onDeleteColumn={() => deleteColumn(focus.col)}
        onMerge={() => mergeRange(selRange.r1, selRange.c1, selRange.r2, selRange.c2)}
        onUnmerge={() => unmergeRange(selRange.r1, selRange.c1, selRange.r2, selRange.c2)}
      />

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden outline-none" tabIndex={0} onKeyDown={onKeyDown}>
        <Grid
          anchor={anchor}
          focus={focus}
          selectedKeys={selSet}
          selRange={selRange}
          editing={editing}
          draft={draft}
          jumpRef={jumpRef}
          onJump={goToJump}
          onDraftChange={setDraft}
          onSelect={select}
          onFill={(to) => fill(selRange, to)}
          onStartEdit={(p) => startEdit(p)}
          onCommit={commit}
          onCancel={() => {
            setEditing(null);
            setDraft("");
          }}
        />
      </div>

      {panel !== "none" && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-background"
          onKeyDown={(e) => {
            if (e.key === "Escape") setPanel("none");
          }}
        >
          <div className="flex items-center justify-between border-b border-border bg-card px-4 py-2">
            <h2 className="text-sm font-semibold">{panel === "audit" ? "Audit log" : "Users"}</h2>
            <button
              onClick={() => setPanel("none")}
              className="rounded border border-border px-2 py-1 text-xs hover:bg-accent"
            >
              ← Back to Sheets
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {panel === "audit" ? <AuditPanel /> : <UsersPanel />}
          </div>
        </div>
      )}

      <SheetTabs />

      <footer className="border-t border-border bg-card px-3 py-1 text-xs text-muted-foreground">
        Arrows/Tab move · Shift+click or drag extends selection · Ctrl+click toggles cells · Enter or F2 edits · Esc cancels · Ctrl+C/X/V copy, cut &amp; paste as-is · Ctrl+Z/Y undo &amp; redo ·
        Drag the blue fill handle to copy values or formulas as-is · Any cell does math: type 5*3 or A2+B2 ·
        Admin: double-click a header to rename/format, select cells to Merge/Unmerge ·
        Cross-sheet: <code>=Summary!B2</code> or <code>='My Sheet'!B2</code> ·
        Click the ↗ on a linked cell to jump to its sheet
      </footer>

      {notice && (
        <div className="pointer-events-none fixed bottom-10 left-1/2 z-50 -translate-x-1/2 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground shadow-lg">
          {notice}
        </div>
      )}
      {lastError && (
        <div className="pointer-events-none fixed bottom-16 left-1/2 z-50 -translate-x-1/2 rounded-md bg-destructive px-4 py-2 text-sm text-destructive-foreground shadow-lg">
          {lastError}
        </div>
      )}
    </div>
  );
}
