/**
 * Sync Service — per-cell sync for the active sheet, keyed by
 * (workbook_id, sheet_id, sheet_date).
 *
 * Strategy:
 * 1. Cell edits update React state immediately and are tracked in a pending
 *    set. Saves PUT only the changed cells of the active sheet + date into the
 *    `cells` table — the workbook is never overwritten wholesale.
 * 2. Loads merge cells for the active sheet + date into the current sheet
 *    without rebuilding the workbook (no empty-template reload).
 * 3. Offline edits are queued (IndexedDB) and flushed by periodic sync.
 * 4. The workbook JSON row is only used for structure (columns, headers,
 *    merges, locks) and is created once if missing.
 */

const WB_KEY = "sheets.workbook.v11";
const AUDIT_KEY = "sheets.audit.v3";
const PENDING_KEY = "sheets.pending.sync.v2";
const WB_ID_KEY = "sheets.workbook.id";
const AUDIT_SYNC_KEY = "sheets.audit.syncedAt.v1";
// In dev, connect to the XAMPP PHP backend. In production, use relative /api path.
const API_BASE = import.meta.env.DEV
  ? "http://localhost/web/next-tsaraba-sheets-backend/api"
  : "/api";

import { idbGet, idbSet, idbKeys, idbRemove } from "@/lib/storage/idb";
import type { AuditEntry, CellFormat } from "@/lib/spreadsheet/types";

export type SyncStatus = "synced" | "syncing" | "pending" | "offline" | "error";

export type SyncState = {
  status: SyncStatus;
  lastSynced: number | null;
  pendingChanges: number;
  error: string | null;
};

/** One changed cell sent to / loaded from the cells table. */
export type CellPayload = {
  address: string;
  value: string;
  format?: CellFormat | null;
};

type PendingChange =
  | {
      id: string;
      type: "workbook";
      data: unknown;
      timestamp: number;
      retries: number;
    }
  | {
      id: string;
      type: "audit";
      data: unknown;
      timestamp: number;
      retries: number;
    }
  | {
      id: string;
      type: "cells";
      data: { workbookId: string; sheetId: string; sheetDate: string; cells: CellPayload[] };
      timestamp: number;
      retries: number;
    };

// Event listeners for sync status changes
type SyncListener = (state: SyncState) => void;
const listeners = new Set<SyncListener>();
let currentState: SyncState = {
  status: "offline",
  lastSynced: null,
  pendingChanges: 0,
  error: null,
};

function notifyListeners() {
  listeners.forEach((fn) => fn({ ...currentState }));
}

function updateState(patch: Partial<SyncState>) {
  currentState = { ...currentState, ...patch };
  notifyListeners();
}

/**
 * Subscribe to sync status changes
 */
export function onSyncStateChange(listener: SyncListener): () => void {
  listeners.add(listener);
  listener(currentState); // emit current state immediately
  return () => listeners.delete(listener);
}

/**
 * Get current sync state
 */
export function getSyncState(): SyncState {
  return { ...currentState };
}

/**
 * Report the number of unsynced local edits (the pending-cell set in the
 * workbook store) so the status pill reflects them immediately.
 */
export function reportPendingChanges(count: number) {
  if (count > 0) updateState({ status: "pending", pendingChanges: count });
  else updateState({ pendingChanges: 0 });
}

/**
 * Check if API is available
 */
