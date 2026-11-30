import type { AuditEntry, Role, Workbook } from "@/lib/spreadsheet/types";

export type Period = "daily" | "weekly" | "monthly" | "yearly";

export const PERIODS: { id: Period; label: string }[] = [
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
  { id: "yearly", label: "Yearly" },
];

const BUCKET_COUNT: Record<Period, number> = {
  daily: 30,
  weekly: 12,
  monthly: 12,
  yearly: 10,
};

export type SeriesPoint = {
  key: string;
  label: string;
  total: number;
  admin: number;
  user: number;
};

export type NameCount = { name: string; count: number };

export type SheetStat = {
  sheet: string;
  count: number;
  admin: number;
  user: number;
  last: number;
};

export type SheetKpis = {
  totalEvents: number;
  eventsToday: number;
  activeUsers: number;
  mostActiveUser: string | null;
};

export type UserStat = {
  userId: string;
  name: string;
  role: Role;
  count: number;
};

export type Kpis = {
  totalEvents: number;
  eventsToday: number;
  activeUsers: number;
  mostActiveUser: string | null;
  sheets: number;
  rows: number;
  cells: number;
  merges: number;
};

function periodStart(period: Period, d: Date): Date {
  const base = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (period === "weekly") {
    const monday = (base.getDay() + 6) % 7;
    return new Date(base.getFullYear(), base.getMonth(), base.getDate() - monday);
  }
  if (period === "monthly") return new Date(base.getFullYear(), base.getMonth(), 1);
  if (period === "yearly") return new Date(base.getFullYear(), 0, 1);
  return base;
}

function stepBack(period: Period, d: Date): Date {
  if (period === "yearly") return new Date(d.getFullYear() - 1, d.getMonth(), d.getDate());
  if (period === "monthly") return new Date(d.getFullYear(), d.getMonth() - 1, d.getDate());
  if (period === "weekly") return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
}

function bucketKey(period: Period, d: Date): string {
  const s = periodStart(period, d);
  if (period === "yearly") return String(s.getFullYear());
  if (period === "monthly") {
    return `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, "0")}`;
  }
  return `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, "0")}-${String(
    s.getDate(),
  ).padStart(2, "0")}`;
}

