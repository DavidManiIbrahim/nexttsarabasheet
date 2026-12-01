import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { collections, getDb, type AuditDoc, type UserDoc } from "./db";

/**
 * REST API backed by MongoDB. Same endpoints and response shapes as the old PHP
 * backend, so the frontend (sync-service.ts, auth-store.tsx) is unchanged:
 *
 *   GET  /health
 *   POST /auth/register          { name, email, password }       -> { token, user }
 *   POST /auth/login             { email, password }             -> { token, user }
 *   GET  /workbook                                               -> { data: [{ id, name }] }
 *   POST /workbook               { name, data }                  -> { id }
 *   GET  /workbook/:id                                           -> { data: { id, name, data } }
 *   PUT  /workbook/:id           { data }
 *   GET  /workbook/:id/audit                                     -> { data: [...] }
 *   POST /audit                  { workbook_id, entries }
 *   PUT  /workbook/:id/sheet/:sheetId/cells  { sheet_date, cells: [{ address, value, format }] }
 *   GET  /workbook/:id/sheet/:sheetId/cells?date=YYYY-MM-DD      -> { cells }
 *   GET  /workbook/:id/sheet/:sheetId/cells/dates                -> { dates }
 */

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const SESSION_DAYS = 30;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CELLS_PER_SAVE = 5000;
const MAX_AUDIT_PER_POST = 500;

type PublicUser = { id: string; name: string; email: string; role: "admin" | "user" };

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, keyHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = await scryptAsync(password, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(expected, actual);
}

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

const publicUser = (u: UserDoc): PublicUser => ({
  id: u._id,
  name: u.name,
  email: u.email,
  role: u.role,
});

type Ctx = { db: Awaited<ReturnType<typeof getDb>>; c: ReturnType<typeof collections> };

async function issueSession(ctx: Ctx, user: UserDoc) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  await ctx.c.sessions.insertOne({
    _id: tokenHash(token),
    userId: user._id,
    createdAt: now,
    expiresAt: new Date(now.getTime() + SESSION_DAYS * 86_400_000),
  });
  return { token, user: publicUser(user) };
}

async function requireUser(ctx: Ctx, request: Request): Promise<UserDoc> {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) throw new HttpError(401, "Not logged in");
  const session = await ctx.c.sessions.findOne({ _id: tokenHash(token) });
  if (!session || session.expiresAt < new Date()) throw new HttpError(401, "Not logged in");
  const user = await ctx.c.users.findOne({ _id: session.userId });
  if (!user) throw new HttpError(401, "Not logged in");
  return user;
}

async function register(ctx: Ctx, request: Request) {
  const body = await readBody(request);
  const name = str(body.name).trim();
  const email = str(body.email).trim().toLowerCase();
  const password = str(body.password);
  if (!name) throw new HttpError(400, "Enter your name.");
  if (!email.includes("@")) throw new HttpError(400, "Enter a valid email.");
  if (password.length < 6) throw new HttpError(400, "Password must be at least 6 characters.");
  // The client-sent role is ignored: the first account bootstraps the admin,
  // everyone else signs up as a standard user.
  const role = (await ctx.c.users.estimatedDocumentCount()) === 0 ? "admin" : "user";
  const user: UserDoc = {
    _id: randomUUID(),
    name,
    email,
    passwordHash: await hashPassword(password),
    role,
    createdAt: new Date(),
  };
  try {
    await ctx.c.users.insertOne(user);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new HttpError(409, "That email already exists.");
    }
    throw err;
  }
  return json(await issueSession(ctx, user), 201);
}

async function login(ctx: Ctx, request: Request) {
  const body = await readBody(request);
  const email = str(body.email).trim().toLowerCase();
  const password = str(body.password);
  const user = email ? await ctx.c.users.findOne({ email }) : null;
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new HttpError(401, "Invalid email or password.");
  }
  return json(await issueSession(ctx, user));
}

async function requireWorkbook(ctx: Ctx, id: string) {
  const wb = await ctx.c.workbooks.findOne({ _id: id });
  if (!wb) throw new HttpError(404, "Workbook not found");
  return wb;
}

async function saveCells(
  ctx: Ctx,
  user: UserDoc,
  workbookId: string,
  sheetId: string,
  request: Request,
) {
  await requireWorkbook(ctx, workbookId);
  const body = await readBody(request);
  const date = str(body.sheet_date);
  if (!DAY_RE.test(date)) throw new HttpError(400, "sheet_date must be YYYY-MM-DD");
  const cells = Array.isArray(body.cells) ? body.cells : [];
  if (cells.length > MAX_CELLS_PER_SAVE) throw new HttpError(413, "Too many cells in one save");
  const now = new Date();
  const ops = cells
    .map((raw) => (raw ?? {}) as Record<string, unknown>)
    .filter((c) => /^[A-Z]{1,3}[1-9]\d{0,6}$/.test(str(c.address)))
    .map((c) => {
      const filter = { workbookId, sheetId, date, address: str(c.address) };
      const value = c.value == null ? "" : String(c.value);
      const format = c.format ?? null;
      // A cleared cell with no formatting is removed, so it no longer counts
      // as data for that day.
      if (value === "" && format == null) return { deleteOne: { filter } };
      return {
        updateOne: {
          filter,
          update: { $set: { value, format, updatedBy: user._id, updatedAt: now } },
          upsert: true,
        },
      };
    });
  if (ops.length > 0) await ctx.c.cells.bulkWrite(ops, { ordered: false });
  return json({ ok: true, saved: ops.length });
}