async function checkApiAvailable(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/health`, {
      method: "GET",
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Load pending changes from IndexedDB (falling back to localStorage from older
 * releases).
 */
async function loadPendingChanges(): Promise<PendingChange[]> {
  try {
    const raw = await idbGet(PENDING_KEY);
    if (raw) return JSON.parse(raw);
    const legacy = localStorage.getItem(PENDING_KEY);
    if (legacy) {
      await savePendingChanges(JSON.parse(legacy));
      localStorage.removeItem(PENDING_KEY);
      return JSON.parse(legacy);
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Save pending changes to IndexedDB
 */
async function savePendingChanges(changes: PendingChange[]) {
  await idbSet(PENDING_KEY, JSON.stringify(changes));
  updateState({ pendingChanges: changes.length });
}

/**
 * Add a change to the pending queue. Only the latest change of each type is
 * kept (replacing older ones); cells are merged per (sheet, date, address) so
 * an offline period can never balloon the queue or blow the storage quota.
 */
async function addPendingChange(
  type: "workbook" | "audit",
  data: unknown,
): Promise<void>;
async function addPendingChange(
  type: "cells",
  data: { workbookId: string; sheetId: string; sheetDate: string; cells: CellPayload[] },
): Promise<void>;
async function addPendingChange(
  type: "workbook" | "audit" | "cells",
  data: unknown,
) {
  const changes = await loadPendingChanges();
  if (type === "cells") {
    const d = data as {
      workbookId: string;
      sheetId: string;
      sheetDate: string;
      cells: CellPayload[];
    };
    const idx = changes.findIndex(
      (c) =>
        c.type === "cells" &&
        c.data.workbookId === d.workbookId &&
        c.data.sheetId === d.sheetId &&
        c.data.sheetDate === d.sheetDate,
    );
    if (idx >= 0) {
      const merged = new Map<string, CellPayload>();
      for (const c of (changes[idx] as Extract<PendingChange, { type: "cells" }>).data.cells)
        merged.set(c.address, c);
      for (const c of d.cells) merged.set(c.address, c);
      (changes[idx] as Extract<PendingChange, { type: "cells" }>).data.cells = [...merged.values()];
      (changes[idx] as Extract<PendingChange, { type: "cells" }>).timestamp = Date.now();
      (changes[idx] as Extract<PendingChange, { type: "cells" }>).retries = 0;
    } else {
      changes.push({
        id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type,
        data: d,
        timestamp: Date.now(),
        retries: 0,
      });
    }
  } else {
    const filtered = changes.filter((c) => c.type !== type);
    filtered.push({
      id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      data,
      timestamp: Date.now(),
      retries: 0,
    });
  }
  await savePendingChanges(changes);
}

/**
 * Remove versioned keys from older releases that linger in localStorage and
 * slowly eat the storage quota (every version bump leaves the old keys behind).
 */
export function cleanupStaleStorage() {
  const current = new Set([
    "sheets.workbook.v11",
    "sheets.audit.v3",
    "sheets.pending.sync.v2",
    "sheets.users.v2",
    "sheets.session.v2",
    "sheets.auth.token",
    "sheets.workbook.id",
    "sheets.audit.syncedAt.v1",
  ]);
  try {
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || current.has(key)) continue;
      if (/^sheets\.(workbook|audit|pending\.sync)\.v\d+$/.test(key)) stale.push(key);
      else if (/^sheets\.(users|session)\.v1$/.test(key)) stale.push(key);
      else if (/^sheets\.(workbook|audit|pending)$/.test(key)) stale.push(key);
    }
    for (const key of stale) localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Remove stale versioned keys from IndexedDB as well. */
async function cleanupStaleIndexedDb() {
  const current = new Set(["sheets.workbook.v11", "sheets.audit.v3", "sheets.pending.sync.v2"]);
  try {
    const keys = await idbKeys();
    for (const key of keys) {
      if (/^sheets\.(workbook|audit|pending\.sync)\.v\d+$/.test(key) && !current.has(key)) {
        await idbRemove(key);
      }
    }
  } catch {
    /* ignore */
  }
}

/**
 * Get auth token from localStorage
 */
function getAuthToken(): string | null {
  try {
    // Try the API token first
    const tokenRaw = localStorage.getItem("sheets.auth.token");
    if (tokenRaw) {
      const token = JSON.parse(tokenRaw);
      if (token) return token;
    }
    // Fallback to session ID (for local auth)
    const raw = localStorage.getItem("sheets.session.v2");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Get common headers for API requests
 */
function getHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const token = getAuthToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

/** The server-side workbook id currently in use, or null. */
export function getWorkbookId(): string | null {
  try {
    return localStorage.getItem(WB_ID_KEY);
  } catch {
    return null;
  }
}

/** Map PHP audit rows (snake_case, created_at) to the frontend AuditEntry shape. */
function normalizeAuditEntries(raw: unknown): AuditEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((e) => {
    const entry = (e ?? {}) as Record<string, unknown>;
    const tsRaw = entry.created_at ?? entry.ts;
    const ts =
      typeof tsRaw === "number" ? tsRaw : typeof tsRaw === "string" ? Date.parse(tsRaw) : NaN;
    return {
      id: String(entry.id ?? `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
      ts: Number.isNaN(ts) ? Date.now() : ts,
      userId: String(entry.user_id ?? entry.userId ?? "unknown"),
      userName: String(entry.user_name ?? entry.userName ?? "Unknown"),
      role: String(entry.user_role ?? entry.role ?? "user") === "admin" ? "admin" : "user",
      action: String(entry.action ?? ""),
      detail: String(entry.detail ?? ""),
      sheet: entry.sheet ? String(entry.sheet) : undefined,
    };
  });
}

