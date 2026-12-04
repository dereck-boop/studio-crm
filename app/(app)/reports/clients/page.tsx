import Link from "next/link";
import { requireRolePage } from "@/lib/auth";
import { ago, fmtDate, money } from "@/lib/format";
import { sourcesReport, winBackList } from "@/lib/followUps";
import { appUrl } from "@/lib/stripe";
import { Card, PageHeader } from "@/components/ui";

const PERIODS = [3, 6, 12];

export const metadata = { title: "Client report" };

/** Repeat business: past clients to check in with, and which ways of finding the studio bring paying clients. */
export default async function ClientsReport({ searchParams }: { searchParams: Promise<{ months?: string }> }) {
  const user = await requireRolePage("ADMIN");
  const months = PERIODS.includes(Number((await searchParams).months)) ? Number((await searchParams).months) : 6;
  const [winBack, sources] = await Promise.all([winBackList(user.studioId, months), sourcesReport(user.studioId)]);
  const s = user.studio;
  const booking = `${appUrl()}/book/${s.slug}`;
  const mailto = (c: { email: string | null; firstName: string; lastProject: string | null }) => {
    const body = `Hi ${c.firstName},\n\nIt's been a while! I was thinking about ${c.lastProject ? `"${c.lastProject}"` : "our last session"} and wondered what you're working on now.\n\nIf you've got new songs, I'd love to hear them. You can grab a day here: ${booking}\n\nThank you,\n${s.emailSignOff || s.name}`;
    return `mailto:${c.email}?subject=${encodeURIComponent(`Checking in from ${s.name}`)}&body=${encodeURIComponent(body)}`;
  };
  const totalPaid = sources.reduce((t, r) => t + r.paid, 0);

  return (
    <>
      <PageHeader title="Repeat business" subtitle="The cheapest booking is a past client coming back." actions={<Link href="/reports" className="btn-secondary">Money reports</Link>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card
          className="lg:col-span-2"
          title={`Clients to check in with · ${winBack.length}`}
          actions={
            <div className="flex gap-1 text-xs">
              {PERIODS.map((m) => <Link key={m} href={`/reports/clients?months=${m}`} className={`rounded-[3px] border px-2.5 py-1 ${m === months ? "border-black bg-black text-white" : "border-gray-300"}`}>{m}+ months</Link>)}
            </div>
          }
        >
          <p className="mb-3 text-sm text-gray-600">People who&apos;ve paid you before but haven&apos;t booked, been invoiced or paid in {months} months, biggest spenders first. &ldquo;Check in&rdquo; opens a friendly email in your mail app to edit and send.</p>
          {winBack.length === 0 ? <p className="text-sm text-gray-500">Everyone who&apos;s paid you has been around in the last {months} months.</p> : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead><tr><th>Client</th><th>Last seen</th><th>Last project</th><th className="text-right">Paid you</th><th /></tr></thead>
                <tbody>
                  {winBack.map((c) => (
                    <tr key={c.id}>
                      <td><Link href={`/contacts/${c.id}`} className="font-medium link">{c.name}</Link>{c.source && <div className="text-xs text-gray-500">{c.source}</div>}</td>
                      <td className="whitespace-nowrap">{fmtDate(c.lastSeen)}<div className="text-xs text-gray-500">{ago(c.lastSeen)}</div></td>
                      <td className="text-xs">{c.lastProject ?? "—"}</td>
                      <td className="text-right tabular-nums">{money(c.lifetime)}</td>
                      <td className="text-right">{c.email ? <a href={mailto(c)} className="btn-secondary btn-sm">Check in</a> : <span className="text-xs text-gray-400">no email</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <div className="space-y-6">
          <Card title="Where clients come from">
            <p className="mb-3 text-sm text-gray-600">Set &ldquo;How they found you&rdquo; on each contact. Booking-page and web-form clients are filled in automatically.</p>
            <table className="data-table">
              <thead><tr><th>Source</th><th className="text-right">Paying</th><th className="text-right">Paid</th></tr></thead>
              <tbody>
                {sources.map((r) => (
                  <tr key={r.source}><td>{r.source}<div className="text-xs text-gray-500">{r.clients} contact{r.clients === 1 ? "" : "s"}</div></td><td className="text-right">{r.paying}</td><td className="text-right tabular-nums">{money(r.paid)}{totalPaid > 0 && <div className="text-xs text-gray-500">{Math.round((r.paid / totalPaid) * 100)}%</div>}</td></tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card title="Automatic follow-ups">
            <ul className="space-y-2 text-sm text-gray-700">
              <li>• The morning after a session: a thank-you with your booking link.</li>
              <li>• The morning after a project is marked <strong>Delivered</strong>: a wrap-up asking for the release date{s.reviewUrl ? " and a Google review" : <> (add your Google review link in <Link href="/settings" className="link">Studio Settings</Link> to ask for reviews too)</>}.</li>
              <li>• On release day (a Release event on the project): congratulations, and a review ask.</li>
            </ul>
            <p className="mt-3 text-xs text-gray-500">Change the wording or turn any of them off in <Link href="/admin/emails" className="link">Administration › Emails</Link>.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
