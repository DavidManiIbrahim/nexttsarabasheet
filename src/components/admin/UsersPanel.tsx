import { useState } from "react";
import { useAuth } from "@/lib/auth/auth-store";
import type { Role } from "@/lib/spreadsheet/types";

export function UsersPanel() {
  const { users, currentUser, isAdmin, addUser, setRole, removeUser } = useAuth();
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "user" as Role });
  const [error, setError] = useState<string | null>(null);

  if (!isAdmin) {
    return (
      <p className="p-4 text-sm text-muted-foreground">
        User management is restricted to admins.
      </p>
    );
  }

  return (
    <div className="space-y-4 p-4">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="pb-2">Name</th>
            <th className="pb-2">Email</th>
            <th className="pb-2">Role</th>
            <th className="pb-2" />
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id} className="border-t border-border">
              <td className="py-2 text-foreground">{u.name}</td>
              <td className="py-2 text-muted-foreground">{u.email}</td>
              <td className="py-2">
                <select
                  value={u.role}
                  onChange={(e) => setRole(u.id, e.target.value as Role)}
                  className="h-7 rounded border border-border bg-background px-1 text-xs"
                >
                  <option value="admin">Admin</option>
                  <option value="user">Standard user</option>
                </select>
              </td>
              <td className="py-2 text-right">
                <button
                  onClick={() => removeUser(u.id)}
                  disabled={u.id === currentUser?.id}
                  className="rounded px-2 py-1 text-xs text-destructive hover:bg-destructive/10 disabled:opacity-40"
                >
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <form
        className="flex flex-wrap items-end gap-2 border-t border-border pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          const res = addUser(form);
          if (!res.ok) setError(res.error ?? "Could not add user.");
          else {
            setError(null);
            setForm({ name: "", email: "", password: "", role: "user" });
          }
        }}
      >
        <input
          required
          placeholder="Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className="h-8 w-36 rounded border border-border bg-background px-2 text-sm"
        />
        <input
          required
          placeholder="Email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          className="h-8 w-52 rounded border border-border bg-background px-2 text-sm"
        />
        <input
          required
          type="password"
          placeholder="Password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          className="h-8 w-40 rounded border border-border bg-background px-2 text-sm"
        />
        <select
          value={form.role}
          onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
          className="h-8 rounded border border-border bg-background px-2 text-sm"
        >
          <option value="user">Standard user</option>
          <option value="admin">Admin</option>
        </select>
        <button className="h-8 rounded bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90">
          Add user
        </button>
        {error && <span className="text-xs text-destructive">{error}</span>}
      </form>
    </div>
  );
}
