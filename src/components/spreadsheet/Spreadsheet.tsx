import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Grid, type Pos } from "./Grid";
import { SheetTabs } from "./SheetTabs";
import { Toolbar } from "./Toolbar";
import { DateFilter } from "./DateFilter";
import { AuditPanel } from "@/components/admin/AuditPanel";
import { UsersPanel } from "@/components/admin/UsersPanel";
import { useAuth } from "@/lib/auth/auth-store";
import { addr, crossSheetRefs } from "@/lib/spreadsheet/engine";
import { sheetAvailableDates, sheetDayMode } from "@/lib/spreadsheet/date-filter";
import { useWorkbook, type CellRangeSel } from "@/lib/spreadsheet/workbook-store";
import {
  Save,
  Activity,
  BarChart3,
  Users,
  LogOut,
  Wifi,
  WifiOff,
  Loader2,
  HelpCircle,
  X,
  Keyboard,
  Calculator,
  Lightbulb,
  MousePointer2,
  Edit3,
  Shield,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export function Spreadsheet() {
  const {
    workbook,
    sheet,
    setActiveSheet,
    activeDate,
    setActiveSheetDate,
    renameWorkbook,
    setCell,
    clearCells,
    setFormat,
    copy,
    cut,
    paste,
    moveCells,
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
    saveSheet,
    isSaving,
    syncState,
    evaluated,
    serverDates,
  } = useWorkbook();
  const { currentUser, isAdmin, signOut } = useAuth();

  const [anchor, setAnchor] = useState<Pos>({ row: 2, col: 0 });
  const [focus, setFocus] = useState<Pos>({ row: 2, col: 0 });
  // Every selected key (anchor..focus rectangle + Ctrl-clicked cells)
  const [selSet, setSelSet] = useState<Set<string>>(() => new Set([addr(0, 2)]));
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [barDraft, setBarDraft] = useState<string | null>(null);
  const [panel, setPanel] = useState<"none" | "audit" | "users" | "help">("none");
  const [isMoving, setIsMoving] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [zoom, setZoom] = useState(1);
  const zoomStep = (d: number) =>
    setZoom((z) => Math.min(2, Math.max(0.5, Math.round((z + d) * 10) / 10)));
  const moveSourceRef = useRef<CellRangeSel | null>(null);
  const pendingJumpRef = useRef<{
    id: string;
    col: number;
    row: number;
    maxRow: number;
    maxCol: number;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const maxRow = sheet.rowCount + 1;
  const maxCol = sheet.columns.length - 1;
  const focusKey = addr(focus.col, focus.row);
  const focusColDef = sheet.columns[focus.col];
  const focusRaw =
    focus.row === 1
      ? (focusColDef?.header ?? focusColDef?.label ?? "")
      : focus.row === 2 && (sheet.headerRows ?? 1) === 2
        ? (focusColDef?.label ?? "")
        : (sheet.cells[focusKey]?.v ?? "");

  /** First resolvable cross-sheet reference in the focused cell, if any. */
  const jumpRef = useMemo(() => {
    for (const r of crossSheetRefs(focusRaw)) {
      const target = workbook.sheets.find((s) => s.name.toLowerCase() === r.sheet.toLowerCase());
      if (!target || target.id === sheet.id) continue;
      if (r.col >= target.columns.length) continue;
      if (r.row > (target.headerRows ?? 1) + target.rowCount) continue;
      return {
        sheet: r.sheet,
        col: r.col,
        row: r.row,
        id: target.id,
        maxRow: (target.headerRows ?? 1) + target.rowCount,
        maxCol: target.columns.length - 1,
      };
    }
    return null;
  }, [workbook, focusRaw, sheet.id]);

  const goToJump = useCallback(() => {
    if (!jumpRef) return;
    pendingJumpRef.current = {
      id: jumpRef.id,
      col: jumpRef.col,
      row: jumpRef.row,
      maxRow: jumpRef.maxRow,
      maxCol: jumpRef.maxCol,
    };
    setActiveSheet(jumpRef.id);
  }, [jumpRef, setActiveSheet]);

  /** Date filtering support for the current sheet: either a per-row DATE column,
   *  or a snapshot sheet whose header carries a single day's date. Dates saved
   *  only to the server's cells table (serverDates) are included too. */
  const { hasDateColumn, hasSnapshotDate, availableDates } = useMemo(() => {
    const values = evaluated[sheet.id] ?? {};
    const mode = sheetDayMode(sheet);
    const inSheet = sheetAvailableDates(sheet, values);
    return {
      hasDateColumn: mode !== "snapshot",
      hasSnapshotDate: mode === "snapshot",
      availableDates: [...new Set([...inSheet, ...serverDates])].sort(),
    };
  }, [evaluated, sheet, serverDates]);

  // Pick a default day for the sheet. `availableDates` is a fresh array on every
  // render, so depend on its *contents* (a string key) — depending on the array
  // identity re-ran this effect forever, and each run rebuilt the sheet view from
  // the stored copy, throwing away whatever the user had just typed.
  const availableDatesKey = availableDates.join(",");
  useEffect(() => {
    if (!hasDateColumn && !hasSnapshotDate) {
      if (activeDate) setActiveSheetDate(null);
      return;
    }
    if (activeDate) return;
    const dates = availableDatesKey ? availableDatesKey.split(",") : [];
    if (dates.length > 0) setActiveSheetDate(dates[dates.length - 1]);
    // No dates yet: leave the filter cleared instead of re-setting it to null.
  }, [sheet.id, hasDateColumn, hasSnapshotDate, availableDatesKey, activeDate, setActiveSheetDate]);

  const handleMove = useCallback(() => {
    if (isMoving) {
      // Cancel move
      setIsMoving(false);
      moveSourceRef.current = null;
    } else {
      // Start move - save current selection as source
      moveSourceRef.current = {
        r1: Math.min(anchor.row, focus.row),
        c1: Math.min(anchor.col, focus.col),
        r2: Math.max(anchor.row, focus.row),
        c2: Math.max(anchor.col, focus.col),
      };
      setIsMoving(true);
    }
  }, [isMoving, anchor, focus]);

  // Focus container when cells are selected so keyboard events work
  useEffect(() => {
    containerRef.current?.focus();
  }, [selSet]);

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
      const row = Math.min(j.row, j.maxRow);
      const col = Math.min(j.col, j.maxCol);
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
    // Intentionally runs only when the sheet changes: adding `sheet.headerRows`
    // would reset the selection every time the header count changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet.id]);

  const select = useCallback(
    (pos: Pos, extend: boolean, additive: boolean) => {
      // Handle move destination
      if (isMoving && moveSourceRef.current) {
        moveCells(moveSourceRef.current, pos, undefined);
        setIsMoving(false);
        moveSourceRef.current = null;
        containerRef.current?.focus();
        return;
      }

      if (editing) {
        setCell(editing, draft);
        setEditing(null);
      }
      setFocus(pos);
      if (extend) {
        const rect = rectKeys(anchor, pos);
        setSelSet(new Set(rect));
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
      // Ensure keyboard events work by focusing the container
      containerRef.current?.focus();
    },
    [isMoving, editing, draft, setCell, anchor, rectKeys, moveCells],
  );

  const startEdit = useCallback(
    (pos: Pos, initial?: string) => {
      const key = addr(pos.col, pos.row);
      const col = sheet.columns[pos.col];
      const cellValue =
        pos.row === 1
          ? (col?.header ?? col?.label ?? "")
          : pos.row === 2 && (sheet.headerRows ?? 1) === 2
            ? (col?.label ?? "")
            : (sheet.cells[key]?.v ?? "");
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
        (x) =>
          row >= x.r1 &&
          row <= x.r2 &&
          col >= x.c1 &&
          col <= x.c2 &&
          !(row === x.r1 && col === x.c1),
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
        setSelSet(new Set(rectKeys(anchor, next)));
      } else {
        setAnchor(next);
        setSelSet(new Set([addr(next.col, next.row)]));
      }
    },
    [focus, maxRow, maxCol, sheet.merges, anchor, rectKeys],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;

      // Handle arrow keys even when editing - commit and move
      if (editing) {
        const isArrow = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key);
        const isTab = e.key === "Tab";
        const isEnter = e.key === "Enter";
        const isEscape = e.key === "Escape";

        if (isArrow || isTab || isEnter || isEscape) {
          e.preventDefault();
          // Commit current edit first
          if (editing) {
            setCell(editing, draft);
            setEditing(null);
            setDraft("");
          }
          // Then navigate
          if (isArrow) {
            switch (e.key) {
              case "ArrowUp":
                move(-1, 0, false);
                break;
              case "ArrowDown":
                move(1, 0, false);
                break;
              case "ArrowLeft":
                move(0, -1, false);
                break;
              case "ArrowRight":
                move(0, 1, false);
                break;
            }
          } else if (isTab) {
            move(0, e.shiftKey ? -1 : 1, false);
          } else if (isEnter) {
            // Enter commits and moves down - focus container for arrow keys
            move(1, 0, false);
          } else if (isEscape) {
            setAnchor(focus);
            setSelSet(new Set([addr(focus.col, focus.row)]));
          }
          // Ensure focus returns to container for keyboard navigation
          containerRef.current?.focus();
          return;
        }
        // For other keys while editing, let the input handle them normally
        return;
      }

      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveSheet();
        return;
      }
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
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
      if (mod && e.key.toLowerCase() === "m") {
        e.preventDefault();
        if (isAdmin) {
          mergeRange(selRange.r1, selRange.c1, selRange.r2, selRange.c2);
        }
        return;
      }
      if (mod && e.key.toLowerCase() === "e") {
        e.preventDefault();
        if (isAdmin && selectedKeys.length) {
          setFormat(selectedKeys, { align: "center" });
        }
        return;
      }
      if (mod && e.key.toLowerCase() === "l") {
        e.preventDefault();
        if (isAdmin && selectedKeys.length) {
          setFormat(selectedKeys, { align: "left" });
        }
        return;
      }
      if (mod && e.key.toLowerCase() === "r") {
        e.preventDefault();
        if (isAdmin && selectedKeys.length) {
          setFormat(selectedKeys, { align: "right" });
        }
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
    [
      editing,
      anchor,
      focus,
      move,
      startEdit,
      clearCells,
      selectedKeys,
      copy,
      cut,
      paste,
      undo,
      redo,
      saveSheet,
      isAdmin,
      selRange,
      mergeRange,
      setFormat,
      setCell,
      draft,
    ],
  );
  return (
    <div
      className="flex h-screen w-full max-w-full flex-col overflow-hidden bg-background text-foreground"
      style={{ zoom }}
    >
      <header className="flex items-center justify-between border-b border-border bg-card px-3 py-2">
        <div className="flex items-baseline gap-2">
          <div className="flex items-center gap-2">
            <img src="/favicon.png" alt="nextTsarabaSheets" className="h-5 w-5 rounded" />
            {renaming ? (
              <input
                autoFocus
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={() => {
                  renameWorkbook(nameDraft || (workbook.name ?? "Tsaraba Workbook"));
                  setRenaming(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    renameWorkbook(nameDraft || (workbook.name ?? "Tsaraba Workbook"));
                    setRenaming(false);
                  } else if (e.key === "Escape") {
                    setRenaming(false);
                  }
                }}
                className="h-6 w-44 rounded border border-border bg-background px-1 text-sm font-semibold outline-none focus:ring-2 focus:ring-ring"
              />
            ) : (
              <button
                onClick={() => {
                  if (!isAdmin) return;
                  setNameDraft(workbook.name ?? "Tsaraba Workbook");
                  setRenaming(true);
                }}
                title={isAdmin ? "Click to rename workbook" : undefined}
                className="text-sm font-semibold"
              >
                {workbook.name ?? "Tsaraba Workbook"}
              </button>
            )}
          </div>
          <span className="text-xs text-muted-foreground">{sheet.name}</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <DateFilter
            value={activeDate}
            availableDates={availableDates}
            hasDateColumn={hasDateColumn || hasSnapshotDate}
            onChange={setActiveSheetDate}
          />
          {isAdmin && (
            <>
              <button
                onClick={() => setPanel(panel === "audit" ? "none" : "audit")}
                className="flex items-center gap-1 rounded border border-border px-2 py-1 hover:bg-accent"
              >
                <Activity className="h-4 w-4" />
                <span className="hidden sm:inline">Audit</span>
              </button>
              <Link
                to="/analytics"
                className="flex items-center gap-1 rounded border border-border px-2 py-1 hover:bg-accent"
              >
                <BarChart3 className="h-4 w-4" />
                <span className="hidden sm:inline">Analytics</span>
              </Link>
              <button
                onClick={() => setPanel(panel === "users" ? "none" : "users")}
                className="flex items-center gap-1 rounded border border-border px-2 py-1 hover:bg-accent"
              >
                <Users className="h-4 w-4" />
                <span className="hidden sm:inline">Users</span>
              </button>
              <button
                onClick={saveSheet}
                disabled={isSaving}
                className="flex items-center gap-1 rounded bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>{isSaving ? "Saving..." : "Save"}</span>
              </button>
              <span className="flex items-center gap-1 rounded border border-border px-2 py-1 text-xs">
                {syncState.status === "synced" && <Wifi className="h-3 w-3 text-green-500" />}
                {syncState.status === "syncing" && (
                  <Loader2 className="h-3 w-3 animate-spin text-yellow-500" />
                )}
                {syncState.status === "pending" && <WifiOff className="h-3 w-3 text-orange-500" />}
                {syncState.status === "offline" && <WifiOff className="h-3 w-3 text-gray-400" />}
                {syncState.status === "error" && <WifiOff className="h-3 w-3 text-red-500" />}
                {syncState.status === "synced" && "Synced"}
                {syncState.status === "syncing" && "Syncing..."}
                {syncState.status === "pending" && `${syncState.pendingChanges} pending`}
                {syncState.status === "offline" && "Offline"}
                {syncState.status === "error" && "Error"}
              </span>
              <div className="flex items-center gap-1 rounded border border-border px-1 py-0.5">
                <button
                  onClick={() => zoomStep(-0.1)}
                  title="Zoom out"
                  className="rounded p-0.5 hover:bg-accent"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setZoom(1)}
                  title="Reset zoom to 100%"
                  className="w-10 rounded px-1 text-center text-xs tabular-nums hover:bg-accent"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  onClick={() => zoomStep(0.1)}
                  title="Zoom in"
                  className="rounded p-0.5 hover:bg-accent"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
          {isAdmin && (
            <span className="flex items-center gap-1 rounded bg-muted px-2 py-1 text-muted-foreground">
              <span className="text-xs">{currentUser?.name}</span>
              <span className="text-[10px]">·</span>
              <span className="text-[10px]">Admin</span>
            </span>
          )}
          <button
            onClick={() => setPanel(panel === "help" ? "none" : "help")}
            className="flex items-center gap-1 rounded border border-border px-2 py-1 hover:bg-accent"
            title="Help & Tips"
          >
            <HelpCircle className="h-4 w-4" />
            <span className="hidden sm:inline">Help</span>
          </button>
          <button
            onClick={signOut}
            className="flex items-center gap-1 rounded border border-border px-2 py-1 hover:bg-accent"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Sign out</span>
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
        selectedRow={focus.row}
        selectedCol={focus.col}
        onDeleteRow={() => deleteRow(focus.row)}
        onDeleteColumn={() => deleteColumn(focus.col)}
        onMerge={() => mergeRange(selRange.r1, selRange.c1, selRange.r2, selRange.c2)}
        onUnmerge={() => unmergeRange(selRange.r1, selRange.c1, selRange.r2, selRange.c2)}
        onMove={handleMove}
        isMoving={isMoving}
      />

      <div
        ref={containerRef}
        className="flex min-h-0 flex-1 flex-col overflow-hidden outline-none"
        tabIndex={0}
        onKeyDown={onKeyDown}
      >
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
          filterDate={activeDate ?? undefined}
          isMoving={isMoving}
          onDragMove={(from, to) => {
            moveCells(
              {
                r1: Math.min(from.row, focus.row),
                c1: Math.min(from.col, focus.col),
                r2: Math.max(from.row, focus.row),
                c2: Math.max(from.col, focus.col),
              },
              to,
              undefined,
            );
            setIsMoving(false);
          }}
        />
      </div>

      {panel !== "none" && panel !== "help" && (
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
              ← Back to nextTsarabaSheets
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {panel === "audit" ? <AuditPanel /> : <UsersPanel />}
          </div>
        </div>
      )}

      {/* Help Dialog */}
      {panel === "help" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
          onClick={() => setPanel("none")}
        >
          <div
            className="mx-4 max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 flex items-center justify-between border-b border-border bg-card px-6 py-4">
              <h2 className="text-lg font-semibold">Help & Tips</h2>
              <button onClick={() => setPanel("none")} className="rounded p-1 hover:bg-accent">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-6 p-6">
              {/* Keyboard Shortcuts */}
              <section>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <Keyboard className="h-4 w-4" />
                  Keyboard Shortcuts
                </h3>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div className="space-y-2">
                    <p className="font-medium text-foreground">Navigation</p>
                    <div className="space-y-1 text-muted-foreground">
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Arrow keys</kbd>{" "}
                        Move between cells
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Tab</kbd> Move
                        right
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Shift+Tab</kbd>{" "}
                        Move left
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Enter</kbd> Move
                        down
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Shift+Arrow</kbd>{" "}
                        Extend selection
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Ctrl+Click</kbd>{" "}
                        Toggle cell selection
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="font-medium text-foreground">Editing</p>
                    <div className="space-y-1 text-muted-foreground">
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Enter</kbd> or{" "}
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">F2</kbd> Start
                        editing
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Esc</kbd> Cancel
                        editing
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Delete</kbd> Clear
                        cells
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Ctrl+C</kbd> Copy
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Ctrl+X</kbd> Cut
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Ctrl+V</kbd> Paste
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="font-medium text-foreground">History</p>
                    <div className="space-y-1 text-muted-foreground">
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Ctrl+Z</kbd> Undo
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Ctrl+Y</kbd> Redo
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Ctrl+S</kbd> Save
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="font-medium text-foreground">Admin Only</p>
                    <div className="space-y-1 text-muted-foreground">
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Ctrl+E</kbd>{" "}
                        Center align
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Ctrl+L</kbd> Left
                        align
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Ctrl+R</kbd> Right
                        align
                      </p>
                      <p>
                        <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono">Ctrl+M</kbd> Merge
                        cells
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              {/* Formulas */}
              <section>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <Calculator className="h-4 w-4" />
                  Supported Formulas
                </h3>
                <div className="space-y-2 text-xs text-muted-foreground">
                  <div className="rounded bg-muted p-3">
                    <p className="mb-1 font-mono font-medium text-foreground">=SUM(A1:A10)</p>
                    <p>Sums all values in the range A1 to A10</p>
                  </div>
                  <div className="rounded bg-muted p-3">
                    <p className="mb-1 font-mono font-medium text-foreground">=A1+B1</p>
                    <p>Adds the values of cells A1 and B1</p>
                  </div>
                  <div className="rounded bg-muted p-3">
                    <p className="mb-1 font-mono font-medium text-foreground">=A1*B1+C1</p>
                    <p>Multiplies A1 by B1, then adds C1</p>
                  </div>
                  <div className="rounded bg-muted p-3">
                    <p className="mb-1 font-mono font-medium text-foreground">=AVERAGE(B2:B20)</p>
                    <p>Calculates the average of values in B2 to B20</p>
                  </div>
                  <div className="rounded bg-muted p-3">
                    <p className="mb-1 font-mono font-medium text-foreground">='Other Sheet'!A1</p>
                    <p>References cell A1 from another sheet (use sheet name in quotes)</p>
                  </div>
                  <div className="rounded bg-muted p-3">
                    <p className="mb-1 font-mono font-medium text-foreground">
                      ={"=B{row}*C{row}"}
                    </p>
                    <p>
                      Formula column template - {"{row}"} is replaced with the current row number
                    </p>
                  </div>
                </div>
              </section>

              {/* Tips */}
              <section>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <Lightbulb className="h-4 w-4" />
                  Tips & Tricks
                </h3>
                <ul className="space-y-2 text-xs text-muted-foreground">
                  <li className="flex items-start gap-2">
                    <MousePointer2 className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>
                      <strong>Drag column edges</strong> to resize columns
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <MousePointer2 className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>
                      <strong>Double-click headers</strong> to rename them (admin only)
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Edit3 className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>
                      <strong>Arrow keys work while editing</strong> - press an arrow to commit and
                      move
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Shield className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>
                      <strong>Locked sheets</strong> prevent edits until an admin unlocks them
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Lightbulb className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>
                      <strong>Cross-sheet references</strong> - click the ↗ badge to jump to
                      referenced cells
                    </span>
                  </li>
                </ul>
              </section>
            </div>
          </div>
        </div>
      )}

      <SheetTabs />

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