async function postAudit(ctx: Ctx, user: UserDoc, request: Request) {
  const body = await readBody(request);
  const workbookId = body.workbook_id == null ? null : String(body.workbook_id);
  const entries = (Array.isArray(body.entries) ? body.entries : []).slice(0, MAX_AUDIT_PER_POST);
  const docs: AuditDoc[] = entries.map((raw) => {
    const e = (raw ?? {}) as Record<string, unknown>;
    const ts = typeof e.ts === "number" ? e.ts : Date.now();
    return {
      _id: str(e.id) || randomUUID(),
      workbook_id: workbookId,
      // The acting user comes from the session, not from the client payload.
      user_id: user._id,
      user_name: user.name,
      user_role: user.role,
      action: str(e.action).slice(0, 100),
      detail: str(e.detail).slice(0, 2000),
      sheet: e.sheet ? str(e.sheet).slice(0, 200) : null,
      created_at: ts,
    };
  });
  if (docs.length > 0) {
    // Insert-if-absent by entry id: a retried push never duplicates or rewrites the log.
    await ctx.c.audit.bulkWrite(
      docs.map(({ _id, ...rest }) => ({
        updateOne: { filter: { _id }, update: { $setOnInsert: rest }, upsert: true },
      })),
      { ordered: false },
    );
  }
  return json({ ok: true, saved: docs.length });
}

async function route(ctx: Ctx, request: Request, path: string, url: URL): Promise<Response> {
  const method = request.method.toUpperCase();
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);

  if (parts[0] === "health" && parts.length === 1) {
    await ctx.db.command({ ping: 1 });
    return json({ ok: true });
  }
  if (parts[0] === "auth" && parts.length === 2 && method === "POST") {
    if (parts[1] === "register") return register(ctx, request);
    if (parts[1] === "login") return login(ctx, request);
  }

  const user = await requireUser(ctx, request);

  if (parts[0] === "audit" && parts.length === 1 && method === "POST") {
    return postAudit(ctx, user, request);
  }

  if (parts[0] !== "workbook") throw new HttpError(404, "Not found");

  // /workbook
  if (parts.length === 1) {
    if (method === "GET") {
      // The app runs a single shared workbook.
      const list = await ctx.c.workbooks
        .find({}, { projection: { name: 1, updatedAt: 1 } })
        .sort({ createdAt: 1 })
        .limit(1)
        .toArray();
      return json({
        data: list.map((w) => ({ id: w._id, name: w.name, updated_at: w.updatedAt })),
      });
    }
    if (method === "POST") {
      // Never create a second workbook: hand back the existing one if present.
      const existing = await ctx.c.workbooks.findOne({}, { sort: { createdAt: 1 } });
      if (existing) return json({ id: existing._id });
      const body = await readBody(request);
      const now = new Date();
      const id = randomUUID();
      await ctx.c.workbooks.insertOne({
        _id: id,
        name: str(body.name) || "nextTsarabaSheets",
        data: body.data ?? {},
        createdBy: user._id,
        createdAt: now,
        updatedAt: now,
      });
      return json({ id }, 201);
    }
  }

  const workbookId = parts[1];

  // /workbook/:id
  if (parts.length === 2) {
    if (method === "GET") {
      const wb = await requireWorkbook(ctx, workbookId);
      return json({ data: { id: wb._id, name: wb.name, data: wb.data } });
    }
    if (method === "PUT") {
      const body = await readBody(request);
      const res = await ctx.c.workbooks.updateOne(
        { _id: workbookId },
        { $set: { data: body.data ?? {}, updatedAt: new Date() } },
      );
      if (res.matchedCount === 0) throw new HttpError(404, "Workbook not found");
      return json({ ok: true });
    }
  }

  // /workbook/:id/audit
  if (parts.length === 3 && parts[2] === "audit" && method === "GET") {
    await requireWorkbook(ctx, workbookId);
    const rows = await ctx.c.audit
      .find({ workbook_id: workbookId })
      .sort({ created_at: -1 })
      .limit(500)
      .toArray();
    return json({ data: rows.map(({ _id, ...rest }) => ({ id: _id, ...rest })) });
  }

  // /workbook/:id/sheet/:sheetId/cells[/dates]
  if (parts.length >= 5 && parts[2] === "sheet" && parts[4] === "cells") {
    const sheetId = parts[3];
    if (parts.length === 6 && parts[5] === "dates" && method === "GET") {
      const dates = await ctx.c.cells.distinct("date", {
        workbookId,
        sheetId,
        value: { $ne: "" },
      });
      return json({ dates: dates.map(String).sort() });
    }
    if (parts.length === 5 && method === "PUT") {
      return saveCells(ctx, user, workbookId, sheetId, request);
    }
    if (parts.length === 5 && method === "GET") {
      const date = url.searchParams.get("date") ?? "";
      if (!DAY_RE.test(date)) throw new HttpError(400, "date must be YYYY-MM-DD");
      const rows = await ctx.c.cells
        .find({ workbookId, sheetId, date }, { projection: { address: 1, value: 1, format: 1 } })
        .toArray();
      return json({
        cells: rows.map((r) => ({ address: r.address, value: r.value, format: r.format ?? null })),
      });
    }
  }

  throw new HttpError(404, "Not found");
}

/** Entry point for src/routes/api/$.ts. `path` is everything after /api. */
export async function handleApi(request: Request, path: string): Promise<Response> {
  const url = new URL(request.url);
  let ctx: Ctx;
  try {
    const db = await getDb();
    ctx = { db, c: collections(db) };
  } catch (err) {
    console.error("[api] MongoDB unavailable:", (err as Error).message);
    return json({ error: "Database unavailable" }, 503);
  }
  try {
    return await route(ctx, request, path, url);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    console.error("[api]", request.method, path, err);
    return json({ error: "Server error" }, 500);
  }
}
