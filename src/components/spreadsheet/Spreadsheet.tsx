import { useCallback, useEffect, useMemo, useState } from "react";
import { Grid, type Pos } from "./Grid";
import { SheetTabs } from "./SheetTabs";
import { Toolbar } from "./Toolbar";
import { AuditPanel } from "@/components/admin/AuditPanel";
import { UsersPanel } from "@/components/admin/UsersPanel";
import { useAuth } from "@/lib/auth/auth-store";
import { addr } from "@/lib/spreadsheet/engine";
import { useWorkbook } from "@/lib/spreadsheet/workbook-store";

export function Spreadsheet() {
  const { sheet, setCell, clearCells, copy, paste, undo, redo, deleteRow, lastError, clearError } =
    useWorkbook();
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
  const focusRaw = sheet.cells[focusKey]?.v ?? "";

  const selectedKeys = useMemo(() => {
    const keys: string[] = [];
    for (let r = Math.min(anchor.row, focus.row); r <= Math.max(anchor.row, focus.row); r++)
      for (let c = Math.min(anchor.col, focus.col); c <= Math.max(anchor.col, focus.col); c++)
        keys.push(addr(c, r));
    return keys;
  }, [anchor, focus]);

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
      setFocus(pos);
      setAnchor(pos);
      setEditing(key);
      setDraft(initial ?? sheet.cells[key]?.v ?? "");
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
      const next = {
        row: Math.min(maxRow, Math.max(2, focus.row + dr)),
        col: Math.min(maxCol, Math.max(0, focus.col + dc)),
      };
      setFocus(next);
      if (!extend) setAnchor(next);
    },
    [focus, maxRow, maxCol],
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
        formulaValue={barDraft ?? focusRaw}
        onFormulaChange={setBarDraft}
        onFormulaCommit={() => {
          if (barDraft !== null) setCell(focusKey, barDraft);
          setBarDraft(null);
        }}
        onFormulaCancel={() => setBarDraft(null)}
        onDeleteRow={() => deleteRow(focus.row)}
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
        <div className="max-h-64 overflow-auto border-t border-border bg-card">
          {panel === "audit" ? <AuditPanel /> : <UsersPanel />}
        </div>
      )}

      <SheetTabs />

      <footer className="border-t border-border bg-card px-3 py-1 text-xs text-muted-foreground">
        Arrows/Tab move · Enter or F2 edits · Esc cancels · Ctrl+C/V copies with relative refs · Ctrl+Z/Y undo &amp; redo ·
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
