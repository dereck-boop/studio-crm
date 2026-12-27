import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * What the Mac app shows outside the browser window: unread notifications (for alerts and the
 * Dock badge) and the running timer (for the menu bar). It runs inside the signed-in app window,
 * so it uses the normal session cookie and answers 401 when signed out.
 */
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ signedIn: false }, { status: 401, headers: { "Cache-Control": "no-store" } });

  const [unread, latest, running] = await Promise.all([
    db.notification.count({ where: { userId: user.id, readAt: null } }),
    db.notification.findMany({
      where: { userId: user.id, readAt: null },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, title: true, href: true, createdAt: true },
    }),
    db.timeEntry.findFirst({
      where: { userId: user.id, studioId: user.studioId, endedAt: null },
      orderBy: { startedAt: "desc" },
      select: { startedAt: true, activity: true, timeTask: { select: { title: true, artist: { select: { name: true } } } } },
    }),
  ]);

  const timer = running
    ? {
        startedAt: running.startedAt.toISOString(),
        title: [running.timeTask?.title ?? running.activity, running.timeTask?.artist?.name].filter(Boolean).join(" – "),
      }
    : null;

  return Response.json(
    {
      signedIn: true,
      unread,
      notifications: latest.map((n) => ({ id: n.id, title: n.title, href: n.href ? `/notifications/${n.id}` : "/notifications", createdAt: n.createdAt.toISOString() })),
      timer,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
