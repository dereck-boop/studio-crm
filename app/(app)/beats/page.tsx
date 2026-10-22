import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, money, toDateInput } from "@/lib/format";
import { appUrl } from "@/lib/stripe";
import { ensureTiers, FILE_LABELS, SYNC_STATUSES } from "@/lib/beats";
import { CopyLink } from "@/components/CopyLink";
import { Badge, Card, Empty, Field, PageHeader, Select } from "@/components/ui";
import { deletePitch, recordPlacementFee, saveBeat, savePitch, saveTier } from "./actions";

type Pitch = Awaited<ReturnType<typeof db.syncPitch.findMany>>[number];
type Opt = { value: string; label: string };

function PitchForm({ pitch, beats }: { pitch?: Pitch; beats: Opt[] }) {
  return (
    <form action={savePitch} className="grid gap-3 sm:grid-cols-2">
      {pitch && <input type="hidden" name="id" value={pitch.id} />}
      <Field label="Beat"><Select name="beatId" defaultValue={pitch?.beatId} placeholder="— not in the catalog —" options={beats} /></Field>
      <Field label="Or song title"><input name="songTitle" defaultValue={pitch?.songTitle ?? ""} className="input" /></Field>
      <Field label="Pitched to"><input name="target" required defaultValue={pitch?.target} placeholder="Music supervisor, library or agency" className="input" /></Field>
      <Field label="For (show, film, brand, brief)"><input name="outlet" defaultValue={pitch?.outlet ?? ""} className="input" /></Field>
      <Field label="Pitched on"><input name="pitchedAt" type="date" defaultValue={toDateInput(pitch?.pitchedAt ?? new Date())} className="input" /></Field>
      <Field label="Follow up on"><input name="followUpAt" type="date" defaultValue={toDateInput(pitch?.followUpAt)} className="input" /></Field>
      <Field label="Status"><Select name="status" defaultValue={pitch?.status ?? "Pitched"} options={SYNC_STATUSES.map((s) => ({ value: s, label: s }))} /></Field>
      <Field label="Fee ($)"><input name="fee" defaultValue={pitch?.fee ? (pitch.fee / 100).toFixed(2) : ""} className="input" /></Field>
      <Field label="Notes" className="sm:col-span-2"><input name="notes" defaultValue={pitch?.notes ?? ""} className="input" /></Field>
      <div className="sm:col-span-2"><button className="btn-primary btn-sm">{pitch ? "Save" : "Add pitch"}</button></div>
    </form>
  );
}

