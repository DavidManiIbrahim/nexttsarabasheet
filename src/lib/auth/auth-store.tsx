import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Role, User } from "@/lib/spreadsheet/types";

const USERS_KEY = "sheets.users.v2";
const SESSION_KEY = "sheets.session.v2";
const TOKEN_KEY = "sheets.auth.token";
// In dev, connect to the XAMPP PHP backend. In production, use relative /api path.
const API_BASE = import.meta.env.DEV
  ? "http://localhost/web/next-tsaraba-sheets-backend/api"
  : "/api";

type AuthValue = {
  users: User[];
  currentUser: User | null;
  isAdmin: boolean;
  signIn: (
    email: string,
    password: string,
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  signUp: (
    name: string,
    email: string,
    password: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => void;
  addUser: (u: Omit<User, "id">) => { ok: boolean; error?: string };
  setRole: (id: string, role: Role) => void;
  removeUser: (id: string) => void;
  getAuthToken: () => string | null;
};

const AuthContext = createContext<AuthValue | null>(null);

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const u = read<User[]>(USERS_KEY, []);
    setUsers(u);
    const sid = read<string | null>(SESSION_KEY, null);
    setCurrentUser(u.find((x) => x.id === sid) ?? null);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) window.localStorage.setItem(USERS_KEY, JSON.stringify(users));
  }, [users, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    if (currentUser) window.localStorage.setItem(SESSION_KEY, JSON.stringify(currentUser.id));
    else window.localStorage.removeItem(SESSION_KEY);
  }, [currentUser, hydrated]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      // Try API login first
      let apiError: string | null = null;
      try {
        const res = await fetch(`${API_BASE}/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim(), password }),
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          const data = await res.json();
          // Store the API token
          localStorage.setItem(TOKEN_KEY, JSON.stringify(data.token));
          // Store the user from API response
          const apiUser: User = {
            id: data.user.id,
            name: data.user.name,
            email: data.user.email,
            password: "",
            role: data.user.role,
          };
          setCurrentUser(apiUser);
          return { ok: true };
        }
        // The API answered — surface its error instead of guessing.
        const body = await res.json().catch(() => null);
        apiError = body?.error ?? "Invalid email or password.";
      } catch {
        // Network failure (offline, CORS, timeout) — fall back to local auth.
      }
      if (!apiError) {
        // Fallback to local auth
        const found = users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
        if (!found || found.password !== password)
          return { ok: false, error: "Invalid email or password." };
        setCurrentUser(found);
        return { ok: true };
      }
      return { ok: false, error: apiError };
    },
    [users],
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      // Public signup always creates a standard user. Admins are granted from
      // the admin panel; the server must also enforce this (see QA notes).
      const role: Role = "user";
      const cleanEmail = email.trim().toLowerCase();
      if (!name.trim()) return { ok: false, error: "Enter your name." };
      if (!cleanEmail.includes("@")) return { ok: false, error: "Enter a valid email." };
      if (password.length < 6)
        return { ok: false, error: "Password must be at least 6 characters." };
      if (users.some((x) => x.email.toLowerCase() === cleanEmail))
        return { ok: false, error: "That email already exists." };

      try {
        const res = await fetch(`${API_BASE}/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), email: cleanEmail, password, role }),
          signal: AbortSignal.timeout(5000),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return { ok: false, error: data.error ?? "Registration failed." };

        const apiUser: User = {
          id: data.user.id,
          name: data.user.name,
          email: data.user.email,
          password: "",
          role: data.user.role,
        };
        localStorage.setItem(TOKEN_KEY, JSON.stringify(data.token));
        setUsers((prev) =>
          prev.some((u) => u.email === apiUser.email) ? prev : [...prev, apiUser],
        );
        setCurrentUser(apiUser);
        return { ok: true };
      } catch {
        // API unavailable — create a local account so signup/signin work offline.
        const localUser: User = {
          id: `u-${Date.now().toString(36)}`,
          name: name.trim(),
          email: cleanEmail,
          password,
          // First local account becomes admin so the app can be bootstrapped.
          role: users.length === 0 ? "admin" : "user",
        };
        setUsers((prev) => [...prev, localUser]);
        setCurrentUser(localUser);
        return { ok: true };
      }
    },
    [users],
  );

  const signOut = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setCurrentUser(null);
  }, []);

  const addUser = useCallback(
    (u: Omit<User, "id">) => {
      if (!u.email.includes("@")) return { ok: false, error: "Enter a valid email." };
      if (users.some((x) => x.email.toLowerCase() === u.email.toLowerCase()))
        return { ok: false, error: "That email already exists." };
      if (u.password.length < 6)
        return { ok: false, error: "Password must be at least 6 characters." };
      setUsers((prev) => [...prev, { ...u, id: `u-${Date.now().toString(36)}` }]);
      return { ok: true };
    },
    [users],
  );

  const setRole = useCallback((id: string, role: Role) => {
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, role } : u)));
    setCurrentUser((cu) => (cu && cu.id === id ? { ...cu, role } : cu));
  }, []);

  const removeUser = useCallback((id: string) => {
    setUsers((prev) => prev.filter((u) => u.id !== id));
    setCurrentUser((cu) => (cu && cu.id === id ? null : cu));
  }, []);

  const getAuthToken = useCallback(() => {
    try {
      const raw = localStorage.getItem(TOKEN_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      users,
      currentUser,
      isAdmin: currentUser?.role === "admin",
      signIn,
      signUp,
      signOut,
      addUser,
      setRole,
      removeUser,
      getAuthToken,
    }),
    [users, currentUser, signIn, signUp, signOut, addUser, setRole, removeUser, getAuthToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/**
 * Ensure a real API session (bearer token) exists for the user so workbook
 * saves are not rejected with "Not logged in". Local accounts are signed in
 * against the API on demand; API accounts already hold a token.
 */
export async function ensureApiSession(user: User): Promise<boolean> {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (raw) return true;
  } catch {
    /* ignore */
  }
  if (!user.password) return false;
  // The account may already exist on the API — log in to get a token.
  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: user.email, password: user.password }),
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data = await res.json();
      localStorage.setItem(TOKEN_KEY, JSON.stringify(data.token));
      return true;
    }
  } catch {
    /* API unreachable */
  }
  // Not registered on the API yet — create the account now.
  try {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: user.name, email: user.email, password: user.password }),
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data = await res.json();
      localStorage.setItem(TOKEN_KEY, JSON.stringify(data.token));
      return true;
    }
  } catch {
    /* API unreachable */
  }
  return false;
}
