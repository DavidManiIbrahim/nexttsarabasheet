import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Role, User } from "@/lib/spreadsheet/types";

const USERS_KEY = "sheets.users.v1";
const SESSION_KEY = "sheets.session.v1";

const SEED_USERS: User[] = [
  { id: "u-admin", name: "Ada Admin", email: "admin@demo.app", password: "admin123", role: "admin" },
  { id: "u-standard", name: "Sam Standard", email: "user@demo.app", password: "user123", role: "user" },
];

type AuthValue = {
  users: User[];
  currentUser: User | null;
  isAdmin: boolean;
  signIn: (email: string, password: string) => { ok: boolean; error?: string };
  signOut: () => void;
  addUser: (u: Omit<User, "id">) => { ok: boolean; error?: string };
  setRole: (id: string, role: Role) => void;
  removeUser: (id: string) => void;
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
  const [users, setUsers] = useState<User[]>(SEED_USERS);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const u = read<User[]>(USERS_KEY, SEED_USERS);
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
    (email: string, password: string) => {
      const found = users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
      if (!found || found.password !== password) return { ok: false, error: "Invalid email or password." };
      setCurrentUser(found);
      return { ok: true };
    },
    [users],
  );

  const signOut = useCallback(() => setCurrentUser(null), []);

  const addUser = useCallback(
    (u: Omit<User, "id">) => {
      if (!u.email.includes("@")) return { ok: false, error: "Enter a valid email." };
      if (users.some((x) => x.email.toLowerCase() === u.email.toLowerCase()))
        return { ok: false, error: "That email already exists." };
      if (u.password.length < 6) return { ok: false, error: "Password must be at least 6 characters." };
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

  const value = useMemo<AuthValue>(
    () => ({
      users,
      currentUser,
      isAdmin: currentUser?.role === "admin",
      signIn,
      signOut,
      addUser,
      setRole,
      removeUser,
    }),
    [users, currentUser, signIn, signOut, addUser, setRole, removeUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