function bucketLabel(period: Period, d: Date): string {
  const s = periodStart(period, d);
  if (period === "yearly") return String(s.getFullYear());
  if (period === "monthly") {
    return s.toLocaleDateString(undefined, { month: "short", year: "2-digit" });
  }
  return s.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function buildSeries(period: Period, audit: AuditEntry[]): SeriesPoint[] {
  const counts = new Map<string, { total: number; admin: number; user: number }>();
  for (const e of audit) {
    const k = bucketKey(period, new Date(e.ts));
    const c = counts.get(k) ?? { total: 0, admin: 0, user: 0 };
    c.total += 1;
    if (e.role === "admin") c.admin += 1;
    else c.user += 1;
    counts.set(k, c);
  }
  const out: SeriesPoint[] = [];
  let cursor = periodStart(period, new Date());
  for (let i = 0; i < BUCKET_COUNT[period]; i++) {
    const k = bucketKey(period, cursor);
    const c = counts.get(k);
    out.push({
      key: k,
      label: bucketLabel(period, cursor),
      total: c?.total ?? 0,
      admin: c?.admin ?? 0,
      user: c?.user ?? 0,
    });
    cursor = stepBack(period, cursor);
  }
  out.reverse();
  return out;
}

/** "sheet.create" → "Sheet create" (readable chart labels). */
export function prettyAction(action: string): string {
  const label = action.split(".").join(" ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function actionBreakdown(audit: AuditEntry[]): NameCount[] {
  const map = new Map<string, number>();
  for (const e of audit) map.set(e.action, (map.get(e.action) ?? 0) + 1);
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

export function userBreakdown(audit: AuditEntry[]): UserStat[] {
  const map = new Map<string, UserStat>();
  for (const e of audit) {
    const cur = map.get(e.userId) ?? { userId: e.userId, name: e.userName, role: e.role, count: 0 };
    cur.name = e.userName;
    cur.role = e.role;
    cur.count += 1;
    map.set(e.userId, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

export function topUsersWithOthers(audit: AuditEntry[], max = 5): NameCount[] {
  const all = userBreakdown(audit);
  const top = all.slice(0, max).map((u) => ({ name: u.name, count: u.count }));
  const rest = all.slice(max).reduce((n, u) => n + u.count, 0);
  return rest > 0 ? [...top, { name: "Others", count: rest }] : top;
}

/** Per-sheet (per-page) event counts, most active first. */
export function sheetBreakdown(audit: AuditEntry[]): SheetStat[] {
  const map = new Map<string, SheetStat>();
  for (const e of audit) {
    if (!e.sheet) continue;
    const cur = map.get(e.sheet) ?? { sheet: e.sheet, count: 0, admin: 0, user: 0, last: 0 };
    cur.count += 1;
    if (e.role === "admin") cur.admin += 1;
    else cur.user += 1;
    if (e.ts > cur.last) cur.last = e.ts;
    map.set(e.sheet, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

/** Activity series for a single sheet over the given period. */
export function sheetSeries(sheet: string, period: Period, audit: AuditEntry[]): SeriesPoint[] {
  return buildSeries(
    period,
    audit.filter((e) => e.sheet === sheet),
  );
}

/** High-level stats for a single sheet. */
export function sheetKpis(sheet: string, audit: AuditEntry[]): SheetKpis {
  const filtered = audit.filter((e) => e.sheet === sheet);
  const today = bucketKey("daily", new Date());
  const users = userBreakdown(filtered);
  return {
    totalEvents: filtered.length,
    eventsToday: filtered.filter((e) => bucketKey("daily", new Date(e.ts)) === today).length,
    activeUsers: users.length,
    mostActiveUser: users[0]?.name ?? null,
  };
}

export function computeKpis(workbook: Workbook, audit: AuditEntry[]): Kpis {
  const today = bucketKey("daily", new Date());
  const eventsToday = audit.filter((e) => bucketKey("daily", new Date(e.ts)) === today).length;
  const users = userBreakdown(audit);
  const rows = workbook.sheets.reduce((n, s) => n + s.rowCount, 0);
  const cells = workbook.sheets.reduce((n, s) => n + Object.keys(s.cells).length, 0);
  const merges = workbook.sheets.reduce((n, s) => n + (s.merges?.length ?? 0), 0);
  return {
    totalEvents: audit.length,
    eventsToday,
    activeUsers: users.length,
    mostActiveUser: users[0]?.name ?? null,
    sheets: workbook.sheets.length,
    rows,
    cells,
    merges,
  };
}

export type MonthlyLog = {
  month: string;
  label: string;
  total: number;
  admin: number;
  user: number;
  topUser: string | null;
  topAction: string | null;
  entries: AuditEntry[];
};

export function buildMonthlyLogs(audit: AuditEntry[]): MonthlyLog[] {
  const map = new Map<string, MonthlyLog>();

  for (const e of audit) {
    const d = new Date(e.ts);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString(undefined, { month: "long", year: "numeric" });

    if (!map.has(key)) {
      map.set(key, {
        month: key,
        label,
        total: 0,
        admin: 0,
        user: 0,
        topUser: null,
        topAction: null,
        entries: [],
      });
    }
    const m = map.get(key)!;
    m.total += 1;
    if (e.role === "admin") m.admin += 1;
    else m.user += 1;
    m.entries.push(e);
  }

  // Compute top user & action per month
  for (const m of map.values()) {
    const userCounts = new Map<string, number>();
    const actionCounts = new Map<string, number>();
    for (const e of m.entries) {
      userCounts.set(e.userName, (userCounts.get(e.userName) ?? 0) + 1);
      actionCounts.set(e.action, (actionCounts.get(e.action) ?? 0) + 1);
    }
    let maxUser = 0;
    for (const [name, count] of userCounts) {
      if (count > maxUser) {
        maxUser = count;
        m.topUser = name;
      }
    }
    let maxAction = 0;
    for (const [action, count] of actionCounts) {
      if (count > maxAction) {
        maxAction = count;
        m.topAction = action;
      }
    }
    // Sort entries newest-first
    m.entries.sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());
  }

  return [...map.values()].sort((a, b) => b.month.localeCompare(a.month));
}
