import { useState } from "react";
import { useAuth } from "@/lib/auth/auth-store";
import { indexToCol, parseAddr } from "@/lib/spreadsheet/engine";
import { useWorkbook } from "@/lib/spreadsheet/workbook-store";
import type { NumFmt } from "@/lib/spreadsheet/types";
import { ColorPicker } from "@/components/ui/color-picker";

type Props = {
  selectedLabel: string;
  selectedKeys: string[];
  selRange: { r1: number; c1: number; r2: number; c2: number };
  selectedCol: number;
  formulaValue: string;
  onFormulaChange: (v: string) => void;
  onFormulaCommit: () => void;
  onFormulaCancel: () => void;
  onDeleteRow: () => void;
  onDeleteColumn: () => void;
  onMerge: () => void;
  onUnmerge: () => void;
  onMove: () => void;
  isMoving: boolean;
};

const btn =
  "h-8 rounded border border-border bg-background px-2 text-xs text-foreground transition-colors hover:bg-accent disabled:opacity-40 disabled:hover:bg-background";

export function Toolbar({
  selectedLabel,
  selectedKeys,
  selRange,
  selectedCol,
  formulaValue,
  onFormulaChange,
  onFormulaCommit,
  onFormulaCancel,
  onDeleteRow,
  onDeleteColumn,
  onMerge,
  onUnmerge,
  onMove,
  isMoving,
}: Props) {
  const {
    sheet,
    canUndo,
    canRedo,
    undo,
    redo,
    setFormat,
    setBorder,
    setCell,
    addRow,
    addColumn,
    finalizeSheet,
    recalcAndLock,
    setLocked,
  } = useWorkbook();
  const { isAdmin } = useAuth();
  const locked = sheet.is_locked;

  const [addingCol, setAddingCol] = useState(false);
  const [colFormula, setColFormula] = useState("");

  const fmt = (patch: Parameters<typeof setFormat>[1]) => setFormat(selectedKeys, patch);

  const nextColName = () => "";

  const area = (selRange.r2 - selRange.r1 + 1) * (selRange.c2 - selRange.c1 + 1);
  const hasMerge = (sheet.merges ?? []).some(
    (m) =>
      !(selRange.r2 < m.r1 || selRange.r1 > m.r2 || selRange.c2 < m.c1 || selRange.c1 > m.c2),
  );

  // current text alignment of the first selected cell (or its column header)
  const currentAlign = (() => {
    const key = selectedKeys[0];
    const a = key ? parseAddr(key) : null;
    if (!a) return "left";
    const twoTier = (sheet.headerRows ?? 1) === 2;
    const isHeader = a.row === 1 || (twoTier && a.row === 2);
    if (isHeader) return sheet.columns[a.col]?.f?.align ?? "left";
    const colDef = sheet.columns[a.col];
    return sheet.cells[key]?.f?.align ?? colDef?.f?.align ?? "left";
  })();
  const alignBtn = (a: string) =>
    `${btn} ${currentAlign === a ? "bg-accent font-semibold ring-1 ring-ring" : ""}`;

  const submitFormulaCol = () => {
    if (addColumn(nextColName(), "formula", colFormula)) {
      setColFormula("");
      setAddingCol(false);
    }
  };

  return (
    <div className="border-b border-border bg-card">
      <div className="flex flex-wrap items-center gap-1 px-3 py-2">
        <button className={btn} onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
          ↶ Undo
        </button>
        <button className={btn} onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)">
          ↷ Redo
        </button>

        <span className="mx-1 h-5 w-px bg-border" />

        <button className={btn + " font-bold"} disabled={!isAdmin || locked} onClick={() => fmt({ bold: true })}>
          B
        </button>
        <button className={btn + " italic"} disabled={!isAdmin || locked} onClick={() => fmt({ italic: true })}>
          I
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() => fmt({ bold: false, italic: false })}
          title="Clear text style"
        >
          Clear style
        </button>

        <span className="mx-1 h-5 w-px bg-border" />

        <ColorPicker
          value={(() => {
            const key = selectedKeys[0];
            const cell = sheet.cells[key];
            return cell?.f?.color;
          })()}
          onChange={(color) => fmt({ color })}
          disabled={!isAdmin || locked}
          type="text"
        />
        <ColorPicker
          value={(() => {
            const key = selectedKeys[0];
            const cell = sheet.cells[key];
            return cell?.f?.bg;
          })()}
          onChange={(bg) => fmt({ bg })}
          disabled={!isAdmin || locked}
          type="bg"
        />

        <span className="mx-1 h-5 w-px bg-border" />

        {(["left", "center", "right", "justify"] as const).map((a) => (
          <button
            key={a}
            className={alignBtn(a)}
            disabled={!isAdmin || locked}
            onClick={() => fmt({ align: a })}
            title={`Align ${a}`}
          >
            {a === "left" ? "⟵" : a === "center" ? "↔" : a === "right" ? "⟶" : "≡"}
          </button>
        ))}

        <span className="mx-1 h-5 w-px bg-border" />

        <select
          disabled={!isAdmin || locked}
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) fmt({ numFmt: e.target.value as NumFmt });
            e.target.value = "";
          }}
          className="h-8 rounded border border-border bg-background px-2 text-xs disabled:opacity-40"
        >
          <option value="">Number format…</option>
          <option value="general">General</option>
          <option value="number">Number (1,234.00)</option>
          <option value="currency">Currency (₦)</option>
          <option value="percent">Percent (%)</option>
        </select>
        <button className={btn} disabled={!isAdmin || locked} onClick={() => fmt({ decimals: 0 })}>
          .0
        </button>
        <button className={btn} disabled={!isAdmin || locked} onClick={() => fmt({ decimals: 2 })}>
          .00
        </button>

        <span className="mx-1 h-5 w-px bg-border" />

        <button className={btn} disabled={locked} onClick={addRow}>
          + Row
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() => addColumn(nextColName(), "number")}
          title="Add a Number column (auto-named)"
        >
          + Column
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() => setAddingCol((v) => !v)}
          title="Add a coded formula column"
        >
          ƒ Column
        </button>
        <button className={btn} disabled={!isAdmin || locked} onClick={onDeleteRow}>
          Delete row
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={onDeleteColumn}
          title={`Delete column ${indexToCol(selectedCol)}`}
        >
          Delete column
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked || area < 2}
          onClick={onMerge}
          title="Merge the selected cells into one spanning cell"
        >
          Merge
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked || !hasMerge}
          onClick={onUnmerge}
          title="Split a merged range"
        >
          Unmerge
        </button>

        <span className="mx-1 h-5 w-px bg-border" />

        <button
          className={btn + (isMoving ? " bg-primary text-primary-foreground " : "")}
          disabled={!isAdmin || locked}
          onClick={onMove}
          title={isMoving ? "Click destination cell to move" : "Select cells then click to move"}
        >
          {isMoving ? "📍 Pick destination" : "↔ Move"}
        </button>
        {isMoving && (
          <button
            className={btn}
            onClick={() => onMove()}
            title="Cancel move"
          >
            Cancel
          </button>
        )}

        <span className="mx-1 h-5 w-px bg-border" />

        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() => setBorder(selectedKeys, { top: "1px solid #000" })}
          title="Add top border"
        >
          borderTop
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() => setBorder(selectedKeys, { bottom: "1px solid #000" })}
          title="Add bottom border"
        >
          borderBottom
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() => setBorder(selectedKeys, { left: "1px solid #000" })}
          title="Add left border"
        >
          borderLeft
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() => setBorder(selectedKeys, { right: "1px solid #000" })}
          title="Add right border"
        >
          borderRight
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() => setBorder(selectedKeys, { top: "1px solid #000", bottom: "1px solid #000", left: "1px solid #000", right: "1px solid #000" })}
          title="Add all borders"
        >
          All borders
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() => setBorder(selectedKeys, { top: undefined, bottom: undefined, left: undefined, right: undefined })}
          title="Remove all borders"
        >
          No borders
        </button>

        <span className="mx-1 h-5 w-px bg-border" />

        <button className={btn} disabled={locked} onClick={recalcAndLock} title="Recalculate coded columns, then auto-lock">
          Bulk recalculate
        </button>
        <button className={btn} disabled={locked} onClick={finalizeSheet}>
          Finalize &amp; lock
        </button>
        {locked && isAdmin && (
          <button className={btn} onClick={() => setLocked(sheet.id, false)}>
            Unlock
          </button>
        )}
        {locked && (
          <span className="ml-1 rounded bg-muted px-2 py-1 text-xs text-muted-foreground">
            🔒 Read-only (is_locked)
          </span>
        )}
      </div>

      {addingCol && (
        <form
          className="flex flex-wrap items-center gap-1 border-t border-border px-3 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            submitFormulaCol();
          }}
        >
          <span className="text-xs text-muted-foreground">
            Adding formula column <strong>{nextColName()}</strong>:
          </span>
          <input
            autoFocus
            value={colFormula}
            onChange={(e) => setColFormula(e.target.value)}
            placeholder="Formula, e.g. =B{row}*C{row}"
            className="h-8 w-64 rounded border border-border bg-background px-2 font-mono text-sm outline-none focus:ring-2 focus:ring-ring"
          />
          <button type="submit" className={btn + " bg-primary font-medium text-primary-foreground"}>
            Add
          </button>
          <button
            type="button"
            className={btn}
            onClick={() => {
              setAddingCol(false);
              setColFormula("");
            }}
          >
            Cancel
          </button>
        </form>
      )}

      <div className="flex items-center gap-2 border-t border-border px-3 py-2">
        <div className="flex h-8 w-20 items-center justify-center rounded border border-border bg-muted text-sm font-medium">
          {selectedLabel}
        </div>
        <div className="flex h-8 w-8 items-center justify-center italic text-muted-foreground">fx</div>
        <input
          value={formulaValue}
          onChange={(e) => onFormulaChange(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") onFormulaCommit();
            if (e.key === "Escape") onFormulaCancel();
          }}
          className="h-8 flex-1 rounded border border-border bg-background px-2 font-mono text-sm outline-none focus:ring-2 focus:ring-ring"
          placeholder="Value, plain math like 5*3 or A2+B2, or =SUM(A2:A10) / =B2*C2"
        />
      </div>
      {isAdmin && (
        <div className="flex items-center gap-2 border-t border-border px-3 py-2">
          <span className="text-xs text-muted-foreground">Header name:</span>
          <input
            value={(() => {
              const key = selectedKeys[0];
              const a = key ? parseAddr(key) : null;
              if (!a) return "";
              const twoTier = (sheet.headerRows ?? 1) === 2;
              const isHeader = a.row === 1 || (twoTier && a.row === 2);
              if (!isHeader) return "";
              const col = sheet.columns[a.col];
              if (!col) return "";
              return a.row === 1 ? (col.header ?? col.label ?? "") : (col.label ?? "");
            })()}
            onBlur={(e) => {
              const key = selectedKeys[0];
              const a = key ? parseAddr(key) : null;
              if (!a) return;
              const twoTier = (sheet.headerRows ?? 1) === 2;
              const isHeader = a.row === 1 || (twoTier && a.row === 2);
              if (!isHeader) return;
              setCell(key, e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const key = selectedKeys[0];
                const a = key ? parseAddr(key) : null;
                if (a) setCell(key, e.currentTarget.value);
              }
            }}
            disabled={locked}
            className="h-8 w-48 rounded border border-border bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring"
            placeholder="Edit header name..."
          />
        </div>
      )}
    </div>
  );
}