/** Read the local copy of the workbook + audit from IndexedDB (falling back to
 *  localStorage from older releases). */
async function readLocalWorkbook(): Promise<{ workbook: unknown; audit: unknown } | null> {
  try {
    const rawWb = await idbGet(WB_KEY);
    const rawAudit = await idbGet(AUDIT_KEY);
    const legacyWb = rawWb ?? localStorage.getItem(WB_KEY);
    const legacyAudit = rawAudit ?? localStorage.getItem(AUDIT_KEY);
    if (!legacyWb) return null;
    const workbook = JSON.parse(legacyWb);
    const audit = legacyAudit ? JSON.parse(legacyAudit) : [];
    return { workbook, audit };
  } catch {
    return null;
  }
}

/** Highest audit timestamp already pushed to the API, or 0. */
function getSyncedAuditTs(): number {
  try {
    const raw = localStorage.getItem(AUDIT_SYNC_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

function setSyncedAuditTs(ts: number) {
  try {
    localStorage.setItem(AUDIT_SYNC_KEY, String(ts));
  } catch {
    /* ignore */
  }
}

/**
 * Best-effort push of audit entries for a workbook to the API. Only entries
 * newer than the last successfully pushed one are sent, so repeated saves do
 * not duplicate the audit log on the server.
 */
async function pushAudit(audit: unknown, workbookId: string | null) {
  if (!workbookId) return;
  const all = Array.isArray(audit) ? audit.slice(0, 500) : [];
  if (all.length === 0) return;
  const lastSynced = getSyncedAuditTs();
  const pending = all.filter((e) => {
    const ts = (e as { ts?: unknown })?.ts;
    return typeof ts === "number" && ts > lastSynced;
  });
  if (pending.length === 0) return;
  try {
    const res = await fetch(`${API_BASE}/audit`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({ workbook_id: workbookId, entries: pending }),
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) {
      const maxTs = Math.max(...pending.map((e) => (e as { ts: number }).ts));
      if (Number.isFinite(maxTs)) setSyncedAuditTs(maxTs);
    }
  } catch {
    /* audit push is best-effort */
  }
}

/** Push audit entries to the API (best-effort, only entries newer than the last
 *  successfully pushed one). Called after a cell save succeeds. */
export async function pushAuditEntries(audit: unknown, workbookId: string | null) {
  await pushAudit(audit, workbookId);
}

/** The last workbook structure handed to ensureWorkbook, cached so queued cell
 *  syncs can recreate the workbook row if it was deleted server-side. */
let cachedStructure: unknown = null;

/**
 * Ensure a workbook row exists server-side (the cells table has a foreign key
 * to workbooks). Creates it from `workbook` (structure + template cells) when
 * the id is unknown or the row was deleted. Returns the server workbook id.
 */
export async function ensureWorkbook(workbook: unknown): Promise<string | null> {
  if (workbook !== undefined) cachedStructure = workbook;
  let id = getWorkbookId();

  if (id) {
    try {
      const res = await fetch(`${API_BASE}/workbook/${id}`, {
        method: "GET",
        headers: getHeaders(),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) return id;
      if (res.status === 401) {
        localStorage.removeItem("sheets.auth.token");
        return null;
      }
      // 404 → the row was deleted; clear the id and recreate below.
      if (res.status === 404) id = null;
    } catch {
      return id; // offline — assume it still exists; the caller will queue
    }
  }

  try {
    const res = await fetch(`${API_BASE}/workbook`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({ name: "nextTsarabaSheets", data: cachedStructure ?? {} }),
      signal: AbortSignal.timeout(30000),
    });
    if (res.ok) {
      const body = await res.json().catch(() => ({}));
      if (body.id) {
        localStorage.setItem(WB_ID_KEY, String(body.id));
        return String(body.id);
      }
    }
    if (res.status === 401) {
      localStorage.removeItem("sheets.auth.token");
      return null;
    }
  } catch {
    /* offline */
  }
  return id;
}

/**
 * Save the changed cells of one sheet on one day to the cells table.
 * Body: { sheet_date, cells: [{ address, value, format }] }.
 */
export async function saveSheetCells(
  workbookId: string,
  sheetId: string,
  date: string,
  cells: CellPayload[],
): Promise<{ ok: boolean; error?: string }> {
  if (cells.length === 0) {
    updateState({ status: "synced", lastSynced: Date.now(), error: null });
    return { ok: true };
  }
  updateState({ status: "syncing", error: null });
  try {
    const res = await fetch(
      `${API_BASE}/workbook/${encodeURIComponent(workbookId)}/sheet/${encodeURIComponent(sheetId)}/cells`,
      {
        method: "PUT",
        headers: getHeaders(),
        body: JSON.stringify({ sheet_date: date, cells }),
        signal: AbortSignal.timeout(20000),
      },
    );
    if (res.ok) {
      updateState({ status: "synced", lastSynced: Date.now(), error: null });
      return { ok: true };
    }
    if (res.status === 401) {
      localStorage.removeItem("sheets.auth.token");
      updateState({ status: "error", error: "Not logged in — please sign in again" });
      return { ok: false, error: "Not logged in — please sign in again" };
    }
    const body = await res.json().catch(() => ({}));
    const msg = body?.error || `Server returned ${res.status}`;
    updateState({ status: "error", error: msg });
    return { ok: false, error: msg };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const clean = msg.includes("timeout")
      ? "Server timed out"
      : msg.includes("fetch")
        ? "Cannot reach API server"
        : msg;
    updateState({ status: "offline", error: clean });
    return { ok: false, error: clean };
  }
}

/**
 * Load the cells of one sheet on one day from the cells table. Returns an empty
 * array when offline / empty.
 */
export async function loadSheetCells(
  workbookId: string,
  sheetId: string,
  date: string,
): Promise<CellPayload[]> {
  try {
    const res = await fetch(
      `${API_BASE}/workbook/${encodeURIComponent(workbookId)}/sheet/${encodeURIComponent(sheetId)}/cells?date=${encodeURIComponent(date)}`,
      {
        method: "GET",
        headers: getHeaders(),
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!res.ok) return [];
    const body = await res.json().catch(() => ({}));
    const cells = body?.cells;
    if (!Array.isArray(cells)) return [];
    return cells.map((c: { address?: unknown; value?: unknown; format?: unknown }) => ({
      address: String(c?.address ?? ""),
      value: String(c?.value ?? ""),
      format: c?.format ?? null,
    }));
  } catch {
    return [];
  }
}

/**
 * Distinct days that have cells saved for a sheet (ascending). Used to show
 * dates in the filter that exist only in the cells table.
 */
export async function listSheetDates(workbookId: string, sheetId: string): Promise<string[]> {
  try {
    const res = await fetch(
      `${API_BASE}/workbook/${encodeURIComponent(workbookId)}/sheet/${encodeURIComponent(sheetId)}/cells/dates`,
      {
        method: "GET",
        headers: getHeaders(),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) return [];
    const body = await res.json().catch(() => ({}));
    return Array.isArray(body?.dates) ? body.dates.map(String) : [];
  } catch {
    return [];
  }
}

/** Queue changed cells for a later sync (offline / failed save). The queue entry
 * is merged per (sheet, date, address) so the latest value always wins.
 */
export async function queueCells(
  workbookId: string,
  sheetId: string,
  date: string,
  cells: CellPayload[],
): Promise<void> {
  if (cells.length === 0) return;
  await addPendingChange("cells", { workbookId, sheetId, sheetDate: date, cells });
}

/** Read cells queued for a (sheet, date) — used to overlay offline edits on load. */
export async function loadQueuedCells(
  workbookId: string,
  sheetId: string,
  date: string,
): Promise<CellPayload[]> {
  try {
    const changes = await loadPendingChanges();
    const entry = changes.find(
      (c) =>
        c.type === "cells" &&
        c.data.workbookId === workbookId &&
        c.data.sheetId === sheetId &&
        c.data.sheetDate === date,
    ) as Extract<PendingChange, { type: "cells" }> | undefined;
    return entry?.data.cells ?? [];
  } catch {
    return [];
  }
}

/**
 * Load workbook structure from API (MySQL database). Cells are NOT loaded here —
 * the caller merges cells for the active sheet + date via loadSheetCells.
 *
 * GET /api/workbook lists workbooks; the first one is "the" workbook for this
 * app. Returns null when the database has no workbook yet so the caller can
 * seed it from local storage.
 */
async function loadFromApi(): Promise<{
  workbook: unknown;
  audit: AuditEntry[];
  id: string | null;
} | null> {
  try {
    const listRes = await fetch(`${API_BASE}/workbook`, {
      method: "GET",
      headers: getHeaders(),
      signal: AbortSignal.timeout(5000),
    });
    if (!listRes.ok) return null;
    const listBody = (await listRes.json()) as { data?: unknown };
    const list = Array.isArray(listBody.data) ? listBody.data : [];
    if (list.length === 0) {
      localStorage.removeItem(WB_ID_KEY);
      return { workbook: null, audit: [], id: null };
    }

    // The workbook of interest is the first row (the app runs a single workbook).
    const meta = list[0] as Record<string, unknown>;
    const id = String(meta.id ?? "");
    if (id) localStorage.setItem(WB_ID_KEY, id);

    const wbRes = await fetch(`${API_BASE}/workbook/${id}`, {
      method: "GET",
      headers: getHeaders(),
      signal: AbortSignal.timeout(10000),
    });
    if (!wbRes.ok) return null;
    const wbData = (await wbRes.json()) as Record<string, unknown>;
    const row = (wbData.data ?? wbData) as Record<string, unknown>;
    const workbook = row.data ?? row;

    const auditRes = await fetch(`${API_BASE}/workbook/${id}/audit`, {
      method: "GET",
      headers: getHeaders(),
      signal: AbortSignal.timeout(10000),
    });
    const auditBody = auditRes.ok ? await auditRes.json() : [];
    const auditRaw = Array.isArray(auditBody) ? auditBody : (auditBody as { data?: unknown })?.data;
    const audit = normalizeAuditEntries(Array.isArray(auditRaw) ? auditRaw : []);

    return { workbook, audit, id };
  } catch {
    return null;
  }
}

/**
 * Load workbook structure — tries API first, falls back to localStorage.
 *
 * The database copy always wins for structure. Cell data is layered on top by
 * the caller (loadSheetCells + queued offline cells). Local-only edits are
 * never silently overwritten because they live in the cells table / pending
 * queue, not the workbook JSON.
 */
export async function loadWorkbook(): Promise<{
  workbook: unknown;
  audit: unknown;
  source: "api" | "local";
}> {
  updateState({ status: "syncing" });

  const apiAvailable = await checkApiAvailable();
  if (apiAvailable) {
    const data = await loadFromApi();
    if (data) {
      if (data.workbook) {
        await idbSet(WB_KEY, JSON.stringify(data.workbook));
        await idbSet(AUDIT_KEY, JSON.stringify(data.audit));
        const maxAuditTs = data.audit.reduce((m, e) => Math.max(m, e.ts), 0);
        if (maxAuditTs > 0) setSyncedAuditTs(maxAuditTs);
        updateState({ status: "synced", lastSynced: Date.now(), error: null });
        return { workbook: data.workbook, audit: data.audit, source: "api" };
      }

      // API is up but the DB is empty — seed it from local storage so the DB
      // picks up the local workbook (unless there's nothing local).
      const local = await readLocalWorkbook();
      if (local) {
        const id = await ensureWorkbook(local.workbook);
        if (id) {
          updateState({ status: "synced", lastSynced: Date.now(), error: null });
          return { workbook: local.workbook, audit: local.audit, source: "local" };
        }
        // Seed failed (e.g. auth token not ready) — queue it so the periodic
        // sync flushes it once the token is available.
        await addPendingChange("workbook", local.workbook);
        await addPendingChange("audit", local.audit);
        updateState({ status: "error", error: "API save failed" });
        return { workbook: local.workbook, audit: local.audit, source: "local" };
      }
    }
  }

  // Fall back to IndexedDB, then localStorage from older releases
  try {
    const local = await readLocalWorkbook();
    const workbook = local?.workbook ?? null;
    const audit = local?.audit ?? [];
    updateState({
      status: apiAvailable ? "error" : "offline",
      error: apiAvailable ? "API load failed" : "Working offline",
    });
    return { workbook, audit, source: "local" };
  } catch {
    updateState({ status: "error", error: "Failed to load data" });
    return { workbook: null, audit: [], source: "local" };
  }
}

/**
 * Clear pending changes of a specific type
 */
async function clearPendingChanges(type: "workbook" | "audit" | "cells") {
  const changes = (await loadPendingChanges()).filter((c) => c.type !== type);
  await savePendingChanges(changes);
}

/** Remove a successfully flushed cells entry from the queue. */
async function clearQueuedCells(workbookId: string, sheetId: string, sheetDate: string) {
  const changes = (await loadPendingChanges()).filter(
    (c) =>
      !(
        c.type === "cells" &&
        c.data.workbookId === workbookId &&
        c.data.sheetId === sheetId &&
        c.data.sheetDate === sheetDate
      ),
  );
  await savePendingChanges(changes);
}

/**
 * Sync pending changes to API (MySQL database) — queued cells (per-sheet/date)
 * plus any legacy workbook/audit entries left from the old full-save model.
 */
export async function syncPendingChanges(): Promise<number> {
  const changes = await loadPendingChanges();
  if (changes.length === 0) return 0;

  const apiAvailable = await checkApiAvailable();
  if (!apiAvailable) return 0;

  updateState({ status: "syncing" });

  let syncedCount = 0;
  const remaining: PendingChange[] = [];

  for (const change of changes) {
    try {
      if (change.type === "cells") {
        const { workbookId, sheetId, sheetDate, cells } = change.data;
        const id = await ensureWorkbook(cachedStructure);
        if (!id) {
          remaining.push({ ...change, retries: change.retries + 1 });
          continue;
        }
        const res = await saveSheetCells(id, sheetId, sheetDate, cells);
        if (res.ok) {
          await clearQueuedCells(id, sheetId, sheetDate);
          syncedCount++;
        } else {
          remaining.push({ ...change, retries: change.retries + 1 });
        }
        continue;
      }

      if (change.type === "workbook") {
        let res: Response | null = null;
        let id = getWorkbookId();
        if (id) {
          res = await fetch(`${API_BASE}/workbook/${id}`, {
            method: "PUT",
            headers: getHeaders(),
            body: JSON.stringify({ data: change.data }),
            signal: AbortSignal.timeout(10000),
          });
          if (res.status === 404) {
            id = null;
            localStorage.removeItem(WB_ID_KEY);
          }
        }
        if (!id) {
          res = await fetch(`${API_BASE}/workbook`, {
            method: "POST",
            headers: getHeaders(),
            body: JSON.stringify({ name: "nextTsarabaSheets", data: change.data }),
            signal: AbortSignal.timeout(10000),
          });
          if (res.ok) {
            const body = await res.json().catch(() => ({}));
            if (body.id) localStorage.setItem(WB_ID_KEY, body.id);
          }
        }
        if (res?.ok) syncedCount++;
        else remaining.push({ ...change, retries: change.retries + 1 });
        continue;
      }

      const all = Array.isArray(change.data) ? change.data : [];
      const lastSynced = getSyncedAuditTs();
      const pending = all.filter((e) => {
        const ts = (e as { ts?: unknown })?.ts;
        return typeof ts === "number" && ts > lastSynced;
      });
      const res = await fetch(`${API_BASE}/audit`, {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({ workbook_id: getWorkbookId(), entries: pending }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        if (pending.length > 0) {
          const maxTs = Math.max(...pending.map((e) => (e as { ts: number }).ts));
          if (Number.isFinite(maxTs)) setSyncedAuditTs(maxTs);
        }
        syncedCount++;
      } else {
        remaining.push({ ...change, retries: change.retries + 1 });
      }
    } catch {
      remaining.push({ ...change, retries: change.retries + 1 });
    }
  }

  // Remove changes that failed too many times (max 5 retries)
  const final = remaining.filter((c) => c.retries < 5);
  await savePendingChanges(final);

  updateState({
    status: final.length === 0 ? "synced" : "pending",
    lastSynced: syncedCount > 0 ? Date.now() : currentState.lastSynced,
    error: final.length > 0 ? `${final.length} changes pending sync` : null,
  });

  return syncedCount;
}

/**
 * Start periodic sync (call once on app init)
 */
let syncInterval: number | null = null;

export function startPeriodicSync(intervalMs = 30000) {
  stopPeriodicSync();

  // Initial sync attempt
  syncPendingChanges();

  // Periodic sync
  syncInterval = window.setInterval(() => {
    syncPendingChanges();
  }, intervalMs);
}

export function stopPeriodicSync() {
  if (syncInterval !== null) {
    clearInterval(syncInterval);
    syncInterval = null;
  }
}

/**
 * Initialize sync service (call on app start)
 */
export async function initSync(): Promise<void> {
  // Free up space used by stale keys from older releases
  cleanupStaleStorage();
  await cleanupStaleIndexedDb();

  // Check initial API status
  const apiAvailable = await checkApiAvailable();
  updateState({
    status: apiAvailable ? "synced" : "offline",
    error: apiAvailable ? null : "Working offline",
  });

  // Start periodic sync
  startPeriodicSync();
}
