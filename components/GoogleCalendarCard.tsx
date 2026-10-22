import type { Studio } from "@prisma/client";
import { fmtDateTime } from "@/lib/format";
import { googleConfigured, redirectUri } from "@/lib/google";
import { disconnectGoogle, saveGoogleCalendar, syncGoogleNow } from "@/app/(app)/admin/actions";
import { Badge, Card } from "./ui";

const FLASH: Record<string, [string, string]> = {
  connected: ["bg-emerald-50 text-emerald-800", "Connected. Your upcoming sessions are being added to Google Calendar."],
  synced: ["bg-emerald-50 text-emerald-800", "Synced."],
  disconnected: ["bg-gray-100 text-gray-700", "Disconnected. Sessions already on Google Calendar stay there."],
  denied: ["bg-amber-50 text-amber-900", "Google access wasn't allowed, so nothing changed."],
  expired: ["bg-amber-50 text-amber-900", "That took too long. Click Connect again."],
  failed: ["bg-red-50 text-red-800", "Google didn't finish connecting. Try again; if it keeps failing, check the Google setup steps in the README."],
  not_configured: ["bg-amber-50 text-amber-900", "Google Calendar isn't set up on the server yet (see below)."],
};

/** Connect the owner's Google Calendar: sessions go onto it, and its busy times warn about clashes here. */
export function GoogleCalendarCard({ studio, flash }: { studio: Studio; flash?: string }) {
  const msg = flash ? FLASH[flash] : null;
  const connected = Boolean(studio.googleRefreshToken);
  return (
    <div id="google" className="scroll-mt-6">
      <Card title="Google Calendar" actions={connected ? <Badge tone="green">connected</Badge> : studio.googleEmail ? <Badge tone="red">needs reconnecting</Badge> : undefined}>
        {msg && <p className={`mb-3 rounded-md px-3 py-2 text-sm ${msg[0]}`}>{msg[1]}</p>}
        <p className="text-sm text-gray-600">
          Two-way sync with your own Google Calendar: holds and confirmed sessions show up on your phone, and anything already on your Google Calendar
          (a dentist appointment, a gig) warns you when you book over it and shows on the Bookings calendar. Events marked &ldquo;Free&rdquo; in Google are ignored.
        </p>
        {!googleConfigured() ? (
          <div className="mt-3 rounded-md bg-gray-50 p-3 text-sm text-gray-700">
            <p className="font-medium">One-time setup on the server first</p>
            <p className="mt-1">This needs a free Google Cloud &ldquo;OAuth client&rdquo;. The README, under &ldquo;Google Calendar sync&rdquo;, has the steps (about 10 minutes). Use this redirect address when it asks:</p>
            <p className="mt-1 select-all break-all font-mono text-xs">{redirectUri()}</p>
          </div>
        ) : connected ? (
          <div className="mt-3 space-y-3 text-sm">
            <p>Connected to <strong>{studio.googleEmail ?? "your Google account"}</strong>{studio.googleSyncedAt && <>, last full sync {fmtDateTime(studio.googleSyncedAt)}</>}. Changes sync as you make them, with a catch-up every morning.</p>
            <form action={saveGoogleCalendar} className="flex flex-wrap items-end gap-2">
              <label className="flex-1"><span className="label">Calendar (leave blank for your main one)</span><input name="googleCalendarId" defaultValue={studio.googleCalendarId ?? ""} placeholder="primary" className="input" /></label>
              <button className="btn-secondary">Save</button>
            </form>
            <p className="-mt-2 text-xs text-gray-500">To use a separate &ldquo;Studio&rdquo; calendar, paste its Calendar ID from Google Calendar &gt; Settings &gt; that calendar &gt; Integrate calendar.</p>
            <div className="flex flex-wrap gap-2">
              <form action={syncGoogleNow}><button className="btn-secondary">Sync everything now</button></form>
              <form action={disconnectGoogle}><button className="btn-secondary">Disconnect</button></form>
            </div>
          </div>
        ) : (
          <div className="mt-3">
            {studio.googleEmail && <p className="mb-2 text-sm text-red-700">Google stopped accepting the connection to {studio.googleEmail}. Connect again to restart the sync.</p>}
            <a href="/api/google/connect" className="btn-primary">{studio.googleEmail ? "Connect again" : "Connect Google Calendar"}</a>
          </div>
        )}
      </Card>
    </div>
  );
}
