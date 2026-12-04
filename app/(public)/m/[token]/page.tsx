import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { balance } from "@/lib/invoices";
import { uploadedFiles } from "@/lib/mastering";
import { mixFileName, parseTracks, readRates } from "@/lib/masteringRates";
import { TrackListEditor } from "@/components/TrackListEditor";
import { confirmFiles, saveOrderDetails } from "./actions";

export const metadata = { title: "Your mastering order", robots: { index: false } };
export const dynamic = "force-dynamic";

const size = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);

function Step({ n, title, done, id, children }: { n: number; title: string; done: boolean; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-6 p-6 sm:p-8">
      <h2 className="flex items-center gap-3 text-xl text-black">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs ${done ? "border-emerald-600 bg-emerald-600 text-white" : "border-gray-400 text-gray-600"}`}>{done ? "✓" : n}</span>
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/**
 * The client's one page for a mastering job: pay, list the songs, send the mixes, confirm.
 * It stays open afterwards so they can swap a mix or add a note before work starts.
 */
export default async function MasteringOrderPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ saved?: string; sent?: string }> }) {
  const { token } = await params;
  const { saved, sent } = await searchParams;
  const o = await db.masteringOrder.findUnique({ where: { token }, include: { studio: true, contact: true } });
  if (!o) notFound();
  const s = o.studio;
  const [invoice, quote, files] = await Promise.all([
    o.invoiceId ? db.invoice.findUnique({ where: { id: o.invoiceId } }) : null,
    o.quoteId ? db.quote.findUnique({ where: { id: o.quoteId } }) : null,
    uploadedFiles(o).catch(() => null),
  ]);
  const live = invoice && invoice.status !== "VOID" ? invoice : null;
  const due = live ? balance(live) : 0;
  const paid = Boolean(live && live.total > 0 && due === 0);
  const tracks = parseTracks(o.tracks);
  const expected = o.songCount + o.altCount;
  const rates = readRates(s.masteringRates);
  const example = mixFileName(1, o.artist, tracks[0]?.title ?? "Song Title");
  const haveFiles = Boolean(files?.length || o.filesLink);

  return (
    <div className="space-y-5">
      <header className="px-1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {s.logoUrl && <img src={s.logoUrl} alt="" className="mb-4 max-h-14 max-w-[200px] object-contain" />}
        <p className="text-xs uppercase tracking-[0.16em] text-gray-500">Mastering order</p>
        <h1 className="mt-1 text-3xl text-black">{o.artist} – {o.title}</h1>
        <p className="mt-1 text-sm text-gray-500">
          {o.songCount} song{o.songCount === 1 ? "" : "s"}{o.altCount ? ` plus ${o.altCount} alternate version${o.altCount === 1 ? "" : "s"}` : ""} · {o.formats.join(", ") || "Streaming / digital"}{o.rush ? " · Rush" : ""}
        </p>
      </header>

      {sent && <p className="rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Thanks, {s.name} has everything. A confirmation is on its way to your inbox.</p>}
      {o.submittedAt && !sent && <p className="rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Everything is in{paid || o.trusted ? ` and you're in the queue. Turnaround is ${o.rush ? "24 hours" : rates.turnaround.replace(/ after .*/, "")}.` : ". The turnaround clock starts once the invoice is paid."} You can still swap a mix or change a note below until work starts.</p>}

      {!live ? (
        <section className="card p-6 sm:p-8">
          <h2 className="text-xl text-black">Your quote comes first</h2>
          <p className="mt-2 text-sm text-gray-600">Once the quote is accepted, this page opens up for payment and your mixes.</p>
          {quote && ["SENT", "DRAFT"].includes(quote.status) && quote.sentAt && <p className="mt-4"><a href={`/q/${quote.publicToken}`} className="btn-primary px-6">Review quote {quote.number}</a></p>}
        </section>
      ) : (
        <>
          <Step n={1} title="Pay the invoice" done={paid}>
            {paid ? (
              <p className="text-sm text-gray-600">Invoice {live.number} is paid in full. Thank you! <a href={`/i/${live.publicToken}`} className="link">View receipt</a></p>
            ) : (
              <>
                <p className="text-sm text-gray-600">Invoice {live.number}: <strong>{money(due, s.currency)}</strong> due. {o.trusted ? "Work starts as soon as your files are in." : "Mastering starts once it's paid and your files are in. You can do the steps on this page in any order."}</p>
                <p className="mt-4"><a href={`/i/${live.publicToken}`} className="btn-primary px-6">View and pay invoice</a></p>
              </>
            )}
          </Step>

          <Step n={2} title="Track list and notes" done={Boolean(o.detailsAt)} id="details">
            {saved && <p className="mb-4 rounded-md bg-emerald-50 px-4 py-2 text-sm text-emerald-800">Saved.</p>}
            <form action={saveOrderDetails} className="space-y-5">
              <input type="hidden" name="token" value={token} />
              <TrackListEditor initial={tracks} count={o.songCount} />
              <label className="block">
                <span className="block text-sm font-medium text-gray-900">References</span>
                <span className="mb-1 block text-xs text-gray-500">Links to records you want this to sit beside, and what you like about them.</span>
                <textarea name="references" rows={3} maxLength={4000} defaultValue={o.references ?? ""} className="input" />
              </label>
              <label className="block">
                <span className="block text-sm font-medium text-gray-900">Notes</span>
                <span className="mb-1 block text-xs text-gray-500">Anything about the mixes, gaps or crossfades between songs, which files are the alternate versions{o.formats.some((f) => f === "Vinyl" || f === "Cassette") ? ", where you'd like the sides to split" : ""}.</span>
                <textarea name="uploadNotes" rows={3} maxLength={4000} defaultValue={o.uploadNotes ?? o.notes ?? ""} className="input" />
              </label>
              <label className="block">
                <span className="block text-sm font-medium text-gray-900">{o.dropboxRequestUrl ? "Already have the mixes in a folder? Paste the link" : "Link to your mixes"}</span>
                <span className="mb-1 block text-xs text-gray-500">{o.dropboxRequestUrl ? "Optional. Dropbox, Google Drive or WeTransfer, instead of uploading in step 3." : "A Dropbox, Google Drive or WeTransfer link to a folder with all the files."}</span>
                <input name="filesLink" maxLength={600} defaultValue={o.filesLink ?? ""} placeholder="https://" className="input" />
              </label>
              <div className="flex justify-end"><button className="btn-primary px-6">{o.detailsAt ? "Save changes" : "Save track list"}</button></div>
            </form>
          </Step>

          <Step n={3} title="Send your mixes" done={haveFiles} id="files">
            <ul className="list-disc space-y-1 pl-5 text-sm text-gray-600">
              <li>Stereo WAV or AIFF, 24-bit or 32-bit float, at the sample rate you mixed at.</li>
              <li>No limiter on the mix bus, and peaks below 0 dBFS. If you have a louder reference version, send that too and say so in the notes.</li>
              <li>Leave a second or two of silence before and after each song.</li>
              <li>Name files in track order, like <span className="font-mono text-[13px] text-black">{example}</span></li>
            </ul>
            {o.dropboxRequestUrl && (
              <p className="mt-5"><a href={o.dropboxRequestUrl} target="_blank" rel="noopener noreferrer" className="btn-primary px-6">Upload your mixes</a><span className="ml-3 text-xs text-gray-500">Opens a secure Dropbox upload. No account needed.</span></p>
            )}
            {files && files.length > 0 && (
              <div className="mt-5">
                <p className="text-sm font-medium text-gray-900">Received so far: {files.length} file{files.length === 1 ? "" : "s"}{expected > 0 && files.length !== expected ? ` (expecting ${expected})` : ""}</p>
                <ul className="mt-2 divide-y divide-gray-100 rounded border border-gray-200 text-sm">
                  {files.map((f) => <li key={f.name} className="flex justify-between gap-4 px-3 py-2"><span className="break-all font-mono text-[13px]">{f.name}</span><span className="shrink-0 text-gray-500">{size(f.size)}</span></li>)}
                </ul>
              </div>
            )}
            {o.dropboxRequestUrl && (
              <form method="get" action={`/m/${token}`} className="mt-3 text-xs text-gray-500">
                Just uploaded? <button className="link">Refresh the list</button>. To replace a mix, upload the new one with a version in its name (for example &ldquo;v2&rdquo;) and mention it in your notes.
              </form>
            )}
            {o.filesLink && <p className="mt-4 text-sm text-gray-600">Your link: <a href={o.filesLink} target="_blank" rel="noopener noreferrer" className="link break-all">{o.filesLink}</a></p>}
            {!o.dropboxRequestUrl && !o.filesLink && <p className="mt-4 text-sm text-gray-600">Add a link to your files in step 2.</p>}
          </Step>

          <Step n={4} title={o.submittedAt ? "Sent a new mix? Confirm again" : "Confirm you've sent everything"} done={Boolean(o.submittedAt)}>
            <p className="text-sm text-gray-600">{o.submittedAt ? "If you've uploaded a replacement since confirming, press the button so the new file list goes to the studio." : "Press this when the track list is saved and every file is in. You'll get an email listing what was received."}</p>
            <form action={confirmFiles} className="mt-4">
              <input type="hidden" name="token" value={token} />
              <button className={o.submittedAt ? "btn-secondary px-6" : "btn-primary px-6"}>{o.submittedAt ? "Confirm updated files" : "I've sent everything"}</button>
            </form>
          </Step>
        </>
      )}
      <p className="px-1 text-center text-xs text-gray-500">Questions? {s.email ? <a href={`mailto:${s.email}`} className="link">{s.email}</a> : s.name}</p>
    </div>
  );
}
