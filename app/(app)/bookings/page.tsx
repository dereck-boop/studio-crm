import Link from "next/link";
import { addDays, startOfWeek } from "date-fns";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { format, fmtDateTime, inTz, parseLocal } from "@/lib/format";
import { bookingTone } from "@/lib/status";
import { Badge, PageHeader } from "@/components/ui";

const START_HOUR = 8;
const END_HOUR = 24;
const HOUR_PX = 44;

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ date?: string; view?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const view = sp.view === "day" ? "day" : "week";
  const anchor = inTz((sp.date && parseLocal(sp.date)) || Date.now());
  anchor.setHours(0, 0, 0, 0);
  const first = view === "week" ? startOfWeek(anchor, { weekStartsOn: 1 }) : anchor;
  const days = view === "week" ? Array.from({ length: 7 }, (_, i) => addDays(first, i)) : [first];
  const rangeEnd = addDays(first, days.length);

  const [rooms, bookings, requests] = await Promise.all([
    db.room.findMany({ where: { studioId: user.studioId, active: true }, orderBy: { sortOrder: "asc" } }),
    db.booking.findMany({
      where: { studioId: user.studioId, startsAt: { lt: rangeEnd }, endsAt: { gt: first }, status: { notIn: ["CANCELLED", "DECLINED"] } },
      include: { room: true, type: true, contact: true, engineer: true },
      orderBy: { startsAt: "asc" },
    }),
    db.booking.findMany({ where: { studioId: user.studioId, status: "REQUESTED" }, orderBy: { startsAt: "asc" }, include: { room: true } }),
  ]);

  // Day view: one column per room. Week view: one column per day.
  const columns = view === "day"
    ? rooms.map((r) => ({ key: r.id, label: r.name, items: bookings.filter((b) => b.roomId === r.id), day: first }))
    : days.map((d) => ({ key: d.toISOString(), label: format(d, "EEE d"), items: bookings.filter((b) => inTz(b.startsAt).getDate() === d.getDate() && b.startsAt < addDays(d, 1)), day: d }));

  const ymd = (d: Date) => format(d, "yyyy-MM-dd");
  const step = view === "week" ? 7 : 1;
  const hours = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);
  const top = (d: Date, day: Date) => {
    const t = inTz(d);
    const mins = t < day ? 0 : (t.getHours() - START_HOUR) * 60 + t.getMinutes();
    return Math.max(0, (mins / 60) * HOUR_PX);
  };
  const today = ymd(new Date());

  return (
    <>
      <PageHeader
        title="Bookings"
        subtitle={view === "week" ? `${format(first, "MMM d")} – ${format(addDays(first, 6), "MMM d, yyyy")}` : format(first, "EEEE, MMMM d, yyyy")}
        actions={
          <>
            <div className="flex overflow-hidden rounded-md border border-gray-300 bg-white text-sm">
              <Link href={`/bookings?view=${view}&date=${ymd(addDays(first, -step))}`} className="px-3 py-2 hover:bg-gray-50">‹</Link>
              <Link href={`/bookings?view=${view}`} className="border-x border-gray-300 px-3 py-2 hover:bg-gray-50">Today</Link>
              <Link href={`/bookings?view=${view}&date=${ymd(addDays(first, step))}`} className="px-3 py-2 hover:bg-gray-50">›</Link>
            </div>
            <div className="flex overflow-hidden rounded-md border border-gray-300 bg-white text-sm">
              <Link href={`/bookings?view=day&date=${ymd(first)}`} className={`px-3 py-2 ${view === "day" ? "bg-brand-600 text-white" : ""}`}>Rooms</Link>
              <Link href={`/bookings?view=week&date=${ymd(first)}`} className={`px-3 py-2 ${view === "week" ? "bg-brand-600 text-white" : ""}`}>Week</Link>
            </div>
            <Link href="/bookings/new" className="btn-primary">New booking</Link>
          </>
        }
      />

      {requests.length > 0 && (
        <div className="card mb-6 border-violet-200 p-4">
          <div className="mb-2 text-sm font-semibold text-violet-800">{requests.length} booking request{requests.length > 1 && "s"} waiting</div>
          <ul className="space-y-1 text-sm">
            {requests.map((r) => (
              <li key={r.id}><Link href={`/bookings/${r.id}`} className="link">{r.requestName ?? r.title}</Link> · {fmtDateTime(r.startsAt)} · {r.room.name}</li>
            ))}
          </ul>
        </div>
      )}

      {view === "week" && rooms.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-3 text-xs text-gray-600">
          {rooms.map((r) => <span key={r.id} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: r.color }} />{r.name}</span>)}
        </div>
      )}

      <div className="card overflow-x-auto">
        <div className="grid min-w-[720px]" style={{ gridTemplateColumns: `3.5rem repeat(${columns.length}, minmax(0, 1fr))` }}>
          <div className="border-b border-gray-200" />
          {columns.map((c) => (
            <div key={c.key} className={`border-b border-l border-gray-200 px-2 py-2 text-center text-sm font-medium ${view === "week" && ymd(c.day) === today ? "bg-brand-50 text-brand-700" : "text-gray-700"}`}>
              {view === "week" ? <Link href={`/bookings?view=day&date=${ymd(c.day)}`}>{c.label}</Link> : c.label}
            </div>
          ))}
          <div className="relative">
            {hours.map((h) => (
              <div key={h} className="pr-2 text-right text-[11px] text-gray-400" style={{ height: HOUR_PX }}>
                {h % 12 === 0 ? 12 : h % 12}{h < 12 ? "am" : "pm"}
              </div>
            ))}
          </div>
          {columns.map((c) => (
            <div key={c.key} className="relative border-l border-gray-200" style={{ height: hours.length * HOUR_PX }}>
              {hours.map((h) => (
                <Link
                  key={h}
                  href={`/bookings/new?start=${ymd(c.day)}T${String(h).padStart(2, "0")}:00${view === "day" ? `&roomId=${c.key}` : ""}`}
                  className="block border-b border-gray-100 hover:bg-brand-50/50"
                  style={{ height: HOUR_PX }}
                  aria-label="New booking"
                />
              ))}
              {withLanes(c.items).map(({ item: b, lane, lanes }) => {
                const y = top(b.startsAt, c.day);
                const bottom = b.endsAt >= addDays(c.day, 1) ? hours.length * HOUR_PX : top(b.endsAt, c.day);
                const h = Math.max(22, bottom - y);
                const color = view === "day" ? b.type?.color ?? b.room.color : b.room.color;
                return (
                  <Link
                    key={b.id}
                    href={`/bookings/${b.id}`}
                    className={`absolute overflow-hidden rounded-md px-2 py-1 text-xs text-white shadow-sm hover:opacity-90 ${b.status === "HOLD" || b.status === "REQUESTED" ? "opacity-70 ring-2 ring-white ring-inset [background-image:repeating-linear-gradient(45deg,transparent,transparent_6px,rgba(255,255,255,.15)_6px,rgba(255,255,255,.15)_12px)]" : ""}`}
                    style={{ top: y, height: h, background: color, left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)` }}
                  >
                    <div className="truncate font-semibold">{b.title}</div>
                    <div className="truncate opacity-90">{format(b.startsAt, "h:mma")}–{format(b.endsAt, "h:mma")}{view === "week" && ` · ${b.room.name}`}</div>
                    {b.engineer && <div className="truncate opacity-80">{b.engineer.name}</div>}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="mt-3 text-xs text-gray-500">
        Click an empty slot to book it. Striped blocks are holds or requests. <Badge tone={bookingTone.CONFIRMED}>Confirmed</Badge>
      </p>
    </>
  );
}

/** Side-by-side layout for overlapping bookings: each overlap cluster splits the column into lanes. */
function withLanes<T extends { startsAt: Date; endsAt: Date }>(items: T[]) {
  const out: { item: T; lane: number; lanes: number }[] = [];
  let cluster: { item: T; lane: number; lanes: number }[] = [];
  let laneEnds: Date[] = [];
  let clusterEnd = 0;
  const flush = () => {
    cluster.forEach((c) => (c.lanes = laneEnds.length));
    out.push(...cluster);
    cluster = [];
    laneEnds = [];
  };
  for (const item of [...items].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())) {
    if (cluster.length && item.startsAt.getTime() >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= item.startsAt);
    if (lane === -1) lane = laneEnds.push(item.endsAt) - 1;
    else laneEnds[lane] = item.endsAt;
    cluster.push({ item, lane, lanes: 1 });
    clusterEnd = Math.max(clusterEnd, item.endsAt.getTime());
  }
  flush();
  return out;
}
