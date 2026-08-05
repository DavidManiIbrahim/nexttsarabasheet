/**
 * Mock API Server for testing the spreadsheet backend
 * 
 * Simulates the PHP API endpoints using in-memory storage
 * 
 * Usage:
 *   node mock-server.js
 * 
 * API Endpoints:
 *   POST /api/auth/login - Login
 *   POST /api/auth/register - Register
 *   GET  /api/workbook - Get workbook
 *   POST /api/workbook - Create workbook
 *   PUT  /api/workbook/current - Update workbook
 *   GET  /api/audit - Get audit log
 *   GET  /api/health - Health check
 */

import http from 'http';
import { randomUUID } from 'crypto';

const PORT = 8080;

// In-memory storage
const db = {
  users: [
    {
      id: 'u-admin-001',
      email: 'admin@demo.app',
      name: 'Admin',
      password: 'admin123',
      role: 'admin',
      created_at: new Date().toISOString(),
    },
    {
      id: 'u-user-001',
      email: 'user@demo.app',
      name: 'Standard User',
      password: 'user123',
      role: 'user',
      created_at: new Date().toISOString(),
    },
  ],
  workbooks: [],
  audit_log: [],
  sessions: new Map(),
};

// Helper functions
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
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7);
  return db.sessions.get(token) || null;
}

// Routes
const routes = {
  // Health check
  'GET /api/health': (req, res) => {
    sendJSON(res, { status: 'ok', timestamp: new Date().toISOString() });
  },

  // Login
  'POST /api/auth/login': async (req, res) => {
    const body = await parseBody(req);
    const user = db.users.find(
      (u) => u.email === body.email && u.password === body.password
    );

    if (!user) {
      sendJSON(res, { error: 'Invalid email or password' }, 401);
      return;
    }

    const token = randomUUID();
    db.sessions.set(token, { id: user.id, name: user.name, email: user.email, role: user.role });

    sendJSON(res, {
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  },

  // Register
  'POST /api/auth/register': async (req, res) => {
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
      role: 'user',
      created_at: new Date().toISOString(),
    };

    db.users.push(user);

    const token = randomUUID();
    db.sessions.set(token, { id: user.id, name: user.name, email: user.email, role: user.role });

    sendJSON(res, {
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    }, 201);
  },

  // Get workbook
  'GET /api/workbook': (req, res) => {
    const user = authenticate(req);
    if (!user) {
      sendJSON(res, { error: 'Unauthorized' }, 401);
      return;
    }

    const workbook = db.workbooks.find((w) => w.user_id === user.id);
    if (!workbook) {
      sendJSON(res, { error: 'Workbook not found' }, 404);
      return;
    }

    sendJSON(res, { id: workbook.id, name: workbook.name, data: workbook.data });
  },

  // Create workbook
  'POST /api/workbook': async (req, res) => {
    const user = authenticate(req);
    if (!user) {
      sendJSON(res, { error: 'Unauthorized' }, 401);
      return;
    }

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

    sendJSON(res, { id: workbook.id, name: workbook.name }, 201);
  },

  // Update workbook
  'PUT /api/workbook/current': async (req, res) => {
    const user = authenticate(req);
    if (!user) {
      sendJSON(res, { error: 'Unauthorized' }, 401);
      return;
    }

    const body = await parseBody(req);
    const workbook = db.workbooks.find((w) => w.user_id === user.id);

    if (!workbook) {
      // Create if doesn't exist
      const newWorkbook = {
        id: `wb-${randomUUID().slice(0, 8)}`,
        user_id: user.id,
        name: 'My Workbook',
        data: body.data || {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      db.workbooks.push(newWorkbook);
      sendJSON(res, { message: 'Workbook created', id: newWorkbook.id }, 201);
      return;
    }

    workbook.data = body.data || workbook.data;
    workbook.updated_at = new Date().toISOString();

    sendJSON(res, { message: 'Workbook updated' });
  },

  // Get audit log
  'GET /api/audit': (req, res) => {
    const user = authenticate(req);
    if (!user) {
      sendJSON(res, { error: 'Unauthorized' }, 401);
      return;
    }

    const entries = db.audit_log
      .filter((e) => e.user_id === user.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 100);

    sendJSON(res, entries);
  },
};

// Create server
const server = http.createServer(async (req, res) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end();
    return;
  }

  // Find matching route
  const key = `${req.method} ${req.url}`;
  const handler = routes[key];

  if (handler) {
    try {
      await handler(req, res);
    } catch (err) {
      console.error('Route error:', err);
      sendJSON(res, { error: 'Internal server error' }, 500);
    }
    return;
  }

  // 404
  sendJSON(res, { error: 'Not found' }, 404);
});

server.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════════════════════╗
║                 Mock API Server Running                      ║
╠══════════════════════════════════════════════════════════════╣
║  URL: http://localhost:${PORT}                                  ║
║                                                              ║
║  Default Credentials:                                        ║
║    Admin:  admin@demo.app / admin123                         ║
║    User:   user@demo.app / user123                           ║
║                                                              ║
║  Endpoints:                                                  ║
║    POST /api/auth/login     - Login                          ║
║    POST /api/auth/register  - Register                       ║
║    GET  /api/workbook       - Get workbook                   ║
║    POST /api/workbook       - Create workbook                ║
║    PUT  /api/workbook/current - Update workbook              ║
║    GET  /api/audit          - Get audit log                  ║
║    GET  /api/health         - Health check                   ║
╚══════════════════════════════════════════════════════════════╝
  `);
});
