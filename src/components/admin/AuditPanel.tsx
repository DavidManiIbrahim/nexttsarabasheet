import { useAuth } from "@/lib/auth/auth-store";
import { useWorkbook } from "@/lib/spreadsheet/workbook-store";

export function AuditPanel() {
  const { audit, clearAudit } = useWorkbook();
  const { isAdmin } = useAuth();

  return (
    <div className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          {audit.length} event{audit.length === 1 ? "" : "s"}
        </p>
        {isAdmin && (
          <button
            onClick={clearAudit}
            className="rounded px-2 py-1 text-xs text-destructive hover:bg-destructive/10"
          >
            Clear log
          </button>
        )}
      </div>
      <ul className="space-y-1">
        {audit.map((e) => (
          <li
            key={e.id}
            className="grid grid-cols-[9rem_8rem_9rem_1fr] gap-2 border-b border-border py-1.5 text-xs"
          >
            <span className="text-muted-foreground">{new Date(e.ts).toLocaleString()}</span>
            <span className="font-medium text-foreground">{e.userName}</span>
            <span className="font-mono text-muted-foreground">{e.action}</span>
            <span className="truncate text-foreground" title={e.detail}>
              {e.detail}
            </span>
          </li>
        ))}
        {audit.length === 0 && <li className="text-sm text-muted-foreground">No activity yet.</li>}
      </ul>
    </div>
  );
}
