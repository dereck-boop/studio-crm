"use client";
import { useEffect, useState } from "react";
import { hms } from "@/lib/time";

/** A ticking total: `base` seconds already logged, plus time since `runningSince` when a timer is on. */
export function Elapsed({ base, runningSince }: { base: number; runningSince?: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!runningSince) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [runningSince]);
  const extra = runningSince ? Math.max(0, (now - new Date(runningSince).getTime()) / 1000) : 0;
  // Server and browser clocks differ by a moment, so the first render is allowed to mismatch.
  return <span className="tabular-nums" suppressHydrationWarning>{hms(base + extra)}</span>;
}
