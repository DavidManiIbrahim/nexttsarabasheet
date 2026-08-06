/**
 * Mock API Server — mirrors the PHP/MySQL backend (api/index.php) so the
 * frontend can be developed against it and the "database" survives restarts.
 *
 * Usage:
 *   node mock-server.js
 *
 * Endpoints (identical to the PHP API):
 *   POST /api/auth/register        Register (first user becomes admin)
 *   POST /api/auth/login           Login
 *   GET  /api/health               Health check
 *   GET  /api/workbook             List workbooks for the user
 *   GET  /api/workbook/{id}        Get one workbook (id, name, data)
 *   POST /api/workbook             Create a workbook
 *   PUT  /api/workbook/{id}        Update a workbook (name and/or data)
 *   GET  /api/workbook/{id}/audit  Get audit entries for a workbook
 *   POST /api/audit                Append audit entries
 */

import http from 'http';
import { randomUUID } from 'crypto';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_FILE = join(__dirname, 'db.json');

const PORT = 8081;

const EMPTY_DB = {
  users: [],
  workbooks: [],
  audit_log: [],
  sessions: {},
};

function loadDb() {
  try {
    if (existsSync(DB_FILE)) {
      const parsed = JSON.parse(readFileSync(DB_FILE, 'utf8'));
      return {
        users: parsed.users ?? [],
        workbooks: parsed.workbooks ?? [],
        audit_log: parsed.audit_log ?? [],
        sessions: parsed.sessions ?? {},
      };
    }
  } catch (e) {
    console.error('Failed to load db.json, starting empty:', e.message);
  }
  return structuredClone(EMPTY_DB);
}

const db = loadDb();

function persist() {
  try {
    writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
  } catch (e) {
    console.error('Failed to persist db.json:', e.message);
  }
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sendJSON(res, data, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(data));
}

function authenticate(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return db.sessions[authHeader.slice(7)] || null;
}

function createSession(user) {
  const token = randomUUID();
  db.sessions[token] = { id: user.id, name: user.name, email: user.email, role: user.role };
  persist();
  return token;
}

async function handleRegister(req, res) {
  const body = await parseBody(req);
  if (db.users.find((u) => u.email === body.email)) {
    sendJSON(res, { error: 'Email already registered' }, 400);
    return;
  }

  const user = {
    id: `u-${randomUUID().slice(0, 8)}`,
    email: body.email,
    name: body.name || body.email.split('@')[0],
    password: body.password,
    // First registered user becomes admin so the app can be bootstrapped.
    role: db.users.length === 0 ? 'admin' : 'user',
    created_at: new Date().toISOString(),
  };

  db.users.push(user);
  const token = createSession(user);
  persist();

  sendJSON(
    res,
    { token, user: { id: user.id, name: user.name, email: user.email, role: user.role } },
    201,
  );
}

async function handleLogin(req, res) {
  const body = await parseBody(req);
  const user = db.users.find((u) => u.email === body.email && u.password === body.password);

  if (!user) {
    sendJSON(res, { error: 'Invalid email or password' }, 401);
    return;
  }

  const token = createSession(user);
  sendJSON(res, {
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
}

function listWorkbooks(req, res, user) {
  const workbooks = db.workbooks
    .filter((w) => w.user_id === user.id)
    .map((w) => ({ id: w.id, name: w.name, created_at: w.created_at, updated_at: w.updated_at }))
    .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));

  sendJSON(res, workbooks);
}

function getWorkbook(req, res, user, id) {
  const workbook = db.workbooks.find((w) => w.id === id && w.user_id === user.id);
  if (!workbook) {
    sendJSON(res, { error: 'Workbook not found' }, 404);
    return;
  }
  sendJSON(res, { id: workbook.id, name: workbook.name, data: workbook.data });
}

