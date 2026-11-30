import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import { useAuth } from "@/lib/auth/auth-store";
import { useWorkbook } from "@/lib/spreadsheet/workbook-store";
import {
  PERIODS,
  actionBreakdown,
  buildMonthlyLogs,
  buildSeries,
  computeKpis,
  prettyAction,
  sheetBreakdown,
  sheetKpis,
  sheetSeries,
  topUsersWithOthers,
  type Period,
} from "@/lib/analytics";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { cn } from "@/lib/utils";

const PIE_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--muted-foreground)",
];

const activityConfig = {
  admin: { label: "Admins", color: "var(--chart-1)" },
  user: { label: "Standard users", color: "var(--chart-2)" },
} satisfies ChartConfig;

const actionsConfig = {
  count: { label: "Events", color: "var(--chart-1)" },
} satisfies ChartConfig;

const usersConfig = {
  count: { label: "Events" },
} satisfies ChartConfig;

const sheetsConfig = {
  count: { label: "Events", color: "var(--chart-1)" },
  admin: { label: "Admins", color: "var(--chart-1)" },
  user: { label: "Standard users", color: "var(--chart-2)" },
} satisfies ChartConfig;

function EmptyState() {
  return (
    <div className="flex h-40 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-sm text-muted-foreground">
      <span>No activity recorded yet.</span>
      <span className="text-xs">Open the spreadsheet and start editing to see analytics.</span>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <Card className="p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{value}</p>
      {hint && <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}

export function AnalyticsPage() {
  const { workbook, audit } = useWorkbook();
  const { currentUser, isAdmin, signOut } = useAuth();
  const [period, setPeriod] = useState<Period>("daily");
  const [activeTab, setActiveTab] = useState<"analytics" | "monthly-logs" | "by-sheet">(
    "analytics",
  );
  const [expandedMonth, setExpandedMonth] = useState<string | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string | null>(null);

  const series = useMemo(() => buildSeries(period, audit), [period, audit]);
  const kpis = useMemo(() => computeKpis(workbook, audit), [workbook, audit]);
  const actions = useMemo(
    () =>
      actionBreakdown(audit)
        .slice(0, 7)
        .map((a) => ({ ...a, pretty: prettyAction(a.name) })),
    [audit],
  );
  const users = useMemo(() => topUsersWithOthers(audit, 5), [audit]);
  const recent = useMemo(() => audit.slice(0, 8), [audit]);
  const monthlyLogs = useMemo(() => buildMonthlyLogs(audit), [audit]);
  const sheets = useMemo(() => sheetBreakdown(audit), [audit]);
  const sheetsTop = useMemo(() => sheets.slice(0, 8), [sheets]);
  const selSheet = selectedSheet ?? sheets[0]?.sheet ?? null;
  const sheetStat = useMemo(
    () => sheets.find((s) => s.sheet === selSheet) ?? null,
    [sheets, selSheet],
  );
  const sheetSeriesData = useMemo(
    () => (selSheet ? sheetSeries(selSheet, period, audit) : []),
    [selSheet, period, audit],
  );
  const sheetKpi = useMemo(() => (selSheet ? sheetKpis(selSheet, audit) : null), [selSheet, audit]);
  const sheetRecent = useMemo(
    () => (selSheet ? audit.filter((e) => e.sheet === selSheet).slice(0, 8) : []),
    [selSheet, audit],
  );

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="flex items-center justify-between border-b border-border bg-card px-4 py-2">
        <div className="flex items-center gap-2">
          <Link to="/" className="rounded border border-border px-2 py-1 text-xs hover:bg-accent">
            ← nextTsarabaSheets
          </Link>
          <h1 className="text-sm font-semibold">Analytics</h1>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded bg-muted px-2 py-1 text-muted-foreground">
            {currentUser?.name} · {isAdmin ? "Admin" : "Standard user"}
          </span>
          <button
            onClick={signOut}
            className="rounded border border-border px-2 py-1 hover:bg-accent"
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Analytics</h2>
            <p className="text-sm text-muted-foreground">
              Spreadsheet activity derived from the audit log.
            </p>
          </div>
        </div>

        <div className="flex rounded-lg border border-border bg-muted p-0.5">
          <button
            onClick={() => setActiveTab("analytics")}
            className={cn(
              "rounded-md px-4 py-2 text-sm font-medium transition-colors",
              activeTab === "analytics"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Overview
          </button>
          <button
            onClick={() => setActiveTab("monthly-logs")}
            className={cn(
              "rounded-md px-4 py-2 text-sm font-medium transition-colors",
              activeTab === "monthly-logs"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Monthly Logs
          </button>
          <button
            onClick={() => setActiveTab("by-sheet")}
            className={cn(
              "rounded-md px-4 py-2 text-sm font-medium transition-colors",
              activeTab === "by-sheet"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            By Sheet
          </button>
        </div>

        {activeTab === "analytics" ? (
          <>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <div className="flex rounded-lg border border-border bg-muted p-0.5">
                {PERIODS.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setPeriod(p.id)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-sm transition-colors",
                      period === p.id
                        ? "bg-background font-medium text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
              <StatCard
                label="Total events"
                value={kpis.totalEvents}
                hint="all-time audit entries"
              />
              <StatCard label="Events today" value={kpis.eventsToday} />
              <StatCard label="Active users" value={kpis.activeUsers} />
              <StatCard
                label="Most active"
                value={kpis.mostActiveUser ?? "—"}
                hint={kpis.mostActiveUser ? "by events" : undefined}
              />
              <StatCard label="Sheets" value={kpis.sheets} />
              <StatCard
                label="Cells"
                value={kpis.cells}
                hint={`${kpis.rows} data rows · ${kpis.merges} merged range${kpis.merges === 1 ? "" : "s"}`}
              />
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Activity over time</CardTitle>
                <CardDescription>
                  Events grouped {period} — split between admins and standard users
                </CardDescription>
              </CardHeader>
              <CardContent>
                {audit.length === 0 ? (
                  <EmptyState />
                ) : (
                  <ChartContainer config={activityConfig} className="h-[300px] w-full">
                    <AreaChart data={series} margin={{ left: 12, right: 12 }}>
                      <defs>
                        <linearGradient id="fillAdmin" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--color-admin)" stopOpacity={0.8} />
                          <stop offset="95%" stopColor="var(--color-admin)" stopOpacity={0.1} />
                        </linearGradient>
                        <linearGradient id="fillUser" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--color-user)" stopOpacity={0.8} />
                          <stop offset="95%" stopColor="var(--color-user)" stopOpacity={0.1} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        minTickGap={16}
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        allowDecimals={false}
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Area
                        dataKey="admin"
                        type="natural"
                        stackId="1"
                        stroke="var(--color-admin)"
                        fill="url(#fillAdmin)"
                        strokeWidth={2}
                      />
                      <Area
                        dataKey="user"
                        type="natural"
                        stackId="1"
                        stroke="var(--color-user)"
                        fill="url(#fillUser)"
                        strokeWidth={2}
                      />
                      <ChartLegend content={<ChartLegendContent />} />
                    </AreaChart>
                  </ChartContainer>
                )}
              </CardContent>
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Top actions</CardTitle>
                  <CardDescription>Most frequent audit actions</CardDescription>
                </CardHeader>
                <CardContent>
                  {actions.length === 0 ? (
                    <EmptyState />
                  ) : (
                    <ChartContainer config={actionsConfig} className="h-[280px] w-full">
                      <BarChart data={actions} margin={{ top: 8, left: 12, right: 12 }}>
                        <CartesianGrid vertical={false} />
                        <XAxis
                          dataKey="pretty"
                          tickLine={false}
                          axisLine={false}
                          tickMargin={8}
                          interval={0}
                        />
                        <YAxis
                          tickLine={false}
                          axisLine={false}
                          tickMargin={8}
                          allowDecimals={false}
                        />
                        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
                        <Bar dataKey="count" fill="var(--color-count)" radius={4} />
                      </BarChart>
                    </ChartContainer>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Activity by user</CardTitle>
                  <CardDescription>Share of events per contributor</CardDescription>
                </CardHeader>
                <CardContent>
                  {users.length === 0 ? (
                    <EmptyState />
                  ) : (
                    <>
                      <ChartContainer config={usersConfig} className="h-[240px] w-full">
                        <PieChart>
                          <Pie
                            data={users}
                            dataKey="count"
                            nameKey="name"
                            innerRadius={55}
                            outerRadius={95}
                            paddingAngle={2}
                            strokeWidth={2}
                          >
                            {users.map((_, i) => (
                              <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                            ))}
                          </Pie>
                          <ChartTooltip content={<ChartTooltipContent />} />
                        </PieChart>
                      </ChartContainer>
                      <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
                        {users.map((u, i) => (
                          <span key={u.name} className="flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }}
                            />
                            {u.name}
                            <span className="text-muted-foreground">({u.count})</span>
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Recent activity</CardTitle>
                <CardDescription>Latest audit events</CardDescription>
              </CardHeader>
              <CardContent>
                {recent.length === 0 ? (
                  <EmptyState />
                ) : (
                  <ul className="divide-y divide-border">
                    {recent.map((e) => (
                      <li
                        key={e.id}
                        className="grid gap-1 py-2 text-xs sm:grid-cols-[9rem_8rem_9rem_1fr] sm:gap-2"
                      >
                        <span className="text-muted-foreground">
                          {new Date(e.ts).toLocaleString()}
                        </span>
                        <span className="font-medium text-foreground">{e.userName}</span>
                        <span className="font-mono text-muted-foreground">{e.action}</span>
                        <span className="truncate text-foreground" title={e.detail}>
                          {e.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </>
        ) : activeTab === "monthly-logs" ? (
          /* Monthly Logs Tab */
          <div className="space-y-4">
            {monthlyLogs.length === 0 ? (
              <EmptyState />
            ) : (
              <div className="space-y-3">
                {monthlyLogs.map((log) => (
                  <Card key={log.month}>
                    <button
                      onClick={() =>
                        setExpandedMonth(expandedMonth === log.month ? null : log.month)
                      }
                      className="flex w-full items-center justify-between p-4 text-left"
                    >
                      <div className="flex items-center gap-4">
                        <div className="text-lg font-semibold text-foreground">{log.label}</div>
                        <div className="flex items-center gap-3 text-sm text-muted-foreground">
                          <span className="rounded bg-primary/10 px-2 py-0.5 text-primary font-medium">
                            {log.total} event{log.total === 1 ? "" : "s"}
                          </span>
                          <span>{log.admin} admin</span>
                          <span>{log.user} user</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {log.topUser && (
                          <span className="text-xs text-muted-foreground">
                            Top: <span className="font-medium text-foreground">{log.topUser}</span>
                          </span>
                        )}
                        <span
                          className={cn(
                            "text-muted-foreground transition-transform",
                            expandedMonth === log.month && "rotate-180",
                          )}
                        >
                          ▼
                        </span>
                      </div>
                    </button>
                    {expandedMonth === log.month && (
                      <div className="border-t border-border">
                        <div className="max-h-[400px] overflow-y-auto">
                          <table className="w-full text-xs">
                            <thead className="sticky top-0 bg-muted">
                              <tr>
                                <th className="px-4 py-2 text-left font-medium text-muted-foreground">
                                  Time
                                </th>
                                <th className="px-4 py-2 text-left font-medium text-muted-foreground">
                                  User
                                </th>
                                <th className="px-4 py-2 text-left font-medium text-muted-foreground">
                                  Role
                                </th>
                                <th className="px-4 py-2 text-left font-medium text-muted-foreground">
                                  Action
                                </th>
                                <th className="px-4 py-2 text-left font-medium text-muted-foreground">
                                  Detail
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {log.entries.map((e) => (
                                <tr key={e.id} className="hover:bg-muted/50">
                                  <td className="px-4 py-2 text-muted-foreground whitespace-nowrap">
                                    {new Date(e.ts).toLocaleString()}
                                  </td>
                                  <td className="px-4 py-2 font-medium text-foreground">
                                    {e.userName}
                                  </td>
                                  <td className="px-4 py-2">
                                    <span
                                      className={cn(
                                        "rounded px-1.5 py-0.5 text-xs font-medium",
                                        e.role === "admin"
                                          ? "bg-primary/10 text-primary"
                                          : "bg-muted text-muted-foreground",
                                      )}
                                    >
                                      {e.role}
                                    </span>
                                  </td>
                                  <td className="px-4 py-2 font-mono text-muted-foreground">
                                    {e.action}
                                  </td>
                                  <td
                                    className="px-4 py-2 text-foreground max-w-[300px] truncate"
                                    title={e.detail}
                                  >
                                    {e.detail}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* By Sheet Tab */
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-end gap-3">
              <div className="flex rounded-lg border border-border bg-muted p-0.5">
                {PERIODS.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setPeriod(p.id)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-sm transition-colors",
                      period === p.id
                        ? "bg-background font-medium text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <Card>
              <CardHeader>
                <CardTitle>Activity by page</CardTitle>
                <CardDescription>
                  Audit events attributed to each sheet — pick a page to see its stats and chart
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {sheets.length === 0 ? (
                  <EmptyState />
                ) : (
                  <>
                    <ChartContainer config={sheetsConfig} className="h-[260px] w-full">
                      <BarChart data={sheetsTop} margin={{ top: 8, left: 12, right: 12 }}>
                        <CartesianGrid vertical={false} />
                        <XAxis
                          dataKey="sheet"
                          tickLine={false}
                          axisLine={false}
                          tickMargin={8}
                          interval={0}
                        />
                        <YAxis
                          tickLine={false}
                          axisLine={false}
                          tickMargin={8}
                          allowDecimals={false}
                        />
                        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
                        <Bar dataKey="count" fill="var(--color-count)" radius={4} />
                      </BarChart>
                    </ChartContainer>
                    <div className="flex flex-wrap gap-2">
                      {sheets.map((s) => (
                        <button
                          key={s.sheet}
                          onClick={() => setSelectedSheet(selSheet === s.sheet ? null : s.sheet)}
                          className={cn(
                            "flex items-center gap-2 rounded border border-border px-2 py-1 text-xs transition-colors",
                            selSheet === s.sheet
                              ? "bg-primary text-primary-foreground"
                              : "hover:bg-accent",
                          )}
                        >
                          <span className="max-w-[220px] truncate font-medium">{s.sheet}</span>
                          <span
                            className={cn(
                              "rounded px-1.5 py-0.5 tabular-nums",
                              selSheet === s.sheet
                                ? "bg-primary-foreground/20"
                                : "bg-muted text-muted-foreground",
                            )}
                          >
                            {s.count}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {sheetStat && sheetKpi && (
              <Card>
                <CardHeader>
                  <CardTitle>{sheetStat.sheet}</CardTitle>
                  <CardDescription>Stats and activity for this page</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                    <StatCard label="Events" value={sheetKpi.totalEvents} />
                    <StatCard label="Events today" value={sheetKpi.eventsToday} />
                    <StatCard label="Active users" value={sheetKpi.activeUsers} />
                    <StatCard
                      label="Most active"
                      value={sheetKpi.mostActiveUser ?? "—"}
                      hint={sheetKpi.mostActiveUser ? "by events" : undefined}
                    />
                  </div>
                  <ChartContainer config={activityConfig} className="h-[240px] w-full">
                    <AreaChart data={sheetSeriesData} margin={{ left: 12, right: 12 }}>
                      <defs>
                        <linearGradient id="fillSheetAdmin" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--color-admin)" stopOpacity={0.8} />
                          <stop offset="95%" stopColor="var(--color-admin)" stopOpacity={0.1} />
                        </linearGradient>
                        <linearGradient id="fillSheetUser" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--color-user)" stopOpacity={0.8} />
                          <stop offset="95%" stopColor="var(--color-user)" stopOpacity={0.1} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        minTickGap={16}
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        allowDecimals={false}
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Area
                        dataKey="admin"
                        type="natural"
                        stackId="1"
                        stroke="var(--color-admin)"
                        fill="url(#fillSheetAdmin)"
                        strokeWidth={2}
                      />
                      <Area
                        dataKey="user"
                        type="natural"
                        stackId="1"
                        stroke="var(--color-user)"
                        fill="url(#fillSheetUser)"
                        strokeWidth={2}
                      />
                      <ChartLegend content={<ChartLegendContent />} />
                    </AreaChart>
                  </ChartContainer>
                  {sheetRecent.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-medium text-muted-foreground">
                        Recent activity on this page
                      </p>
                      <ul className="divide-y divide-border">
                        {sheetRecent.map((e) => (
                          <li
                            key={e.id}
                            className="grid gap-1 py-2 text-xs sm:grid-cols-[9rem_8rem_1fr] sm:gap-2"
                          >
                            <span className="text-muted-foreground">
                              {new Date(e.ts).toLocaleString()}
                            </span>
                            <span className="font-medium text-foreground">{e.userName}</span>
                            <span className="truncate text-foreground" title={e.detail}>
                              {e.detail}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
