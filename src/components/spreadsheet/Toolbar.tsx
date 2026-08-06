import { useState } from "react";
import { useAuth } from "@/lib/auth/auth-store";
import { indexToCol, parseAddr } from "@/lib/spreadsheet/engine";
import { useWorkbook } from "@/lib/spreadsheet/workbook-store";
import type { NumFmt } from "@/lib/spreadsheet/types";
import { ColorPicker } from "@/components/ui/color-picker";
import {
  Undo2,
  Redo2,
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Plus,
  Trash2,
  Merge,
  Split,
  Move,
  X,
  Grid3x3,
  Calculator,
  Lock,
  Unlock,
  ArrowUpDown,
  FileSpreadsheet,
} from "lucide-react";

type Props = {
  selectedLabel: string;
  selectedKeys: string[];
  selRange: { r1: number; c1: number; r2: number; c2: number };
  selectedRow: number;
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
  "h-8 cursor-pointer rounded border border-border bg-background px-2 text-xs text-foreground transition-colors hover:bg-accent disabled:cursor-default disabled:opacity-40 disabled:hover:bg-background";
const btnActive =
  "h-8 cursor-pointer rounded border border-border bg-accent px-2 text-xs font-semibold text-foreground transition-colors";
const groupSep = "mx-1.5 h-6 w-px bg-border";
const groupLabel = "text-[10px] font-medium uppercase tracking-wider text-muted-foreground mr-1";

export function Toolbar({
  selectedLabel,
  selectedKeys,
  selRange,
  selectedRow,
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
    setAsHeader,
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

  const submitFormulaCol = () => {
    if (addColumn(nextColName(), "formula", colFormula)) {
      setColFormula("");
      setAddingCol(false);
    }
  };

  return (
    <div className="border-b border-border bg-card">
      {/* Main toolbar row */}
      <div className="flex flex-wrap items-center gap-1 px-3 py-1.5">
        {/* Group 1: History */}
        <span className={groupLabel}>History</span>
        <button className={btn} onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
          <Undo2 className="h-4 w-4" />
        </button>
        <button className={btn} onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)">
          <Redo2 className="h-4 w-4" />
        </button>

        <div className={groupSep} />

        {/* Group 2: Text Formatting */}
        <span className={groupLabel}>Text</span>
        <button className={btn} disabled={!isAdmin || locked} onClick={() => fmt({ bold: true })} title="Bold (Ctrl+B)">
          <Bold className="h-4 w-4" />
        </button>
        <button className={btn} disabled={!isAdmin || locked} onClick={() => fmt({ italic: true })} title="Italic (Ctrl+I)">
          <Italic className="h-4 w-4" />
        </button>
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

        <div className={groupSep} />

        {/* Group 3: Alignment */}
        <span className={groupLabel}>Align</span>
        {(["left", "center", "right", "justify"] as const).map((a) => (
          <button
            key={a}
            className={currentAlign === a ? btnActive : btn}
            disabled={!isAdmin || locked}
            onClick={() => fmt({ align: a })}
            title={`Align ${a}`}
          >
            {a === "left" && <AlignLeft className="h-4 w-4" />}
            {a === "center" && <AlignCenter className="h-4 w-4" />}
            {a === "right" && <AlignRight className="h-4 w-4" />}
            {a === "justify" && <AlignJustify className="h-4 w-4" />}
          </button>
        ))}

        <div className={groupSep} />

        {/* Group 4: Number Format */}
        <span className={groupLabel}>Format</span>
        <select
          disabled={!isAdmin || locked}
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) fmt({ numFmt: e.target.value as NumFmt });
            e.target.value = "";
          }}
          className="h-8 cursor-pointer rounded border border-border bg-background px-2 text-xs disabled:cursor-default disabled:opacity-40"
        >
          <option value="">Number…</option>
          <option value="general">General</option>
          <option value="number">Number</option>
          <option value="currency">Currency (₦)</option>
          <option value="percent">Percent (%)</option>
        </select>
        <button className={btn} disabled={!isAdmin || locked} onClick={() => fmt({ decimals: 0 })} title="No decimals">
          .0
        </button>
        <button className={btn} disabled={!isAdmin || locked} onClick={() => fmt({ decimals: 2 })} title="2 decimals">
          .00
        </button>

        <div className={groupSep} />

        {/* Group 5: Structure */}
        <span className={groupLabel}>Structure</span>
        <button className={btn} disabled={locked} onClick={() => addRow(selectedRow)} title={`Add row at ${selectedRow}`}>
          <Plus className="h-4 w-4" />
          <span className="ml-1">Row</span>
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() => addColumn(nextColName(), "number", undefined, selectedCol)}
          title={`Add column at ${indexToCol(selectedCol)}`}
        >
          <Plus className="h-4 w-4" />
          <span className="ml-1">Column</span>
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() => setAddingCol((v) => !v)}
          title="Add formula column"
        >
          <Calculator className="h-4 w-4" />
          <span className="ml-1">ƒ Col</span>
        </button>
        <button className={btn} disabled={!isAdmin || locked} onClick={onDeleteRow} title="Delete row">
          <Trash2 className="h-4 w-4" />
          <span className="ml-1">Row</span>
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={onDeleteColumn}
          title={`Delete column ${indexToCol(selectedCol)}`}
        >
          <Trash2 className="h-4 w-4" />
          <span className="ml-1">Col</span>
        </button>

        <div className={groupSep} />

        {/* Group 6: Merge & Move */}
        <span className={groupLabel}>Cells</span>
        <button
          className={btn}
          disabled={!isAdmin || locked || area < 2}
          onClick={onMerge}
          title="Merge cells (Ctrl+M)"
        >
          <Merge className="h-4 w-4" />
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked || !hasMerge}
          onClick={onUnmerge}
          title="Split merged range"
        >
          <Split className="h-4 w-4" />
        </button>
        <button
          className={btn + (isMoving ? " bg-primary text-primary-foreground " : "")}
          disabled={!isAdmin || locked}
          onClick={onMove}
          title={isMoving ? "Click destination cell to move" : "Select cells then click to move"}
        >
          <Move className="h-4 w-4" />
          <span className="ml-1">{isMoving ? "Pick" : "Move"}</span>
        </button>
        {isMoving && (
          <button className={btn} onClick={() => onMove()} title="Cancel move">
            <X className="h-4 w-4" />
          </button>
        )}

        <div className={groupSep} />

        {/* Group 7: Borders */}
        <span className={groupLabel}>Borders</span>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() => setBorder(selectedKeys, { top: "1px solid #000" })}
          title="Top border"
        >
          <Grid3x3 className="h-4 w-4 rotate-180" />
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() => setBorder(selectedKeys, { bottom: "1px solid #000" })}
          title="Bottom border"
        >
          <Grid3x3 className="h-4 w-4" />
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() =>
            setBorder(selectedKeys, {
              top: "1px solid #000",
              bottom: "1px solid #000",
              left: "1px solid #000",
              right: "1px solid #000",
            })
          }
          title="All borders"
        >
          <Grid3x3 className="h-4 w-4" />
        </button>
        <button
          className={btn}
          disabled={!isAdmin || locked}
          onClick={() =>
            setBorder(selectedKeys, { top: undefined, bottom: undefined, left: undefined, right: undefined })
          }
          title="Remove borders"
        >
          <X className="h-4 w-4" />
        </button>

        <div className={groupSep} />

        {/* Group 8: Sheet */}
        <span className={groupLabel}>Sheet</span>
        <button className={btn} disabled={locked} onClick={recalcAndLock} title="Recalculate coded columns">
          <ArrowUpDown className="h-4 w-4" />
          <span className="ml-1">Recalc</span>
        </button>
        <button className={btn} disabled={locked} onClick={finalizeSheet} title="Finalize & lock">
          <Lock className="h-4 w-4" />
          <span className="ml-1">Lock</span>
        </button>
        {locked && isAdmin && (
          <button className={btn} onClick={() => setLocked(sheet.id, false)} title="Unlock sheet">
            <Unlock className="h-4 w-4" />
            <span className="ml-1">Unlock</span>
          </button>
        )}
        {locked && (
          <span className="ml-1 flex items-center gap-1 rounded bg-muted px-2 py-1 text-xs text-muted-foreground">
            <Lock className="h-3 w-3" />
            Read-only
          </span>
        )}
      </div>

      {/* Formula column input (when adding) */}
      {addingCol && (
        <form
          className="flex flex-wrap items-center gap-1 border-t border-border px-3 py-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            submitFormulaCol();
          }}
        >
          <span className="text-xs text-muted-foreground">
            Formula column:
          </span>
          <input
            autoFocus
            value={colFormula}
            onChange={(e) => setColFormula(e.target.value)}
            placeholder="e.g. =B{row}*C{row}"
            className="h-7 w-64 rounded border border-border bg-background px-2 font-mono text-xs outline-none focus:ring-2 focus:ring-ring"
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

      {/* Formula bar */}
      <div className="flex items-center gap-2 border-t border-border px-3 py-1.5">
        <div className="flex h-7 w-20 items-center justify-center rounded border border-border bg-muted text-xs font-medium">
          {selectedLabel}
        </div>
        <div className="flex h-7 w-7 items-center justify-center italic text-muted-foreground">fx</div>
        <input
          value={formulaValue}
          onChange={(e) => onFormulaChange(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") onFormulaCommit();
            if (e.key === "Escape") onFormulaCancel();
          }}
          className="h-7 flex-1 rounded border border-border bg-background px-2 font-mono text-xs outline-none focus:ring-2 focus:ring-ring"
          placeholder="Value, math like 5*3 or A2+B2, or =SUM(A2:A10)"
        />
      </div>

      {/* Header name editor (admin only) */}
      {isAdmin && (
        <div className="flex items-center gap-2 border-t border-border px-3 py-1.5">
          <span className="text-xs text-muted-foreground">Header:</span>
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
            className="h-7 w-48 rounded border border-border bg-background px-2 text-xs outline-none focus:ring-2 focus:ring-ring"
            placeholder="Edit header name..."
          />
          <button
            className={btn}
            disabled={locked}
            onClick={() => {
              const key = selectedKeys[0];
              if (key) setCell(key, "");
            }}
            title="Clear header name"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button
            className={btn}
            disabled={locked}
            onClick={() => {
              const key = selectedKeys[0];
              if (key) setAsHeader(key);
            }}
            title="Set as Header"
          >
            <FileSpreadsheet className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
