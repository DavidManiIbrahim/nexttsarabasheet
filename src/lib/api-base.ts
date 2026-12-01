/**
 * Base URL of the REST API. Defaults to this app's own MongoDB-backed /api
 * routes (src/routes/api/$.ts). Set VITE_API_BASE to point somewhere else, e.g.
 * the old XAMPP PHP backend:
 *   VITE_API_BASE=http://localhost/web/next-tsaraba-sheets-backend/api
 */
export const API_BASE: string = import.meta.env.VITE_API_BASE || "/api";
