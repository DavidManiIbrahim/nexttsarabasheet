import { useState } from "react";
import { useAuth } from "@/lib/auth/auth-store";
import { useWorkbook } from "@/lib/spreadsheet/workbook-store";
import { TEMPLATES } from "@/lib/spreadsheet/templates";

export function SheetTabs() {
  const { workbook, setActiveSheet, addSheet, deleteSheet, setLocked } = useWorkbook();
  const { isAdmin } = useAuth();
  const [adding, setAdding] = useState(false);
  const [templateId, setTemplateId] = useState(TEMPLATES[0].id);
  const [name, setName] = useState("");

  return (
    <div className="flex items-center gap-1 overflow-x-auto border-t border-border bg-card px-2 py-1">
      {workbook.sheets.map((s) => (
        <div
          key={s.id}
          className={
            "group flex shrink-0 items-center gap-1 whitespace-nowrap rounded-t border-x border-t px-3 py-1 text-sm " +
            (s.id === workbook.activeSheetId
              ? "border-border border-b-2 border-b-primary bg-background font-medium text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground")
          }
        >
          <button onClick={() => setActiveSheet(s.id)}>{s.name}</button>
          {s.is_locked && (
            <button
              title={isAdmin ? "Unlock sheet" : "Sheet is locked (read-only)"}
              onClick={() => isAdmin && setLocked(s.id, false)}
              className="text-xs"
            >
              🔒
            </button>
          )}
          {isAdmin && workbook.sheets.length > 1 && (
            <button
              onClick={() => deleteSheet(s.id)}
              className="hidden text-xs text-muted-foreground hover:text-destructive group-hover:inline"
              title="Delete sheet"
            >
              ✕
            </button>
          )}
        </div>
      ))}

      {isAdmin &&
        (adding ? (
          <form
            className="ml-2 flex shrink-0 items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              addSheet(templateId, name || TEMPLATES.find((t) => t.id === templateId)!.name);
              setName("");
              setAdding(false);
            }}
          >
            <select
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              className="h-7 rounded border border-border bg-background px-1 text-xs"
            >
              {TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} — {t.description}
                </option>
              ))}
            </select>
            <input
              autoFocus
              placeholder="Sheet name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-7 w-32 rounded border border-border bg-background px-2 text-xs"
            />
            <button className="h-7 rounded bg-primary px-2 text-xs font-medium text-primary-foreground">
              Add
            </button>
            <button type="button" onClick={() => setAdding(false)} className="h-7 px-2 text-xs text-muted-foreground">
              Cancel
            </button>
          </form>
        ) : (
          <button
            onClick={() => setAdding(true)}
            className="ml-2 shrink-0 rounded px-2 py-1 text-sm text-muted-foreground hover:text-foreground"
            title="New sheet from a coded template"
          >
            + Sheet
          </button>
        ))}
    </div>
  );
}
