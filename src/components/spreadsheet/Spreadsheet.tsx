import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  COLS,
  ROWS,
  cellId,
  evaluateAll,
  evaluateCell,
  type CellMap,
} from "@/lib/spreadsheet/parser";

export function Spreadsheet() {
  const [cells, setCells] = useState<CellMap>({});
  const [selected, setSelected] = useState<string>("A1");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<string>("");
  const formulaInputRef = useRef<HTMLInputElement>(null);

  const evaluated = useMemo(() => evaluateAll(cells), [cells]);

  const commit = useCallback((id: string, value: string) => {
    setCells((prev) => {
      const next = { ...prev };
      if (value === "") delete next[id];
      else next[id] = value;
      return next;
    });
  }, []);

  const startEditing = useCallback(
    (id: string, initial?: string) => {
      setSelected(id);
      setEditing(id);
      setDraft(initial ?? cells[id] ?? "");
    },
    [cells],
  );

  const stopEditing = useCallback(
    (persist: boolean) => {
      if (editing && persist) commit(editing, draft);
      setEditing(null);
      setDraft("");
    },
    [editing, draft, commit],
  );

  // Keyboard navigation
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (editing) return;
      const [colChar, ...rowChars] = selected;
      const col = colChar.charCodeAt(0) - 65;
      const row = parseInt(rowChars.join(""), 10) - 1;
      let nc = col;
      let nr = row;
      if (e.key === "ArrowRight") nc = Math.min(COLS.length - 1, col + 1);
      else if (e.key === "ArrowLeft") nc = Math.max(0, col - 1);
      else if (e.key === "ArrowDown" || e.key === "Enter") nr = Math.min(ROWS.length - 1, row + 1);
      else if (e.key === "ArrowUp") nr = Math.max(0, row - 1);
      else if (e.key === "Tab") {
        e.preventDefault();
        nc = e.shiftKey ? Math.max(0, col - 1) : Math.min(COLS.length - 1, col + 1);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        commit(selected, "");
        return;
      } else if (e.key === "F2") {
        startEditing(selected);
        return;
      } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
        startEditing(selected, e.key);
        return;
      } else {
        return;
      }
      e.preventDefault();
      setSelected(cellId(nc, nr));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, editing, commit, startEditing]);

  const selectedRaw = cells[selected] ?? "";

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      {/* Toolbar / Formula bar */}
      <div className="flex items-center gap-2 border-b border-border bg-card px-3 py-2">
        <div className="flex h-8 w-16 items-center justify-center rounded border border-border bg-muted text-sm font-medium">
          {selected}
        </div>
        <div className="flex h-8 w-8 items-center justify-center text-muted-foreground">fx</div>
        <input
          ref={formulaInputRef}
          value={editing === selected ? draft : selectedRaw}
          onFocus={() => {
            setEditing(selected);
            setDraft(selectedRaw);
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => stopEditing(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              stopEditing(true);
              (e.target as HTMLInputElement).blur();
            } else if (e.key === "Escape") {
              stopEditing(false);
              (e.target as HTMLInputElement).blur();
            }
          }}
          className="h-8 flex-1 rounded border border-border bg-background px-2 font-mono text-sm outline-none focus:ring-2 focus:ring-ring"
          placeholder="Enter value or =formula"
        />
      </div>

      {/* Grid */}
      <div className="flex-1 overflow-auto">
        <table className="border-collapse font-sans text-sm">
          <thead className="sticky top-0 z-20">
            <tr>
              <th className="sticky left-0 z-30 h-7 w-12 border-b border-r border-border bg-muted" />
              {COLS.map((c) => (
                <th
                  key={c}
                  className="h-7 min-w-24 border-b border-r border-border bg-muted px-2 text-center text-xs font-medium text-muted-foreground"
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r}>
                <th className="sticky left-0 z-10 h-7 w-12 border-b border-r border-border bg-muted text-center text-xs font-medium text-muted-foreground">
                  {r}
                </th>
                {COLS.map((c) => {
                  const id = `${c}${r}`;
                  const isSelected = id === selected;
                  const isEditing = id === editing;
                  const display = isEditing
                    ? draft
                    : cells[id]
                      ? cells[id].startsWith("=")
                        ? (evaluated[id] ?? evaluateCell(id, cells))
                        : cells[id]
                      : "";
                  const isErr = display === "#ERR" || display === "#CIRC";
                  return (
                    <td
                      key={id}
                      onClick={() => {
                        if (editing && editing !== id) stopEditing(true);
                        setSelected(id);
                      }}
                      onDoubleClick={() => startEditing(id)}
                      className={
                        "h-7 min-w-24 max-w-24 truncate border-b border-r border-border px-2 " +
                        (isSelected
                          ? "outline outline-2 -outline-offset-2 outline-ring "
                          : "") +
                        (isErr ? "text-destructive " : "")
                      }
                    >
                      {isEditing ? (
                        <input
                          autoFocus
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onBlur={() => stopEditing(true)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              stopEditing(true);
                            } else if (e.key === "Escape") {
                              stopEditing(false);
                            }
                            e.stopPropagation();
                          }}
                          className="h-full w-full bg-background font-mono text-sm outline-none"
                        />
                      ) : (
                        <span className="block truncate">{display}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="border-t border-border bg-card px-3 py-1 text-xs text-muted-foreground">
        Click a cell to select · Double-click or type to edit · Enter/Tab/Arrows to navigate · Formulas start with =
      </div>
    </div>
  );
}
