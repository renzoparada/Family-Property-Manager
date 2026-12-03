"use client";

import { useRouter } from "next/navigation";

function parseMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return { y, m };
}

function toParam(y: number, m: number) {
  return `${y}-${String(m).padStart(2, "0")}`;
}

export function MonthPicker({ month, label, isCurrent }: { month: string; label: string; isCurrent: boolean }) {
  const router = useRouter();
  const { y, m } = parseMonth(month);

  function go(targetMonth: string | null) {
    router.push(targetMonth ? `/dashboard?month=${targetMonth}` : "/dashboard");
  }

  return (
    <div className="flex items-center gap-2">
      <button
        className="btn-secondary !px-2 text-xs"
        onClick={() => go(toParam(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1))}
        aria-label="Mes anterior"
      >
        ←
      </button>
      <span className="min-w-[140px] text-center text-sm font-medium capitalize text-[var(--color-ink)]">
        {label}
      </span>
      <button
        className="btn-secondary !px-2 text-xs"
        onClick={() => go(toParam(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1))}
        aria-label="Mes siguiente"
        disabled={isCurrent}
      >
        →
      </button>
      {!isCurrent && (
        <button className="btn-secondary text-xs" onClick={() => go(null)}>
          Mes actual
        </button>
      )}
    </div>
  );
}
