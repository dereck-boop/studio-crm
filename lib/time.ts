/** Seconds logged across start/pause segments; a running segment counts up to `now`. */
export function loggedSeconds(entries: { startedAt: Date; endedAt: Date | null }[], now = Date.now()) {
  return entries.reduce((s, e) => s + Math.max(0, ((e.endedAt?.getTime() ?? now) - e.startedAt.getTime()) / 1000), 0);
}

/** 5400 → "1:30:00" */
export function hms(seconds: number) {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** 5400 → "1.5 h" */
export const hours = (seconds: number) => `${(seconds / 3600).toFixed(seconds < 36000 ? 2 : 1).replace(/\.?0+$/, "")} h`;

export const ACTIVITIES = ["Tracking", "Editing", "Mixing", "Mastering", "Production", "Prep", "Admin"];
