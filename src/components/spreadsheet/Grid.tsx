import { addr, formatValue, indexToCol } from "@/lib/spreadsheet/engine";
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
  const values = evaluated[sheet.id] ?? {};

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
            {sheet.columns.map((col, ci) => (
              <th
                key={ci}
                title={`Coded header — locked (${col.type})`}
                className="h-8 min-w-32 border-b border-r border-border bg-secondary px-2 text-left text-xs font-semibold text-secondary-foreground"
              >
                {col.label}
                {col.type === "formula" && <span className="ml-1 opacity-60">ƒ</span>}
                <span className="ml-1 opacity-40">🔒</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row}>
              <th className="sticky left-0 z-10 h-8 w-12 border-b border-r border-border bg-muted text-center text-xs font-medium text-muted-foreground">
                {row}
              </th>
              {sheet.columns.map((col, ci) => {
                const key = addr(ci, row);
                const cell = sheet.cells[key];
                const inSel = row >= r1 && row <= r2 && ci >= c1 && ci <= c2;
                const isCursor = row === focus.row && ci === focus.col;
                const isEditing = editing === key;
                const v = values[key];
                const display = isEditing ? draft : formatValue(v, cell?.f, cell?.v ?? "");
                const isErr = typeof display === "string" && display.startsWith("#");
                const align =
                  cell?.f?.align ?? (v?.k === "num" || col.type === "number" || col.type === "currency" || col.type === "formula" ? "right" : "left");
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
