import { useAuth } from "@/lib/auth/auth-store";
import { useWorkbook } from "@/lib/spreadsheet/workbook-store";
import type { NumFmt } from "@/lib/spreadsheet/types";

type Props = {
  selectedLabel: string;
  selectedKeys: string[];
  formulaValue: string;
  onFormulaChange: (v: string) => void;
  onFormulaCommit: () => void;
  onFormulaCancel: () => void;
  onDeleteRow: () => void;
};

const btn =
  "h-8 rounded border border-border bg-background px-2 text-xs text-foreground transition-colors hover:bg-accent disabled:opacity-40 disabled:hover:bg-background";

export function Toolbar({
  selectedLabel,
  selectedKeys,
  formulaValue,
  onFormulaChange,
  onFormulaCommit,
  onFormulaCancel,
  onDeleteRow,
}: Props) {
  const {
    sheet,
    canUndo,
    canRedo,
    undo,
    redo,
    setFormat,
    addRow,
    finalizeSheet,
    recalcAndLock,
    setLocked,
  } = useWorkbook();
  const { isAdmin } = useAuth();
  const locked = sheet.is_locked;

  const fmt = (patch: Parameters<typeof setFormat>[1]) => setFormat(selectedKeys, patch);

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

        {(["left", "center", "right"] as const).map((a) => (
          <button key={a} className={btn} disabled={!isAdmin || locked} onClick={() => fmt({ align: a })}>
            {a === "left" ? "⟵" : a === "center" ? "↔" : "⟶"}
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
          <option value="currency">Currency ($)</option>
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
        <button className={btn} disabled={!isAdmin || locked} onClick={onDeleteRow}>
          Delete row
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
          placeholder="Value or =SUM(A2:A10), =B2*C2, ='Sheet Name'!B2"
        />
      </div>
    </div>
  );
}
