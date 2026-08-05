/**
 * Sync Service - Hybrid API/localStorage with offline support
 * 
 * Strategy:
 * 1. Try API first (primary)
 * 2. Fall back to localStorage if API fails
 * 3. Queue changes for later sync when API becomes available
 * 4. Show sync status to user
 */

const WB_KEY = "sheets.workbook.v9";
const AUDIT_KEY = "sheets.audit.v1";
const PENDING_KEY = "sheets.pending.sync";
// In dev, connect directly to mock API on port 8080. In production, use relative /api path.
const API_BASE = typeof window !== "undefined" && window.location.port === "5173"
  ? "http://localhost:8080/api"
  : "/api";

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
 * Load pending changes from localStorage
 */
function loadPendingChanges(): PendingChange[] {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Save pending changes to localStorage
 */
function savePendingChanges(changes: PendingChange[]) {
  localStorage.setItem(PENDING_KEY, JSON.stringify(changes));
  updateState({ pendingChanges: changes.length });
}

/**
 * Add a change to the pending queue
 */
function addPendingChange(type: "workbook" | "audit", data: unknown) {
  const changes = loadPendingChanges();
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
    const raw = localStorage.getItem("sheets.session.v1");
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

/**
 * Save workbook to API (MySQL database)
 */
async function saveToApi(workbook: unknown, audit: unknown): Promise<{ ok: boolean; error?: string }> {
  try {
    // Try to get existing workbook first
    const getRes = await fetch(`${API_BASE}/workbook`, {
      method: "GET",
      headers: getHeaders(),
      signal: AbortSignal.timeout(5000),
    });
    
    if (getRes.ok) {
      // Workbook exists, update it
      const res = await fetch(`${API_BASE}/workbook/current`, {
        method: "PUT",
        headers: getHeaders(),
        body: JSON.stringify({ data: workbook }),
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) return { ok: true };
      const body = await res.json().catch(() => ({}));
      return { ok: false, error: body.error || `Server returned ${res.status}` };
    } else if (getRes.status === 401) {
      // Not authenticated - token expired or invalid
      localStorage.removeItem("sheets.auth.token");
      return { ok: false, error: "Not logged in — please sign in again" };
    } else {
      // Create new workbook
      const res = await fetch(`${API_BASE}/workbook`, {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({ name: "My Workbook", data: workbook }),
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) return { ok: true };
      const body = await res.json().catch(() => ({}));
      return { ok: false, error: body.error || `Server returned ${res.status}` };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('timeout')) return { ok: false, error: 'Server timed out — data is too large' };
    if (msg.includes('fetch')) return { ok: false, error: 'Cannot reach API server' };
    return { ok: false, error: msg };
  }
}

/**
 * Load workbook from API (MySQL database)
 */
async function loadFromApi(): Promise<{ workbook: unknown; audit: unknown } | null> {
  try {
    // Load workbook data
    const wbRes = await fetch(`${API_BASE}/workbook`, {
      method: "GET",
      headers: getHeaders(),
      signal: AbortSignal.timeout(5000),
    });
    if (!wbRes.ok) return null;
    const wbData = await wbRes.json();
    
    // Load audit log
    const auditRes = await fetch(`${API_BASE}/audit`, {
      method: "GET",
      headers: getHeaders(),
      signal: AbortSignal.timeout(5000),
    });
    const auditData = auditRes.ok ? await auditRes.json() : [];
    
    return {
      workbook: wbData.data ?? wbData,
      audit: auditData,
    };
  } catch {
    return null;
  }
}

/**
 * Save workbook - tries API first, falls back to localStorage
 */
export async function saveWorkbook(
  workbook: unknown,
  audit: unknown
): Promise<{ synced: boolean; error?: string }> {
  updateState({ status: "syncing", error: null });

  // Always save to localStorage first (immediate persistence)
  try {
    localStorage.setItem(WB_KEY, JSON.stringify(workbook));
    localStorage.setItem(AUDIT_KEY, JSON.stringify(audit));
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
      clearPendingChanges("workbook");
      return { synced: true };
    }
    // API save failed with specific error
    addPendingChange("workbook", workbook);
    addPendingChange("audit", audit);
    updateState({
      status: "error",
      error: result.error || "API save failed",
    });
    return { synced: false, error: result.error || "API save failed — saved locally" };
  }

  // API not available - queue for later sync
  addPendingChange("workbook", workbook);
  addPendingChange("audit", audit);
  updateState({
    status: "offline",
    error: "Working offline",
  });
  
  return { synced: false, error: "Saved locally — API offline" };
}

/**
 * Load workbook - tries API first, falls back to localStorage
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
      // Save to localStorage as backup
      localStorage.setItem(WB_KEY, JSON.stringify(data.workbook));
      localStorage.setItem(AUDIT_KEY, JSON.stringify(data.audit));
      updateState({
        status: "synced",
        lastSynced: Date.now(),
        error: null,
      });
      return { ...data, source: "api" };
    }
  }

  // Fall back to localStorage
  try {
    const rawWb = localStorage.getItem(WB_KEY);
    const rawAudit = localStorage.getItem(AUDIT_KEY);
    const workbook = rawWb ? JSON.parse(rawWb) : null;
    const audit = rawAudit ? JSON.parse(rawAudit) : [];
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
function clearPendingChanges(type: "workbook" | "audit") {
  const changes = loadPendingChanges();
  const filtered = changes.filter((c) => c.type !== type);
  savePendingChanges(filtered);
}

/**
 * Sync pending changes to API (MySQL database)
 */
export async function syncPendingChanges(): Promise<number> {
  const changes = loadPendingChanges();
  if (changes.length === 0) return 0;

  const apiAvailable = await checkApiAvailable();
  if (!apiAvailable) return 0;

  updateState({ status: "syncing" });

  let syncedCount = 0;
  const remaining: PendingChange[] = [];

  for (const change of changes) {
    try {
      const res = await fetch(`${API_BASE}/workbook/current`, {
        method: "PUT",
        headers: getHeaders(),
        body: JSON.stringify({ data: change.data }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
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
  savePendingChanges(final);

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
  // Check initial API status
  const apiAvailable = await checkApiAvailable();
  updateState({
    status: apiAvailable ? "synced" : "offline",
    error: apiAvailable ? null : "Working offline",
  });

  // Start periodic sync
  startPeriodicSync();
}
