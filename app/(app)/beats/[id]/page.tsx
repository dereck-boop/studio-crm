import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { deleteBeat, saveBeat } from "../actions";

export default async function BeatPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const b = await db.beat.findFirst({
    where: { id, studioId: user.studioId },
    include: { sales: { include: { tier: true, invoice: true }, orderBy: { createdAt: "desc" } }, pitches: { orderBy: { pitchedAt: "desc" } }, income: true },
  });
  if (!b) notFound();
  return (
    <>
      <PageHeader title={b.title} subtitle={b.exclusiveAt ? <Badge tone="amber">Sold exclusively {fmtDate(b.exclusiveAt)}</Badge> : b.published ? "On the store" : "Hidden from the store"} actions={<Link href="/beats" className="btn-secondary">All beats</Link>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Details" className="lg:col-span-2">
          <form action={saveBeat} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={b.id} />
            <Field label="Title"><input name="title" required defaultValue={b.title} className="input" /></Field>
            <Field label="Genre"><input name="genre" defaultValue={b.genre ?? ""} className="input" /></Field>
            <Field label="BPM"><input name="bpm" type="number" defaultValue={b.bpm ?? ""} className="input" /></Field>
            <Field label="Key"><input name="key" defaultValue={b.key ?? ""} className="input" /></Field>
            <Field label="Moods (comma separated)" className="sm:col-span-2"><input name="moods" defaultValue={b.moods.join(", ")} placeholder="dark, cinematic, bouncy" className="input" /></Field>
            <Field label="Preview: tagged MP3 anyone can play"><input name="previewUrl" defaultValue={b.previewUrl ?? ""} className="input" /></Field>
            <Field label="Artwork link"><input name="artworkUrl" defaultValue={b.artworkUrl ?? ""} className="input" /></Field>
            <p className="text-xs text-gray-500 sm:col-span-2">Delivery files are only shown to buyers after they pay. Use share links from Dropbox, Google Drive or review.quiet.house.</p>
            <Field label="MP3 (untagged)"><input name="mp3Url" defaultValue={b.mp3Url ?? ""} className="input" /></Field>
            <Field label="WAV"><input name="wavUrl" defaultValue={b.wavUrl ?? ""} className="input" /></Field>
            <Field label="Stems (zip)"><input name="stemsUrl" defaultValue={b.stemsUrl ?? ""} className="input" /></Field>
            <Field label="Notes"><input name="notes" defaultValue={b.notes ?? ""} className="input" /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked={b.published} disabled={Boolean(b.exclusiveAt)} /> Show on the store</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="syncReady" defaultChecked={b.syncReady} /> Sync ready (no samples, I own all of it)</label>
            <div className="sm:col-span-2"><button className="btn-primary">Save</button></div>
          </form>
          {b.previewUrl && <audio controls preload="none" src={b.previewUrl} className="mt-4 w-full" />}
        </Card>
        <div className="space-y-6">
          <Card title={`Sales (${b.sales.length})`}>
            <ul className="space-y-2 text-sm">
              {b.sales.map((s) => <li key={s.id} className="flex justify-between gap-2"><span>{s.buyerName} · {s.tier.name}</span><Link href={`/invoices/${s.invoiceId}`} className="link">{money(s.invoice.total)}</Link></li>)}
              {b.sales.length === 0 && <li className="text-gray-500">None yet.</li>}
            </ul>
          </Card>
          <Card title="Sync pitches" actions={<Link href="/beats#pitches" className="text-xs link">Log a pitch</Link>}>
            <ul className="space-y-2 text-sm">
              {b.pitches.map((p) => <li key={p.id}>{p.target}{p.outlet && ` · ${p.outlet}`} <Badge>{p.status}</Badge></li>)}
              {b.pitches.length === 0 && <li className="text-gray-500">None yet.</li>}
            </ul>
          </Card>
          {b.sales.length === 0 && <form action={deleteBeat}><input type="hidden" name="id" value={b.id} /><button className="text-xs text-red-600">Delete beat</button></form>}
        </div>
      </div>
    </>
  );
}
