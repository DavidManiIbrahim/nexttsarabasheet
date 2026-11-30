import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addr, formatValue, indexToCol, parseAddr } from "@/lib/spreadsheet/engine";
import { useAuth } from "@/lib/auth/auth-store";
import { useWorkbook, type CellRangeSel } from "@/lib/spreadsheet/workbook-store";
import type { ColumnDef } from "@/lib/spreadsheet/types";
import { rowVisibleOnDay } from "@/lib/spreadsheet/date-filter";

export type Pos = { row: number; col: number };

type JumpRef = { sheet: string; col: number; row: number } | null;

type Props = {
  anchor: Pos;
  focus: Pos;
  selectedKeys: Set<string>;
  selRange: CellRangeSel;
  editing: string | null;
  draft: string;
  jumpRef: JumpRef;
  onJump: () => void;
  onDraftChange: (v: string) => void;
  onSelect: (pos: Pos, extend: boolean, additive: boolean) => void;
  onFill: (to: Pos) => void;
  onStartEdit: (pos: Pos) => void;
  onCommit: () => void;
  onCancel: () => void;
  /** When set, only data rows whose date matches this day ("YYYY-MM-DD") are shown. */
  filterDate?: string;
  /** Drag and drop move */
  isMoving?: boolean;
  onDragMove?: (from: Pos, to: Pos) => void;
};

