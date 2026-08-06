import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react";

type Props = {
  /** Active filter day as "YYYY-MM-DD", or null for no filter. */
  value: string | null;
  /** Days in the current sheet that actually contain data. */
  availableDates: string[];
  /** Whether the current sheet has a date column. */
  hasDateColumn: boolean;
  /** Admins may browse any date; regular users are limited to today. */
  isAdmin: boolean;
  onChange: (day: string | null) => void;
};

const pad = (n: number) => String(n).padStart(2, "0");

const toDayKey = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function prettyDate(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function DateFilter({ value, availableDates, hasDateColumn, isAdmin, onChange }: Props) {
  const todayKey = useMemo(() => toDayKey(new Date()), []);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => {
    const d = value ? new Date(`${value}T00:00:00`) : new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (value) {
      const d = new Date(`${value}T00:00:00`);
      setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    }
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const availableSet = useMemo(() => new Set(availableDates), [availableDates]);

  const grid = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const cells: (string | null)[] = Array(first.getDay()).fill(null);
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(toDayKey(new Date(month.getFullYear(), month.getMonth(), d)));
    }
    return cells;
  }, [month]);

  const shiftMonth = (delta: number) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));

  const canPick = (key: string) => isAdmin || key === todayKey;

  const pick = (key: string) => {
    if (!canPick(key)) return;
    onChange(key);
    setOpen(false);
  };

  const label = !value ? "All dates" : value === todayKey ? "Today" : prettyDate(value);

  return (
    <div ref={boxRef} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1 rounded border border-border px-2 py-1 hover:bg-accent ${
          !hasDateColumn ? "opacity-60" : ""
        }`}
        title={hasDateColumn ? "Filter rows by date" : "No date column on this sheet"}
      >
        <CalendarIcon className="h-4 w-4 text-muted-foreground" />
        <span>{label}</span>
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-1 w-64 rounded-lg border border-border bg-card p-2 shadow-lg">
          <div className="mb-1 flex items-center justify-between">
            <button
              onClick={() => shiftMonth(-1)}
              className="rounded p-1 hover:bg-accent"
              title="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-medium">
              {month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
            </span>
            <button
              onClick={() => shiftMonth(1)}
              className="rounded p-1 hover:bg-accent"
              title="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 text-center text-[10px] text-muted-foreground">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {grid.map((key, i) =>
              key === null ? (
                <div key={`blank-${i}`} />
              ) : (
                <button
                  key={key}
                  disabled={!canPick(key)}
                  onClick={() => pick(key)}
                  title={availableSet.has(key) ? `${key} has data` : key}
                  className={`relative rounded py-1 text-xs disabled:cursor-not-allowed disabled:opacity-30 ${
                    key === value ? "bg-primary font-semibold text-primary-foreground" : ""
                  } ${
                    key === todayKey && key !== value
                      ? "bg-muted font-semibold text-foreground"
                      : "hover:bg-accent"
                  }`}
                >
                  {Number(key.slice(-2))}
                  {availableSet.has(key) && (
                    <span
                      className={`absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full ${
                        key === value ? "bg-primary-foreground" : "bg-primary"
                      }`}
                    />
                  )}
                </button>
              ),
            )}
          </div>

          {!hasDateColumn && (
            <p className="mt-2 text-center text-[10px] text-muted-foreground">
              This sheet has no date column.
            </p>
          )}

          <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
            <button
              onClick={() => {
                onChange(todayKey);
                setOpen(false);
              }}
              className="rounded border border-border px-2 py-1 text-xs hover:bg-accent"
            >
              Today
            </button>
            {!isAdmin && (
              <span className="text-[10px] text-muted-foreground">Previous dates: admin only</span>
            )}
            {value && (
              <button
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                }}
                className="flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-accent"
              >
                <X className="h-3 w-3" />
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
