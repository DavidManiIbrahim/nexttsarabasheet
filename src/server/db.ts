import { MongoClient, type Db } from "mongodb";

/**
 * MongoDB connection shared by the /api routes. Configure with MONGODB_URI and
 * MONGODB_DB; defaults to a local server (mongodb://127.0.0.1:27017).
 */
const URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const DB_NAME = process.env.MONGODB_DB || "nextTsarabaSheets";

export type UserDoc = {
  _id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: "admin" | "user";
  createdAt: Date;
};
export type SessionDoc = { _id: string; userId: string; createdAt: Date; expiresAt: Date };
export type WorkbookDoc = {
  _id: string;
  name: string;
  data: unknown;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};
export type CellDoc = {
  workbookId: string;
  sheetId: string;
  date: string;
  address: string;
  value: string;
  format: unknown;
  updatedBy: string;
  updatedAt: Date;
};
export type AuditDoc = {
  _id: string;
  workbook_id: string | null;
  user_id: string;
  user_name: string;
  user_role: string;
  action: string;
  detail: string;
  sheet: string | null;
  created_at: number;
};

// Survive Vite dev-server module reloads without opening a new pool each time.
const globalRef = globalThis as unknown as { __tsarabaMongo?: Promise<Db> };

async function connect(): Promise<Db> {
  const client = new MongoClient(URI, { serverSelectionTimeoutMS: 3000 });
  await client.connect();
  const db = client.db(DB_NAME);
  await Promise.all([
    db.collection<UserDoc>("users").createIndexes([{ key: { email: 1 }, unique: true }]),
    // TTL index: MongoDB drops expired login sessions on its own.
    db
      .collection<SessionDoc>("sessions")
      .createIndexes([{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }]),
    db
      .collection<CellDoc>("cells")
      .createIndexes([{ key: { workbookId: 1, sheetId: 1, date: 1, address: 1 }, unique: true }]),
    db.collection<AuditDoc>("audit").createIndexes([{ key: { workbook_id: 1, created_at: -1 } }]),
  ]);
  return db;
}

export function getDb(): Promise<Db> {
  if (!globalRef.__tsarabaMongo) {
    globalRef.__tsarabaMongo = connect().catch((err) => {
      // Let the next request retry (e.g. MongoDB was started after the app).
      globalRef.__tsarabaMongo = undefined;
      throw err;
    });
  }
  return globalRef.__tsarabaMongo;
}

export function collections(db: Db) {
  return {
    users: db.collection<UserDoc>("users"),
    sessions: db.collection<SessionDoc>("sessions"),
    workbooks: db.collection<WorkbookDoc>("workbooks"),
    cells: db.collection<CellDoc>("cells"),
    audit: db.collection<AuditDoc>("audit"),
  };
}
