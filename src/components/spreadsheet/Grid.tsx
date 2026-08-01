import { addr, formatValue, indexToCol } from "@/lib/spreadsheet/engine";
import { useAuth } from "@/lib/auth/auth-store";
import { useWorkbook } from "@/lib/spreadsheet/workbook-store";

export type Pos = { row: number; col: number };

type Props = {
  anchor: Pos;
  focus: Pos;
  editing: string | null;
  draft: string;
  onDraftChange: (v: string) => void;
  onSelect: (pos: Pos, extend: boolean) => void;
  onStartEdit: (pos: Pos) => void;
  onCommit: () => void;
  onCancel: () => void;
};

export function Grid({
  anchor,
  focus,
  editing,
  draft,
  onDraftChange,
  onSelect,
  onStartEdit,
  onCommit,
  onCancel,
}: Props) {
  const { sheet, evaluated } = useWorkbook();
  const { isAdmin } = useAuth();
  const values = evaluated[sheet.id] ?? {};
  const merges = sheet.merges ?? [];

  const mergeAt = (row: number, col: number) =>
    merges.find((m) => row >= m.r1 && row <= m.r2 && col >= m.c1 && col <= m.c2);

  const r1 = Math.min(anchor.row, focus.row);
  const r2 = Math.max(anchor.row, focus.row);
  const c1 = Math.min(anchor.col, focus.col);
  const c2 = Math.max(anchor.col, focus.col);

  const rows = Array.from({ length: sheet.rowCount }, (_, i) => i + 2);

  return (
    <div className="flex-1 overflow-auto">
      <table className="border-collapse text-sm">
        <thead className="sticky top-0 z-20">
          <tr>
            <th className="sticky left-0 z-30 h-8 w-12 border-b border-r border-border bg-muted" />
            {sheet.columns.map((col, ci) => (
              <th
                key={ci}
                className="h-8 min-w-32 border-b border-r border-border bg-muted px-2 text-center text-xs font-medium text-muted-foreground"
              >
                {indexToCol(ci)}
              </th>
            ))}
          </tr>
          <tr>
            <th className="sticky left-0 z-30 h-8 w-12 border-b border-r border-border bg-muted text-center text-xs text-muted-foreground">
              1
            </th>
            {sheet.columns.map((_, ci) => {
              const m = mergeAt(1, ci);
              if (m) {
                if (m.r1 !== 1 || m.c1 !== ci) return null;
                const col = sheet.columns[m.c1];
                const key = addr(m.c1, 1);
                const inSel = 1 >= r1 && 1 <= r2 && m.c1 >= c1 && m.c1 <= c2;
                const isCursor = focus.row === 1 && focus.col === m.c1;
                const isEditing = editing === key;
                const align = col.f?.align ?? "left";
                return (
                  <th
                    key={key}
                    colSpan={m.c2 - m.c1 + 1}
                    rowSpan={m.r2 - m.r1 + 1}
                    onMouseDown={(e) => onSelect({ row: 1, col: m.c1 }, e.shiftKey)}
                    onDoubleClick={() => onStartEdit({ row: 1, col: m.c1 })}
                    title={
                      isAdmin
                        ? "Header — double-click to rename (admin)"
                        : `Coded header — locked (${col.type})`
                    }
                    style={{ textAlign: align }}
                    className={
                      "h-8 min-w-32 border-b border-r border-border bg-secondary px-2 text-xs text-secondary-foreground " +
                      (col.f?.bold ? "font-bold " : "font-semibold ") +
                      (col.f?.italic ? "italic " : "") +
                      (inSel ? "bg-accent/40 " : "") +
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
                          }
                        }}
                        className="h-full w-full bg-background font-mono text-xs outline-none"
                      />
                    ) : (
                      <span className="block truncate">
                        {col.label}
                        {col.type === "formula" && <span className="ml-1 opacity-60">ƒ</span>}
                        {!isAdmin && <span className="ml-1 opacity-40">🔒</span>}
                      </span>
                    )}
                  </th>
                );
              }
              const col = sheet.columns[ci];
              const key = addr(ci, 1);
              const inSel = 1 >= r1 && 1 <= r2 && ci >= c1 && ci <= c2;
              const isCursor = focus.row === 1 && focus.col === ci;
              const isEditing = editing === key;
              const align = col.f?.align ?? "left";
              return (
                <th
                  key={ci}
                  onMouseDown={(e) => onSelect({ row: 1, col: ci }, e.shiftKey)}
                  onDoubleClick={() => onStartEdit({ row: 1, col: ci })}
                  title={
                    isAdmin
                      ? "Header — double-click to rename (admin)"
                      : `Coded header — locked (${col.type})`
                  }
                  style={{ textAlign: align }}
                  className={
                    "h-8 min-w-32 border-b border-r border-border bg-secondary px-2 text-xs text-secondary-foreground " +
                    (col.f?.bold ? "font-bold " : "font-semibold ") +
                    (col.f?.italic ? "italic " : "") +
                    (inSel ? "bg-accent/40 " : "") +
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
                        }
                      }}
                      className="h-full w-full bg-background font-mono text-xs outline-none"
                    />
                  ) : (
                    <span className="block truncate">
                      {col.label}
                      {col.type === "formula" && <span className="ml-1 opacity-60">ƒ</span>}
                      {!isAdmin && <span className="ml-1 opacity-40">🔒</span>}
                    </span>
                  )}
                </th>
              );
            })}
          </tr>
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
                  const inSel = row >= r1 && row <= r2 && m.c1 >= c1 && m.c1 <= c2;
                  const isCursor = focus.row === m.r1 && focus.col === m.c1;
                  const isEditing = editing === key;
                  const v = values[key];
                  const display = isEditing ? draft : formatValue(v, cell?.f, cell?.v ?? "");
                  const isErr = typeof display === "string" && display.startsWith("#");
                  const align =
                    cell?.f?.align ??
                    (v?.k === "num" || col.type === "number" || col.type === "currency" || col.type === "formula"
                      ? "right"
                      : "left");
                  return (
                    <td
                      key={key}
                      colSpan={m.c2 - m.c1 + 1}
                      rowSpan={m.r2 - m.r1 + 1}
                      onMouseDown={(e) => onSelect({ row: m.r1, col: m.c1 }, e.shiftKey)}
                      onDoubleClick={() => onStartEdit({ row: m.r1, col: m.c1 })}
                      style={{ textAlign: align }}
                      className={
                        "h-8 min-w-32 truncate border-b border-r border-border px-2 " +
                        (inSel ? "bg-accent/40 " : "") +
                        (isCursor ? "outline outline-2 -outline-offset-2 outline-ring " : "") +
                        (cell?.f?.bold ? "font-semibold " : "") +
                        (cell?.f?.italic ? "italic " : "") +
                        (isErr ? "text-destructive " : "") +
                        (col.type === "formula" ? "bg-muted/40 " : "")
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
                const inSel = row >= r1 && row <= r2 && ci >= c1 && ci <= c2;
                const isCursor = row === focus.row && ci === focus.col;
                const isEditing = editing === key;
                const v = values[key];
                const display = isEditing ? draft : formatValue(v, cell?.f, cell?.v ?? "");
                const isErr = typeof display === "string" && display.startsWith("#");
                const align =
                  cell?.f?.align ??
                  (v?.k === "num" || col.type === "number" || col.type === "currency" || col.type === "formula"
                    ? "right"
                    : "left");
                return (
                  <td
                    key={key}
                    onMouseDown={(e) => onSelect({ row, col: ci }, e.shiftKey)}
                    onDoubleClick={() => onStartEdit({ row, col: ci })}
                    style={{ textAlign: align }}
                    className={
                      "h-8 min-w-32 max-w-32 truncate border-b border-r border-border px-2 " +
                      (inSel ? "bg-accent/40 " : "") +
                      (isCursor ? "outline outline-2 -outline-offset-2 outline-ring " : "") +
                      (cell?.f?.bold ? "font-semibold " : "") +
                      (cell?.f?.italic ? "italic " : "") +
                      (isErr ? "text-destructive " : "") +
                      (col.type === "formula" ? "bg-muted/40 " : "")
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
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
