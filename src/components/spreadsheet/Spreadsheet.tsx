import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Grid, type Pos } from "./Grid";
import { SheetTabs } from "./SheetTabs";
import { Toolbar } from "./Toolbar";
import { AuditPanel } from "@/components/admin/AuditPanel";
import { UsersPanel } from "@/components/admin/UsersPanel";
import { useAuth } from "@/lib/auth/auth-store";
import { addr } from "@/lib/spreadsheet/engine";
import { useWorkbook } from "@/lib/spreadsheet/workbook-store";

export function Spreadsheet() {
  const {
    sheet,
    setCell,
    clearCells,
    copy,
    paste,
    undo,
    redo,
    deleteRow,
    mergeRange,
    unmergeRange,
    lastError,
    clearError,
  } = useWorkbook();
  const { currentUser, isAdmin, signOut } = useAuth();

  const [anchor, setAnchor] = useState<Pos>({ row: 2, col: 0 });
  const [focus, setFocus] = useState<Pos>({ row: 2, col: 0 });
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [barDraft, setBarDraft] = useState<string | null>(null);
  const [panel, setPanel] = useState<"none" | "audit" | "users">("none");

  const maxRow = sheet.rowCount + 1;
  const maxCol = sheet.columns.length - 1;
  const focusKey = addr(focus.col, focus.row);
  const focusRaw =
    focus.row === 1 ? sheet.columns[focus.col]?.label ?? "" : sheet.cells[focusKey]?.v ?? "";

  const selectedKeys = useMemo(() => {
    const keys: string[] = [];
    for (let r = Math.min(anchor.row, focus.row); r <= Math.max(anchor.row, focus.row); r++)
      for (let c = Math.min(anchor.col, focus.col); c <= Math.max(anchor.col, focus.col); c++)
        keys.push(addr(c, r));
    return keys;
  }, [anchor, focus]);

  const selRange = useMemo(
    () => ({
      r1: Math.min(anchor.row, focus.row),
      c1: Math.min(anchor.col, focus.col),
      r2: Math.max(anchor.row, focus.row),
      c2: Math.max(anchor.col, focus.col),
    }),
    [anchor, focus],
  );

  useEffect(() => {
    if (lastError) {
      const t = setTimeout(clearError, 4000);
      return () => clearTimeout(t);
    }
  }, [lastError, clearError]);

  // keep selection inside the current sheet when switching sheets
  useEffect(() => {
    setAnchor({ row: 2, col: 0 });
    setFocus({ row: 2, col: 0 });
    setEditing(null);
    setBarDraft(null);
  }, [sheet.id]);

  const select = useCallback((pos: Pos, extend: boolean) => {
    if (editing) {
      setCell(editing, draft);
      setEditing(null);
    }
    setFocus(pos);
    if (!extend) setAnchor(pos);
    setBarDraft(null);
  }, [editing, draft, setCell]);

  const startEdit = useCallback(
    (pos: Pos, initial?: string) => {
      const key = addr(pos.col, pos.row);
      const cellValue = pos.row === 1 ? sheet.columns[pos.col]?.label ?? "" : sheet.cells[key]?.v ?? "";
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
      if (!extend) setAnchor(next);
    },
    [focus, maxRow, maxCol, sheet.merges],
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
        copy({
          r1: Math.min(anchor.row, focus.row),
          r2: Math.max(anchor.row, focus.row),
          c1: Math.min(anchor.col, focus.col),
          c2: Math.max(anchor.col, focus.col),
        });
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
    [editing, anchor, focus, move, startEdit, clearCells, selectedKeys, copy, paste, undo, redo],
  );

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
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
        onDeleteRow={() => deleteRow(focus.row)}
        onMerge={() => mergeRange(selRange.r1, selRange.c1, selRange.r2, selRange.c2)}
        onUnmerge={() => unmergeRange(selRange.r1, selRange.c1, selRange.r2, selRange.c2)}
      />

      <div className="flex min-h-0 flex-1 flex-col outline-none" tabIndex={0} onKeyDown={onKeyDown}>
        <Grid
          anchor={anchor}
          focus={focus}
          editing={editing}
          draft={draft}
          onDraftChange={setDraft}
          onSelect={select}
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
        Arrows/Tab move · Enter or F2 edits · Esc cancels · Ctrl+C/V copies with relative refs · Ctrl+Z/Y undo &amp; redo ·
        Any cell does math: type 5*3 or A2+B2 · Admin: double-click a header to rename/format, select cells to Merge/Unmerge ·
        Cross-sheet: <code>=Summary!B2</code> or <code>='My Sheet'!B2</code>
      </footer>

      {lastError && (
        <div className="pointer-events-none fixed bottom-16 left-1/2 z-50 -translate-x-1/2 rounded-md bg-destructive px-4 py-2 text-sm text-destructive-foreground shadow-lg">
          {lastError}
        </div>
      )}
    </div>
  );
}
