import { useAuth } from "@/lib/auth/auth-store";
import { useWorkbook } from "@/lib/spreadsheet/workbook-store";

export function SheetTabs() {
  const { workbook, setActiveSheet, deleteSheet } = useWorkbook();
  const { isAdmin } = useAuth();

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
    </div>
  );
}