/** The beat catalog, license tiers, what's sold, and sync pitches. */
export default async function BeatsPage() {
  const { studio } = await requireUser();
  await ensureTiers(studio.id);
  const [beats, tiers, sales, pitches] = await Promise.all([
    db.beat.findMany({ where: { studioId: studio.id }, include: { _count: { select: { sales: true } } }, orderBy: { createdAt: "desc" } }),
    db.licenseTier.findMany({ where: { studioId: studio.id }, orderBy: { sortOrder: "asc" } }),
    db.beatSale.findMany({ where: { studioId: studio.id }, include: { beat: true, tier: true, invoice: true }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.syncPitch.findMany({ where: { studioId: studio.id }, include: { beat: true, income: true }, orderBy: { pitchedAt: "desc" } }),
  ]);
  const storeUrl = `${appUrl()}/store/${studio.slug}`;
  const beatOpts = beats.map((b) => ({ value: b.id, label: b.title }));
  const paid = sales.filter((s) => s.invoice.status === "PAID");
  const now = new Date();

  return (
    <>
      <PageHeader title="Beats & sync" subtitle="Sell leases from your own store, and keep track of every sync pitch." actions={<a href={storeUrl} target="_blank" rel="noreferrer" className="btn-secondary">Open store</a>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title={`Catalog (${beats.length})`}>
            {beats.length === 0 ? <Empty>Add your first beat on the right. It stays hidden until you tick &ldquo;Show on the store&rdquo;.</Empty> : (
              <ul className="divide-y divide-gray-100">
                {beats.map((b) => (
                  <li key={b.id} className="flex items-center gap-3 py-2.5">
                    {b.artworkUrl ? <img src={b.artworkUrl} alt="" className="h-10 w-10 rounded object-cover" /> : <div className="h-10 w-10 rounded bg-gray-100" />}
                    <div className="min-w-0 flex-1">
                      <Link href={`/beats/${b.id}`} className="font-medium link">{b.title}</Link>
                      <div className="text-xs text-gray-500">{[b.bpm && `${b.bpm} BPM`, b.key, b.genre, ...b.moods].filter(Boolean).join(" · ") || "—"}</div>
                    </div>
                    {b.exclusiveAt ? <Badge tone="amber">sold exclusive</Badge> : b.published ? <Badge tone="green">on store</Badge> : <Badge>hidden</Badge>}
                    {b.syncReady && <Badge tone="blue">sync ready</Badge>}
                    {b._count.sales > 0 && <span className="text-xs text-gray-500">{b._count.sales} sold</span>}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Sales" actions={<span className="text-xs text-gray-500">{money(paid.reduce((s, x) => s + x.invoice.total, 0))} paid</span>}>
            {sales.length === 0 ? <Empty>Nothing sold yet.</Empty> : (
              <div className="-mx-5 overflow-x-auto">
                <table className="data-table">
                  <thead><tr><th>Date</th><th>Beat</th><th>License</th><th>Buyer</th><th className="text-right">Amount</th><th>Status</th></tr></thead>
                  <tbody>
                    {sales.map((s) => (
                      <tr key={s.id}>
                        <td>{fmtDate(s.createdAt)}</td>
                        <td>{s.beat.title}</td>
                        <td>{s.tier.name}</td>
                        <td>{s.buyerName}<div className="text-xs text-gray-500">{s.buyerEmail}</div></td>
                        <td className="text-right tabular-nums"><Link href={`/invoices/${s.invoiceId}`} className="link">{money(s.invoice.total)}</Link></td>
                        <td>{s.deliveredAt ? <Badge tone="green">delivered</Badge> : s.invoice.status === "PAID" ? <Badge tone="amber">paid</Badge> : <Badge>not paid</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-xs text-gray-500">Unpaid ones are people who picked a license and didn&apos;t pay yet; the usual invoice reminders go out to them.</p>
          </Card>

          <div id="pitches">
            <Card title="Sync pitches">
              {pitches.length === 0 ? <Empty>Log each pitch to a music supervisor, library or agency. Follow-up dates show in your morning email.</Empty> : (
                <ul className="divide-y divide-gray-100">
                  {pitches.map((p) => {
                    const due = p.followUpAt && p.followUpAt <= now && (p.status === "Pitched" || p.status === "Shortlisted");
                    return (
                      <li key={p.id} className="py-3 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{p.beat?.title ?? p.songTitle}</span>
                          <span className="text-gray-500">→ {p.target}{p.outlet && ` (${p.outlet})`}</span>
                          <Badge tone={p.status === "Placed" ? "green" : p.status === "Passed" ? "gray" : p.status === "Shortlisted" ? "blue" : "amber"}>{p.status}</Badge>
                          {p.fee ? <span>{money(p.fee)}</span> : null}
                          <span className={`ml-auto text-xs ${due ? "font-medium text-red-600" : "text-gray-500"}`}>{fmtDate(p.pitchedAt)}{p.followUpAt && ` · follow up ${fmtDate(p.followUpAt)}`}</span>
                        </div>
                        {p.status === "Placed" && p.fee && (p.income
                          ? <p className="mt-1 text-xs text-gray-500">Fee recorded in <Link href="/royalties" className="link">Royalties & income</Link>.</p>
                          : <form action={recordPlacementFee} className="mt-2 flex items-center gap-2"><input type="hidden" name="id" value={p.id} /><input name="date" type="date" defaultValue={toDateInput(now)} className="input w-auto py-1" /><button className="btn-secondary btn-sm">Record {money(p.fee)} as received</button></form>)}
                        <details className="mt-1"><summary className="cursor-pointer text-xs text-gray-500">Edit</summary><div className="mt-2"><PitchForm pitch={p} beats={beatOpts} /></div><form action={deletePitch} className="mt-2"><input type="hidden" name="id" value={p.id} /><button className="text-xs text-red-600">Delete</button></form></details>
                      </li>
                    );
                  })}
                </ul>
              )}
              <details className="mt-4"><summary className="cursor-pointer text-sm font-medium">+ Log a pitch</summary><div className="mt-3"><PitchForm beats={beatOpts} /></div></details>
            </Card>
          </div>
        </div>

        <div className="space-y-6">
          <Card title="Beat store">
            <p className="break-all text-sm font-medium">{storeUrl}</p>
            <div className="mt-3 flex flex-wrap gap-2"><CopyLink url={storeUrl} label="Copy link" /><Link href="/links" className="btn-secondary">Make a tracked link</Link></div>
            <p className="mt-3 text-xs text-gray-500">Buyers pay by card through a normal invoice. When it&apos;s paid they get their license and download links by email automatically.</p>
          </Card>
          <Card title="Add a beat">
            <form action={saveBeat} className="space-y-3">
              <Field label="Title"><input name="title" required className="input" /></Field>
              <div className="grid grid-cols-2 gap-2"><Field label="BPM"><input name="bpm" type="number" className="input" /></Field><Field label="Key"><input name="key" className="input" /></Field></div>
              <Field label="Preview (tagged MP3 link)"><input name="previewUrl" placeholder="https://…mp3" className="input" /></Field>
              <button className="btn-primary w-full">Add beat</button>
              <p className="text-xs text-gray-500">You&apos;ll add the delivery files, artwork and moods next.</p>
            </form>
          </Card>
          <Card title="License tiers">
            <div className="space-y-3">
              {tiers.map((t) => (
                <details key={t.id} className="rounded border border-gray-200 p-3">
                  <summary className="flex cursor-pointer items-center justify-between gap-2 text-sm">
                    <span className="font-medium">{t.name}</span>
                    <span>{money(t.price)} {!t.active && <Badge>off</Badge>}</span>
                  </summary>
                  <form action={saveTier} className="mt-3 space-y-2">
                    <input type="hidden" name="id" value={t.id} />
                    <input name="name" defaultValue={t.name} className="input" />
                    <div className="grid grid-cols-2 gap-2"><input name="price" defaultValue={(t.price / 100).toFixed(2)} className="input" aria-label="Price" /><input name="sortOrder" type="number" defaultValue={t.sortOrder} className="input" aria-label="Order" /></div>
                    <div className="flex flex-wrap gap-3 text-xs">
                      {Object.entries(FILE_LABELS).map(([k, label]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name={`file_${k}`} defaultChecked={t.files.includes(k)} /> {label}</label>)}
                      <label className="flex items-center gap-1"><input type="checkbox" name="exclusive" defaultChecked={t.exclusive} /> Exclusive</label>
                      <label className="flex items-center gap-1"><input type="checkbox" name="active" defaultChecked={t.active} /> On sale</label>
                    </div>
                    <textarea name="terms" rows={8} defaultValue={t.terms} className="input text-xs" />
                    <button className="btn-secondary btn-sm">Save</button>
                  </form>
                </details>
              ))}
            </div>
            <p className="mt-3 text-xs text-gray-500">The license wording is a plain-English starting point. Have a music lawyer read it before you sell. {"{{beat}}"}, {"{{buyer}}"}, {"{{artist}}"}, {"{{date}}"} and {"{{studio_name}}"} are filled in for each sale, and each buyer keeps the wording they agreed to.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
