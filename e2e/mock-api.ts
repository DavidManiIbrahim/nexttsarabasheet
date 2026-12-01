import type { Page, Route } from "@playwright/test";

export const API = "http://localhost:3000/api";

export type SavedCell = { address: string; value: string; format?: unknown };

/** In-memory stand-in for the PHP backend, shared across page reloads. */
export class MockApi {
  workbook: { id: string; data: unknown } | null = null;
  /** `${sheetId}|${date}` -> address -> cell */
  cells = new Map<string, Map<string, SavedCell>>();
  puts: { sheetId: string; date: string; cells: SavedCell[] }[] = [];

  cellsFor(sheetId: string, date: string): Map<string, SavedCell> {
    const key = `${sheetId}|${date}`;
    let m = this.cells.get(key);
    if (!m) {
      m = new Map();
      this.cells.set(key, m);
    }
    return m;
  }

  async install(page: Page) {
    await page.route(`${API}/**`, (route) => this.handle(route));
  }

  private async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^.*\/api/, "");
    const method = req.method();
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    };
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        headers,
        contentType: "application/json",
        body: JSON.stringify(body),
      });

    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    const body = (() => {
      try {
        return req.postDataJSON() as Record<string, unknown>;
      } catch {
        return {};
      }
    })();

    if (path === "/health") return json({ ok: true });
    if (path === "/auth/login" || path === "/auth/register") {
      return json({
        token: "e2e-token",
        user: { id: "u-e2e", name: "E2E Admin", email: String(body.email ?? ""), role: "admin" },
      });
    }
    if (path === "/audit") return json({ ok: true });

    if (path === "/workbook" && method === "GET") {
      return json({ data: this.workbook ? [{ id: this.workbook.id }] : [] });
    }
    if (path === "/workbook" && method === "POST") {
      this.workbook = { id: "1", data: body.data };
      return json({ id: "1" });
    }
    let m = path.match(/^\/workbook\/([^/]+)$/);
    if (m) {
      if (!this.workbook) return json({ error: "not found" }, 404);
      if (method === "PUT") this.workbook.data = body.data ?? this.workbook.data;
      return json({ data: { id: this.workbook.id, data: this.workbook.data } });
    }
    m = path.match(/^\/workbook\/([^/]+)\/audit$/);
    if (m) return json({ data: [] });

    m = path.match(/^\/workbook\/([^/]+)\/sheet\/([^/]+)\/cells\/dates$/);
    if (m) {
      const sheetId = decodeURIComponent(m[2]);
      const dates = [...this.cells.entries()]
        .filter(([k, v]) => k.startsWith(`${sheetId}|`) && v.size > 0)
        .map(([k]) => k.split("|")[1])
        .sort();
      return json({ dates });
    }
    m = path.match(/^\/workbook\/([^/]+)\/sheet\/([^/]+)\/cells$/);
    if (m) {
      const sheetId = decodeURIComponent(m[2]);
      if (method === "PUT") {
        const date = String(body.sheet_date);
        const cells = (body.cells as SavedCell[]) ?? [];
        this.puts.push({ sheetId, date, cells });
        const store = this.cellsFor(sheetId, date);
        for (const c of cells) store.set(c.address, c);
        return json({ ok: true });
      }
      const date = url.searchParams.get("date") ?? "";
      return json({ cells: [...this.cellsFor(sheetId, date).values()] });
    }
    return json({ error: `unmocked ${method} ${path}` }, 404);
  }
}
