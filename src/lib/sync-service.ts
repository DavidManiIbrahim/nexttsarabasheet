/**
 * Sync Service - Hybrid API/localStorage with offline support
 *
 * Strategy:
 * 1. Try API first (primary)
 * 2. Fall back to localStorage if API fails
 * 3. Queue changes for later sync when API becomes available
 * 4. Show sync status to user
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
import type { AuditEntry } from "@/lib/spreadsheet/types";
export type SyncStatus = "synced" | "syncing" | "pending" | "offline" | "error";

export type SyncState = {
  status: SyncStatus;
  lastSynced: number | null;
  pendingChanges: number;
  error: string | null;
};

type PendingChange = {
  id: string;
  type: "workbook" | "audit";
  data: unknown;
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
 * kept (replacing older ones) so an offline period can never balloon the queue
 * with full-workbook snapshots and blow the storage quota.
 */
async function addPendingChange(type: "workbook" | "audit", data: unknown) {
  const changes = (await loadPendingChanges()).filter((c) => c.type !== type);
  changes.push({
    id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    data,
    timestamp: Date.now(),
    retries: 0,
  });
  savePendingChanges(changes);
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

/** Last-write timestamp of a workbook, or 0 when unknown (legacy copies). */
function getWorkbookTs(wb: unknown): number {
  if (wb && typeof wb === "object") {
    const t = (wb as { updatedAt?: unknown }).updatedAt;
    return typeof t === "number" && Number.isFinite(t) ? t : 0;
  }
  return 0;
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

/**
 * Save workbook to API (MySQL database).
 *
 * Uses the PHP route scheme: PUT /api/workbook/{id} with {name, data}; creates
 * the workbook first via POST /api/workbook when the id is unknown (404).
 */
async function saveToApi(
  workbook: unknown,
  audit: unknown,
): Promise<{ ok: boolean; error?: string }> {
  try {
    let id = localStorage.getItem(WB_ID_KEY);

    if (id) {
      const res = await fetch(`${API_BASE}/workbook/${id}`, {
        method: "PUT",
        headers: getHeaders(),
        body: JSON.stringify({ data: workbook }),
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) {
        await pushAudit(audit, id);
        return { ok: true };
      }
      if (res.status === 404) {
        // Workbook was deleted server-side — recreate it.
        id = null;
        localStorage.removeItem(WB_ID_KEY);
      } else {
        if (res.status === 401) {
          localStorage.removeItem("sheets.auth.token");
          return { ok: false, error: "Not logged in — please sign in again" };
        }
        const body = await res.json().catch(() => ({}));
        return { ok: false, error: body.error || `Server returned ${res.status}` };
      }
    }

    const res = await fetch(`${API_BASE}/workbook`, {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({ name: "nextTsarabaSheets", data: workbook }),
      signal: AbortSignal.timeout(30000),
    });
    if (res.ok) {
      const body = await res.json().catch(() => ({}));
      const newId = body.id;
      if (newId) localStorage.setItem(WB_ID_KEY, newId);
      await pushAudit(audit, newId);
      return { ok: true };
    }
    if (res.status === 401) {
      localStorage.removeItem("sheets.auth.token");
      return { ok: false, error: "Not logged in — please sign in again" };
    }
    const body = await res.json().catch(() => ({}));
    return { ok: false, error: body.error || `Server returned ${res.status}` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("timeout"))
      return { ok: false, error: "Server timed out — data is too large" };
    if (msg.includes("fetch")) return { ok: false, error: "Cannot reach API server" };
    return { ok: false, error: msg };
  }
}

/**
 * Load workbook from API (MySQL database).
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
 * Save workbook - tries API first, falls back to localStorage
 */
export async function saveWorkbook(
  workbook: unknown,
  audit: unknown,
): Promise<{ synced: boolean; error?: string }> {
  updateState({ status: "syncing", error: null });

  // Always save to IndexedDB first (immediate persistence)
  try {
    await idbSet(WB_KEY, JSON.stringify(workbook));
    await idbSet(AUDIT_KEY, JSON.stringify(audit));
  } catch (err) {
    updateState({ status: "error", error: "Failed to save locally" });
    return { synced: false, error: "Local storage full" };
  }

  // Try to sync to API
  const apiAvailable = await checkApiAvailable();

  if (apiAvailable) {
    const result = await saveToApi(workbook, audit);
    if (result.ok) {
      updateState({
        status: "synced",
        lastSynced: Date.now(),
        error: null,
      });
      // Clear any pending changes for this data
      await clearPendingChanges("workbook");
      await clearPendingChanges("audit");
      return { synced: true };
    }
    // API save failed with specific error
    await addPendingChange("workbook", workbook);
    await addPendingChange("audit", audit);
    updateState({
      status: "error",
      error: result.error || "API save failed",
    });
    return { synced: false, error: result.error || "API save failed — saved locally" };
  }

  // API not available - queue for later sync
  await addPendingChange("workbook", workbook);
  await addPendingChange("audit", audit);
  updateState({
    status: "offline",
    error: "Working offline",
  });

  return { synced: false, error: "Saved locally — API offline" };
}

/**
 * Load workbook - tries API first, falls back to localStorage.
 *
 * Reconciliation with the database:
 * - DB has a workbook and it is at least as fresh as the local copy -> the DB
 *   copy wins (ignore the local copy).
 * - DB has a workbook but the local copy is newer (e.g. sheets were deleted
 *   moments before a reload and the debounced API sync never fired) -> keep the
 *   local copy and push it to the DB so deletions are not resurrected.
 * - API up, DB empty, local has data -> seed the DB from the local copy so
 *   localStorage data is not lost and the DB gets populated.
 */
export async function loadWorkbook(): Promise<{
  workbook: unknown;
  audit: unknown;
  source: "api" | "local";
}> {
  updateState({ status: "syncing" });

  // Try API first
  const apiAvailable = await checkApiAvailable();
  if (apiAvailable) {
    const data = await loadFromApi();
    if (data) {
      if (data.workbook) {
        // DB already has this workbook. Prefer whichever copy was written last
        // so a reload right after a local edit (e.g. deleting sheets) keeps the
        // newer state instead of being overwritten by a stale DB copy.
        const local = await readLocalWorkbook();
        const dbTs = getWorkbookTs(data.workbook);
        const localTs = local?.workbook ? getWorkbookTs(local.workbook) : 0;
        if (local && localTs > dbTs) {
          const result = await saveToApi(local.workbook, local.audit);
          if (!result.ok) {
            // Push failed — keep the local copy anyway and let the periodic
            // sync retry the save.
            await addPendingChange("workbook", local.workbook);
            await addPendingChange("audit", local.audit);
          }
          updateState({ status: "synced", lastSynced: Date.now(), error: null });
          return { workbook: local.workbook, audit: local.audit, source: "local" };
        }
        // DB copy wins. Update the local backup so the offline copy matches.
        await idbSet(WB_KEY, JSON.stringify(data.workbook));
        await idbSet(AUDIT_KEY, JSON.stringify(data.audit));
        // A cleared localStorage also wipes the push watermark, which would make
        // the first auto-save re-push every audit row we just loaded from the
        // API (duplicating the log). Mark the loaded entries as already synced.
        const maxAuditTs = data.audit.reduce((m, e) => Math.max(m, e.ts), 0);
        if (maxAuditTs > 0) setSyncedAuditTs(maxAuditTs);
        updateState({ status: "synced", lastSynced: Date.now(), error: null });
        return { workbook: data.workbook, audit: data.audit, source: "api" };
      }

      // API is up but the DB is empty — seed it from local storage so the DB
      // picks up the local workbook (unless there's nothing local).
      const local = await readLocalWorkbook();
      if (local) {
        const result = await saveToApi(local.workbook, local.audit);
        if (result.ok) {
          updateState({ status: "synced", lastSynced: Date.now(), error: null });
          return { workbook: local.workbook, audit: local.audit, source: "local" };
        }
        // Seed failed (e.g. auth token not ready) — queue it so the periodic
        // sync flushes it once the token is available.
        await addPendingChange("workbook", local.workbook);
        await addPendingChange("audit", local.audit);
        updateState({ status: "error", error: result.error ?? "API save failed" });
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
async function clearPendingChanges(type: "workbook" | "audit") {
  const changes = (await loadPendingChanges()).filter((c) => c.type !== type);
  await savePendingChanges(changes);
}

/**
 * Sync pending changes to API (MySQL database)
 */
export async function syncPendingChanges(): Promise<number> {
  const changes = await loadPendingChanges();
  if (changes.length === 0) return 0;

  const apiAvailable = await checkApiAvailable();
  if (!apiAvailable) return 0;

  updateState({ status: "syncing" });

  let syncedCount = 0;
  const remaining: PendingChange[] = [];
  const headers = getHeaders();

  for (const change of changes) {
    try {
      let res: Response | null = null;
      if (change.type === "workbook") {
        let id = localStorage.getItem(WB_ID_KEY);
        if (id) {
          res = await fetch(`${API_BASE}/workbook/${id}`, {
            method: "PUT",
            headers,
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
            headers,
            body: JSON.stringify({ name: "nextTsarabaSheets", data: change.data }),
            signal: AbortSignal.timeout(10000),
          });
          if (res.ok) {
            const body = await res.json().catch(() => ({}));
            if (body.id) localStorage.setItem(WB_ID_KEY, body.id);
          }
        }
      } else {
        const all = Array.isArray(change.data) ? change.data : [];
        const lastSynced = getSyncedAuditTs();
        const pending = all.filter((e) => {
          const ts = (e as { ts?: unknown })?.ts;
          return typeof ts === "number" && ts > lastSynced;
        });
        res = await fetch(`${API_BASE}/audit`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            workbook_id: localStorage.getItem(WB_ID_KEY),
            entries: pending,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (res.ok && pending.length > 0) {
          const maxTs = Math.max(...pending.map((e) => (e as { ts: number }).ts));
          if (Number.isFinite(maxTs)) setSyncedAuditTs(maxTs);
        }
      }

      if (res?.ok) {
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
