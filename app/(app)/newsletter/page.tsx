import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { AUDIENCES, type Audience } from "@/lib/newsletter";
import { aiConfigured } from "@/lib/ai";
import { emailConfigured } from "@/lib/email";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { createCampaign } from "./actions";

const IDEAS = ["Open dates this month", "A record I just finished and what we did on it", "Holiday gift cards", "A mixing tip artists can use at home", "Studio news: new gear or a new room"];

export const metadata = { title: "Newsletter" };

export default async function NewsletterPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const { error } = await searchParams;
  const [campaigns, unsubscribed] = await Promise.all([
    db.campaign.findMany({ where: { studioId: user.studioId }, orderBy: { createdAt: "desc" } }),
    db.contact.count({ where: { studioId: user.studioId, unsubscribedAt: { not: null } } }),
  ]);
  return (
    <>
      <PageHeader title="Newsletter" subtitle="Email past clients, open leads or your network: open dates, new work, offers. Everyone gets an unsubscribe link." />
      {error && <p className="mb-4 rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-900">{error}</p>}
      {!emailConfigured() && <p className="mb-4 rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-900">Email isn&apos;t set up (RESEND_API_KEY), so nothing can be sent yet.</p>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="card">
            {campaigns.length === 0 ? <Empty>No newsletters yet.</Empty> : (
              <table className="data-table">
                <thead><tr><th>Subject</th><th>To</th><th>Status</th><th className="text-right">Sent</th></tr></thead>
                <tbody>{campaigns.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/newsletter/${c.id}`} className="font-medium link">{c.subject}</Link></td>
                    <td className="text-xs">{AUDIENCES[c.audience as Audience] ?? c.audience}{c.tag && `: ${c.tag}`}</td>
                    <td>{c.status === "SENT" ? <Badge tone="green">sent {fmtDate(c.sentAt)}</Badge> : <Badge>{c.status.toLowerCase()}</Badge>}</td>
                    <td className="text-right">{c.status === "SENT" ? c.sentCount : "—"}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </div>
          {unsubscribed > 0 && <p className="mt-3 text-xs text-gray-500">{unsubscribed} contact{unsubscribed === 1 ? " has" : "s have"} unsubscribed and won&apos;t get newsletters.</p>}
        </div>
        <Card title="New newsletter">
          <form action={createCampaign} className="space-y-3">
            {aiConfigured() ? (
              <>
                <Field label="What's it about? (AI writes a first draft)"><textarea name="brief" rows={3} className="input" placeholder="I have 4 open days in November, 10% off for past clients who book by the 15th" /></Field>
                <div className="flex flex-wrap gap-1">{IDEAS.map((i) => <span key={i} className="rounded-full border border-gray-200 px-2 py-0.5 text-xs text-gray-600">{i}</span>)}</div>
                <button className="btn-primary w-full">Write a draft</button>
                <p className="text-xs text-gray-500">Or leave it empty for a blank one.</p>
              </>
            ) : <button className="btn-primary w-full">Start a newsletter</button>}
          </form>
        </Card>
      </div>
    </>
  );
}