export function Grid({
  anchor,
  focus,
  selectedKeys,
  selRange,
  editing,
  draft,
  jumpRef,
  onJump,
  onDraftChange,
  onSelect,
  onFill,
  onStartEdit,
  onCommit,
  onCancel,
  filterDate,
  isMoving = false,
  onDragMove,
}: Props) {
  const { sheet, evaluated, setColumnWidth } = useWorkbook();
  const { isAdmin } = useAuth();
  const values = useMemo(() => evaluated[sheet.id] ?? {}, [evaluated, sheet.id]);
  const merges = useMemo(() => sheet.merges ?? [], [sheet.merges]);

  const containerRef = useRef<HTMLDivElement>(null);
  const cornerRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<string | null>(null);
  const dragMoveStartRef = useRef<Pos | null>(null);
  const [fillPos, setFillPos] = useState<{ left: number; top: number } | null>(null);
  const [resizingCol, setResizingCol] = useState<number | null>(null);
  const [resizeStartX, setResizeStartX] = useState<number>(0);
  const [resizeStartWidth, setResizeStartWidth] = useState<number>(0);
  const [dragOverCell, setDragOverCell] = useState<Pos | null>(null);

  const mergeAt = useCallback(
    (row: number, col: number) =>
      merges.find((m) => row >= m.r1 && row <= m.r2 && col >= m.c1 && col <= m.c2),
    [merges],
  );

  const r1 = selRange.r1;
  const r2 = selRange.r2;
  const c1 = selRange.c1;
  const c2 = selRange.c2;
  const rectArea = (r2 - r1 + 1) * (c2 - c1 + 1);
  const fillEnabled = selectedKeys.size === rectArea;
  const cornerKey = (() => {
    const m = mergeAt(r2, c2);
    return m ? addr(m.c1, m.r1) : addr(c2, r2);
  })();

  const rows = useMemo(() => {
    const all = Array.from(
      { length: sheet.rowCount },
      (_, i) => i + (sheet.headerRows === 2 ? 3 : 2),
    );
    if (!filterDate) return all;
    return all.filter((r) => rowVisibleOnDay(sheet, values, r, filterDate));
  }, [sheet, values, filterDate]);

  const positionHandle = useCallback(() => {
    const c = cornerRef.current;
    const box = containerRef.current;
    if (!c || !box) {
      setFillPos(null);
      return;
    }
    const cr = c.getBoundingClientRect();
    const br = box.getBoundingClientRect();
    setFillPos({
      left: cr.right - br.left + box.scrollLeft - 6,
      top: cr.bottom - br.top + box.scrollTop - 6,
    });
  }, []);

  useEffect(() => {
    positionHandle();
    const box = containerRef.current;
    if (!box) return;
    box.addEventListener("scroll", positionHandle);
    window.addEventListener("resize", positionHandle);
    return () => {
      box.removeEventListener("scroll", positionHandle);
      window.removeEventListener("resize", positionHandle);
    };
  }, [positionHandle, anchor, focus, selRange]);

  const mouseDownRef = useRef(false);
  useEffect(() => {
    const onDown = () => (mouseDownRef.current = true);
    const onUp = () => (mouseDownRef.current = false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  useEffect(() => {
    if (mouseDownRef.current) return;
    const box = containerRef.current;
    if (!box) return;
    const key = addr(focus.col, focus.row);
    const el = box.querySelector<HTMLElement>(`[data-key="${key}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [focus]);

  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const fillRef = useRef(onFill);
  fillRef.current = onFill;

  // Ctrl+click toggles a cell, Shift+click extends the rectangle, plain click selects one cell.
  // Holding Ctrl/Shift while dragging keeps extending the current selection.
  const handleCellMouseDown = useCallback(
    (e: React.MouseEvent, pos: Pos) => {
      const additive = e.ctrlKey || e.metaKey;

      // Handle drag and drop move
      if (isMoving && onDragMove) {
        dragMoveStartRef.current = pos;
        const onDragOver = (ev: MouseEvent) => {
          const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
          const key = el?.closest("td")?.getAttribute("data-key");
          if (key) {
            const p = parseAddr(key);
            if (p) setDragOverCell(p);
          }
        };
        const onStop = (ev: MouseEvent) => {
          const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
          const key = el?.closest("td")?.getAttribute("data-key");
          if (key && dragMoveStartRef.current) {
            const p = parseAddr(key);
            if (
              p &&
              (p.row !== dragMoveStartRef.current.row || p.col !== dragMoveStartRef.current.col)
            ) {
              onDragMove(dragMoveStartRef.current, p);
            }
          }
          dragMoveStartRef.current = null;
          setDragOverCell(null);
          document.removeEventListener("mousemove", onDragOver);
          document.removeEventListener("mouseup", onStop);
        };
        document.addEventListener("mousemove", onDragOver);
        document.addEventListener("mouseup", onStop);
        return;
      }

      onSelect(pos, e.shiftKey, additive);
      if (e.button !== 0) return;
      dragRef.current = "";
      const onMove = (ev: MouseEvent) => {
        const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
        const key = el?.closest("td")?.getAttribute("data-key");
        if (!key || key === dragRef.current) return;
        dragRef.current = key;
        const p = parseAddr(key);
        if (p) selectRef.current(p, true, additive);
      };
      const stop = () => {
        dragRef.current = null;
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", stop);
      };
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", stop);
    },
    [onSelect, isMoving, onDragMove],
  );

  // Drag the fill handle to copy the selection across rows/columns.
  const handleFillStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const onMove = (ev: MouseEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const key = el?.closest("td")?.getAttribute("data-key");
      if (!key) return;
      const p = parseAddr(key);
      if (p) fillRef.current(p);
    };
    const stop = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", stop);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", stop);
  }, []);

  const cornerCellRef = useCallback(
    (el: HTMLElement | null) => {
      cornerRef.current = el;
      positionHandle();
    },
    [positionHandle],
  );

  const headerRows = sheet.headerRows ?? 1;

  // Handle column resize start
  const handleColResizeStart = useCallback(
    (e: React.MouseEvent, col: number) => {
      e.preventDefault();
      e.stopPropagation();
      setResizingCol(col);
      setResizeStartX(e.clientX);
      setResizeStartWidth(sheet.columns[col].width ?? 72);
    },
    [sheet],
  );

  // Handle column resize move
  useEffect(() => {
    if (resizingCol === null) return;
    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientX - resizeStartX;
      const newWidth = resizeStartWidth + delta;
      setColumnWidth(resizingCol, newWidth);
    };
    const stop = () => {
      setResizingCol(null);
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", stop);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", stop);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", stop);
    };
  }, [resizingCol, resizeStartX, resizeStartWidth, setColumnWidth]);

  // Natural column widths: longest text in the header rows or data cells decides
  // each column's width (capped so wide content scrolls instead of overflowing).
  const colWidths = useMemo(() => {
    const MIN_COL_W = 72;
    const MAX_COL_W = 260;
    const CHAR_W = 8;
    const PAD = 22;
    const startRow = headerRows + 1;
    const longest = sheet.columns.map((_, ci) => indexToCol(ci).length);
    const bump = (a: number, b: number, per: number) => {
      for (let c = a; c <= b; c++) longest[c] = Math.max(longest[c], per);
    };
    for (let hr = 1; hr <= headerRows; hr++) {
      for (let ci = 0; ci < sheet.columns.length; ci++) {
        const m = mergeAt(hr, ci);
        if (m && (m.r1 !== hr || m.c1 !== ci)) continue;
        const a = m ? m.c1 : ci;
        const b = m ? m.c2 : ci;
        const col = sheet.columns[a];
        const text = hr === 1 ? (col.header ?? col.label ?? "") : (col.label ?? "");
        bump(a, b, Math.max(1, Math.ceil(text.length / (b - a + 1))));
      }
    }
    for (let ci = 0; ci < sheet.columns.length; ci++) {
      for (let r = startRow; r <= startRow + sheet.rowCount; r++) {
        const m = mergeAt(r, ci);
        if (m && (m.r1 !== r || m.c1 !== ci)) continue;
        const a = m ? m.c1 : ci;
        const b = m ? m.c2 : ci;
        const cell = sheet.cells[addr(a, r)];
        if (!cell) continue;
        const disp = formatValue(values[addr(a, r)], cell.f, cell.v ?? "");
        const s = typeof disp === "string" ? disp : String(disp ?? "");
        bump(a, b, Math.max(1, Math.ceil(s.length / (b - a + 1))));
      }
    }
    return sheet.columns.map(
      (col, ci) =>
        col.width ?? Math.min(MAX_COL_W, Math.max(MIN_COL_W, longest[ci] * CHAR_W + PAD)),
    );
  }, [sheet, values, headerRows, mergeAt]);

  const jumpBadge = useCallback(() => {
    if (!jumpRef) return null;
    return (
      <button
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onJump();
        }}
        title={`Go to ${jumpRef.sheet}!${indexToCol(jumpRef.col)}${jumpRef.row}`}
        className="absolute right-0 top-0 z-10 flex h-4 w-4 items-center justify-center rounded-bl bg-primary text-[10px] leading-none text-primary-foreground hover:bg-primary/80"
      >
        ↗
      </button>
    );
  }, [jumpRef, onJump]);

  const renderHeaderTh = useCallback(
    (
      row: number,
      ci: number,
      span: { colSpan?: number; rowSpan?: number },
      label: string,
      col: ColumnDef,
    ) => {
      const key = addr(ci, row);
      const inSel = selectedKeys.has(key);
      const isCursor = focus.row === row && focus.col === ci;
      const isEditing = editing === key;
      const align = col.f?.align ?? "left";
      return (
        <th
          key={key}
          data-key={key}
          colSpan={span.colSpan}
          rowSpan={span.rowSpan}
          onMouseDown={(e) => handleCellMouseDown(e, { row, col: ci })}
          onDoubleClick={() => onStartEdit({ row, col: ci })}
          title={
            isAdmin
              ? "Header — double-click to rename (admin)"
              : `Coded header — locked (${col.type})`
          }
          style={{
            textAlign: align,
            ...(col.f?.color ? { color: col.f.color } : {}),
            ...(col.f?.bg ? { backgroundColor: col.f.bg } : {}),
            ...(col.f?.fontFamily ? { fontFamily: col.f.fontFamily } : {}),
            ...(col.f?.fontSize ? { fontSize: col.f.fontSize } : {}),
          }}
          className={
            "h-8 border-b border-r border-border bg-background px-2 text-xs text-foreground " +
            (col.f?.bold ? "font-bold " : "font-semibold ") +
            (col.f?.italic ? "italic " : "") +
            (inSel ? "cell-selected " : "") +
            (isCursor ? "outline outline-2 -outline-offset-2 outline-ring " : "")
          }
        >
          {isEditing ? (
            <input
              autoFocus
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              onBlur={onCommit}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") onCommit();
                else if (e.key === "Escape") onCancel();
                else if (e.key === "Tab") {
                  e.preventDefault();
                  onCommit();
                } else if (e.key === "Delete") {
                  e.preventDefault();
                  onDraftChange("");
                }
              }}
              className="h-full w-full bg-background font-mono text-xs outline-none"
            />
          ) : (
            <span className="block truncate">
              {label}
              {col.type === "formula" && <span className="ml-1 opacity-60">ƒ</span>}
              {!isAdmin && <span className="ml-1 opacity-40">🔒</span>}
            </span>
          )}
        </th>
      );
    },
    [
      selectedKeys,
      focus,
      editing,
      draft,
      isAdmin,
      handleCellMouseDown,
      onStartEdit,
      onDraftChange,
      onCommit,
      onCancel,
    ],
  );

  return (
    <div ref={containerRef} className="relative flex-1 overflow-auto">
      <table className="table-fixed border-collapse text-sm">
        <colgroup>
          <col style={{ width: 48 }} />
          {sheet.columns.map((_, ci) => (
            <col key={ci} style={{ width: colWidths[ci] }} />
          ))}
        </colgroup>
        <thead className="sticky top-0 z-20">
          <tr>
            <th className="sticky left-0 z-30 h-8 w-12 border-b border-r border-border bg-muted" />
            {sheet.columns.map((_col, ci) => (
              <th
                key={ci}
                className="relative h-8 border-b border-r border-border bg-muted px-2 text-center text-xs font-medium text-muted-foreground"
              >
                {indexToCol(ci)}
                {isAdmin && (
                  <div
                    onMouseDown={(e) => handleColResizeStart(e, ci)}
                    className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-primary/50"
                    title="Drag to resize column"
                  />
                )}
              </th>
            ))}
          </tr>
          {(() => {
            // Two-tier sheets (headerRows === 2) render TWO header rows: row 1 is
            // the merged group/title header (col.header), row 2 the sub-column
            // labels (col.label). Sheets without real row-2 labels keep a single
            // header row so placeholder labels ("1") or blank rows never show.
            const hasRow2 =
              headerRows === 2 &&
              (sheet.columns.some(
                (c) => c.label && c.label.trim() && !/^\d+(\.\d+)?$/.test(c.label.trim()),
              ) ||
                merges.some((m) => m.r1 === 2));
            const headerRowsToRender = hasRow2 ? [1, 2] : [1];
            return headerRowsToRender.map((hr) => {
              // Row 1 is the group/title header only; the label is the row-2
              // sub-column, so never fall back to it here (avoids duplicating
              // labels like S/N in both header rows).
              const textOf = (col: ColumnDef) =>
                hr === 1
                  ? hasRow2
                    ? (col.header ?? "")
                    : (col.header ?? col.label ?? "")
                  : (col.label ?? "");
              const rowMerge = (ci: number) =>
                merges.find((m) => m.r1 === hr && m.c1 <= ci && ci <= m.c2);
              return (
                <tr key={`hr-${hr}`}>
                  <th className="sticky left-0 z-30 h-8 w-12 border-b border-r border-border bg-muted text-center text-xs text-muted-foreground">
                    {hr}
                  </th>
                  {sheet.columns.map((_, ci) => {
                    const m = rowMerge(ci);
                    if (m) {
                      if (m.c1 !== ci) return null;
                      const col = sheet.columns[m.c1];
                      return renderHeaderTh(
                        hr,
                        m.c1,
                        { colSpan: m.c2 - m.c1 + 1, rowSpan: 1 },
                        textOf(col),
                        col,
                      );
                    }
                    const col = sheet.columns[ci];
                    return renderHeaderTh(hr, ci, {}, textOf(col), col);
                  })}
                </tr>
              );
            });
          })()}
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row}>
              <th className="sticky left-0 z-10 h-8 w-12 border-b border-r border-border bg-muted text-center text-xs font-medium text-muted-foreground">
                {row}
              </th>
              {sheet.columns.map((_, ci) => {
                const m = mergeAt(row, ci);
                if (m) {
                  if (m.r1 !== row || m.c1 !== ci) return null;
                  const col = sheet.columns[m.c1];
                  const key = addr(m.c1, m.r1);
                  const cell = sheet.cells[key];
                  const inSel = selectedKeys.has(key);
                  const isCursor = focus.row === m.r1 && focus.col === m.c1;
                  const isEditing = editing === key;
                  const v = values[key];
                  const display = isEditing ? draft : formatValue(v, cell?.f, cell?.v ?? "");
                  const isErr = typeof display === "string" && display.startsWith("#");
                  const align =
                    cell?.f?.align ??
                    (v?.k === "num" ||
                    col.type === "number" ||
                    col.type === "currency" ||
                    col.type === "formula"
                      ? "right"
                      : "left");
                  return (
                    <td
                      key={key}
                      data-key={key}
                      colSpan={m.c2 - m.c1 + 1}
                      rowSpan={m.r2 - m.r1 + 1}
                      ref={key === cornerKey ? cornerCellRef : undefined}
                      onMouseDown={(e) => handleCellMouseDown(e, { row: m.r1, col: m.c1 })}
                      onDoubleClick={() => onStartEdit({ row: m.r1, col: m.c1 })}
                      style={{
                        textAlign: align,
                        ...(cell?.f?.color ? { color: cell.f.color } : {}),
                        ...(cell?.f?.bg ? { backgroundColor: cell.f.bg } : {}),
                        ...(cell?.f?.fontFamily ? { fontFamily: cell.f.fontFamily } : {}),
                        ...(cell?.f?.fontSize ? { fontSize: cell.f.fontSize } : {}),
                        ...(cell?.f?.border?.top ? { borderTop: cell.f.border.top } : {}),
                        ...(cell?.f?.border?.right ? { borderRight: cell.f.border.right } : {}),
                        ...(cell?.f?.border?.bottom ? { borderBottom: cell.f.border.bottom } : {}),
                        ...(cell?.f?.border?.left ? { borderLeft: cell.f.border.left } : {}),
                      }}
                      className={
                        "h-8 " +
                        (cell?.f?.wrap ? "whitespace-normal break-words " : "truncate ") +
                        "border-b border-r border-border px-2 " +
                        (inSel ? "cell-selected " : "") +
                        (isCursor ? "outline outline-2 -outline-offset-2 outline-ring " : "") +
                        (isCursor && jumpRef ? "relative " : "") +
                        (cell?.f?.bold ? "font-semibold " : "") +
                        (cell?.f?.italic ? "italic " : "") +
                        (isErr ? "text-destructive " : "") +
                        (col.type === "formula" && !cell?.f?.bg ? "bg-muted/40 " : "") +
                        (isMoving && dragOverCell?.row === row && dragOverCell?.col === ci
                          ? "bg-primary/20 ring-2 ring-primary "
                          : "")
                      }
                    >
                      {isEditing ? (
                        <input
                          autoFocus
                          value={draft}
                          onChange={(e) => onDraftChange(e.target.value)}
                          onBlur={onCommit}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === "Enter") onCommit();
                            else if (e.key === "Escape") onCancel();
                            else if (e.key === "Tab") {
                              e.preventDefault();
                              onCommit();
                            }
                          }}
                          className="h-full w-full bg-background font-mono text-sm outline-none"
                        />
                      ) : (
                        <span className="block truncate">{display}</span>
                      )}
                    </td>
                  );
                }
                const col = sheet.columns[ci];
                const key = addr(ci, row);
                const cell = sheet.cells[key];
                const inSel = selectedKeys.has(key);
                const isCursor = row === focus.row && ci === focus.col;
                const isEditing = editing === key;
                const v = values[key];
                const display = isEditing ? draft : formatValue(v, cell?.f, cell?.v ?? "");
                const isErr = typeof display === "string" && display.startsWith("#");
                const align =
                  cell?.f?.align ??
                  (v?.k === "num" ||
                  col.type === "number" ||
                  col.type === "currency" ||
                  col.type === "formula"
                    ? "right"
                    : "left");
                return (
                  <td
                    key={key}
                    data-key={key}
                    ref={key === cornerKey ? cornerCellRef : undefined}
                    onMouseDown={(e) => handleCellMouseDown(e, { row, col: ci })}
                    onDoubleClick={() => onStartEdit({ row, col: ci })}
                    style={{
                      textAlign: align,
                      ...(cell?.f?.color ? { color: cell.f.color } : {}),
                      ...(cell?.f?.bg ? { backgroundColor: cell.f.bg } : {}),
                      ...(cell?.f?.fontFamily ? { fontFamily: cell.f.fontFamily } : {}),
                      ...(cell?.f?.fontSize ? { fontSize: cell.f.fontSize } : {}),
                      ...(cell?.f?.border?.top ? { borderTop: cell.f.border.top } : {}),
                      ...(cell?.f?.border?.right ? { borderRight: cell.f.border.right } : {}),
                      ...(cell?.f?.border?.bottom ? { borderBottom: cell.f.border.bottom } : {}),
                      ...(cell?.f?.border?.left ? { borderLeft: cell.f.border.left } : {}),
                    }}
                    className={
                      "h-8 " +
                      (cell?.f?.wrap ? "whitespace-normal break-words " : "truncate ") +
                      "border-b border-r border-border px-2 " +
                      (inSel ? "cell-selected " : "") +
                      (isCursor ? "outline outline-2 -outline-offset-2 outline-ring " : "") +
                      (cell?.f?.bold ? "font-semibold " : "") +
                      (cell?.f?.italic ? "italic " : "") +
                      (isErr ? "text-destructive " : "") +
                      (col.type === "formula" && !cell?.f?.bg ? "bg-muted/40 " : "") +
                      (isMoving && dragOverCell?.row === row && dragOverCell?.col === ci
                        ? "bg-primary/20 ring-2 ring-primary "
                        : "")
                    }
                  >
                    {isEditing ? (
                      <input
                        autoFocus
                        value={draft}
                        onChange={(e) => onDraftChange(e.target.value)}
                        onBlur={onCommit}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Enter") onCommit();
                          else if (e.key === "Escape") onCancel();
                          else if (e.key === "Tab") {
                            e.preventDefault();
                            onCommit();
                          }
                        }}
                        className="h-full w-full bg-background font-mono text-sm outline-none"
                      />
                    ) : (
                      <span className="block truncate">{display}</span>
                    )}
                    {isCursor && !isEditing && jumpBadge()}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {fillEnabled && fillPos && (
        <div
          onMouseDown={handleFillStart}
          title="Drag to fill cells"
          className="absolute z-40 h-3 w-3 cursor-crosshair rounded-full border border-background bg-blue-500"
          style={{ left: fillPos.left, top: fillPos.top }}
        />
      )}
    </div>
  );
}