async function createWorkbook(req, res, user) {
  const body = await parseBody(req);
  const workbook = {
    id: `wb-${randomUUID().slice(0, 8)}`,
    user_id: user.id,
    name: body.name || 'Untitled Workbook',
    data: body.data || {},
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  db.workbooks.push(workbook);
  persist();
  sendJSON(res, { id: workbook.id, name: workbook.name, created_at: workbook.created_at }, 201);
}

async function updateWorkbook(req, res, user, id) {
  const body = await parseBody(req);
  const workbook = db.workbooks.find((w) => w.id === id && w.user_id === user.id);

  if (!workbook) {
    sendJSON(res, { error: 'Workbook not found' }, 404);
    return;
  }

  if (body.name !== undefined) workbook.name = body.name;
  if (body.data !== undefined) workbook.data = body.data;
  workbook.updated_at = new Date().toISOString();
  persist();

  sendJSON(res, { message: 'Workbook updated successfully' });
}

function getAuditLog(req, res, user, id) {
  const workbook = db.workbooks.find((w) => w.id === id && w.user_id === user.id);
  if (!workbook) {
    sendJSON(res, { error: 'Workbook not found' }, 404);
    return;
  }

  const entries = db.audit_log
    .filter((e) => e.workbook_id === id)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 100);

  sendJSON(res, entries);
}

async function addAuditEntries(req, res, user) {
  const body = await parseBody(req);
  const workbookId = body.workbook_id;

  if (!workbookId) {
    sendJSON(res, { error: 'workbook_id is required' }, 400);
    return;
  }

  const workbook = db.workbooks.find((w) => w.id === workbookId && w.user_id === user.id);
  if (!workbook) {
    sendJSON(res, { error: 'Workbook not found' }, 404);
    return;
  }

  const entries = Array.isArray(body.entries) ? body.entries : [];
  let count = 0;

  for (const e of entries) {
    if (!e || !e.action) continue;
    db.audit_log.push({
      id: e.id || `a-${randomUUID()}`,
      workbook_id: workbookId,
      user_id: user.id,
      user_name: e.userName || user.name || 'Unknown',
      user_role: (e.role || user.role || 'user') === 'admin' ? 'admin' : 'user',
      action: e.action,
      detail: e.detail || '',
      created_at: e.ts ? new Date(e.ts).toISOString() : new Date().toISOString(),
    });
    count++;
  }

  if (count > 0) persist();
  sendJSON(res, { message: 'Audit entries stored', count });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end();
    return;
  }

  const path = req.url.split('?')[0];
  const base = path.replace(/^\/api/, '');

  try {
    if (base === '/health' && req.method === 'GET') {
      sendJSON(res, { status: 'ok', timestamp: new Date().toISOString() });
      return;
    }

    if (base === '/auth/register' && req.method === 'POST') {
      await handleRegister(req, res);
      return;
    }

    if (base === '/auth/login' && req.method === 'POST') {
      await handleLogin(req, res);
      return;
    }

    const user = authenticate(req);
    if (!user) {
      sendJSON(res, { error: 'Invalid or expired token' }, 401);
      return;
    }

    if (base === '/audit' && req.method === 'POST') {
      await addAuditEntries(req, res, user);
      return;
    }

    const wbMatch = base.match(/^\/workbook\/([^/]+)$/);
    if (wbMatch) {
      const id = wbMatch[1];
      if (req.method === 'GET') return getWorkbook(req, res, user, id);
      if (req.method === 'PUT') return await updateWorkbook(req, res, user, id);
      sendJSON(res, { error: 'Method not allowed' }, 405);
      return;
    }

    const auditMatch = base.match(/^\/workbook\/([^/]+)\/audit$/);
    if (auditMatch && req.method === 'GET') {
      return getAuditLog(req, res, user, auditMatch[1]);
    }

    if (base === '/workbook' || base === '/workbooks') {
      if (req.method === 'GET') return listWorkbooks(req, res, user);
      if (req.method === 'POST') return await createWorkbook(req, res, user);
      sendJSON(res, { error: 'Method not allowed' }, 405);
      return;
    }

    sendJSON(res, { error: 'Endpoint not found' }, 404);
  } catch (err) {
    console.error('Route error:', err);
    sendJSON(res, { error: 'Internal server error' }, 500);
  }
});

server.listen(PORT, () => {
  console.log(`Mock API Server running at http://localhost:${PORT}`);
});
