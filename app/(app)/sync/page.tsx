import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, money, toDateInput } from "@/lib/format";
import { SYNC_STATUSES } from "@/lib/sync";
import { Badge, Card, Empty, Field, PageHeader, Select } from "@/components/ui";
import { deletePitch, recordPlacementFee, savePitch } from "./actions";

type Pitch = Awaited<ReturnType<typeof db.syncPitch.findMany>>[number];

function PitchForm({ pitch }: { pitch?: Pitch }) {
  return (
    <form action={savePitch} className="grid gap-3 sm:grid-cols-2">
      {pitch && <input type="hidden" name="id" value={pitch.id} />}
      <Field label="Song title"><input name="songTitle" required defaultValue={pitch?.songTitle ?? ""} className="input" /></Field>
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

export const metadata = { title: "Sync pitches" };

/** Sync pitches: songs sent to music supervisors, libraries and agencies, and what came of them. */
export default async function SyncPage() {
  const { studio } = await requireUser();
  const pitches = await db.syncPitch.findMany({ where: { studioId: studio.id }, include: { beat: true, income: true }, orderBy: { pitchedAt: "desc" } });
  const now = new Date();

  return (
    <>
      <PageHeader title="Sync pitches" subtitle="Keep track of every song you pitch for TV, film, ads and games." />
      <div className="max-w-3xl">
          <div id="pitches">
            <Card title="Sync pitches">
              {pitches.length === 0 ? <Empty>Log each pitch to a music supervisor, library or agency. Follow-up dates show in your morning email.</Empty> : (
                <ul className="divide-y divide-gray-100">
                  {pitches.map((p) => {
                    const due = p.followUpAt && p.followUpAt <= now && (p.status === "Pitched" || p.status === "Shortlisted");
                    return (
                      <li key={p.id} className="py-3 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{p.songTitle ?? p.beat?.title}</span>
                          <span className="text-gray-500">→ {p.target}{p.outlet && ` (${p.outlet})`}</span>
                          <Badge tone={p.status === "Placed" ? "green" : p.status === "Passed" ? "gray" : p.status === "Shortlisted" ? "blue" : "amber"}>{p.status}</Badge>
                          {p.fee ? <span>{money(p.fee)}</span> : null}
                          <span className={`ml-auto text-xs ${due ? "font-medium text-red-600" : "text-gray-500"}`}>{fmtDate(p.pitchedAt)}{p.followUpAt && ` · follow up ${fmtDate(p.followUpAt)}`}</span>
                        </div>
                        {p.status === "Placed" && p.fee && (p.income
                          ? <p className="mt-1 text-xs text-gray-500">Fee recorded in <Link href="/royalties" className="link">Royalties & income</Link>.</p>
                          : <form action={recordPlacementFee} className="mt-2 flex items-center gap-2"><input aria-label="Date" type="hidden" name="id" value={p.id} /><input name="date" type="date" defaultValue={toDateInput(now)} className="input w-auto py-1" /><button className="btn-secondary btn-sm">Record {money(p.fee)} as received</button></form>)}
                        <details className="mt-1"><summary className="cursor-pointer text-xs text-gray-500">Edit</summary><div className="mt-2"><PitchForm pitch={p} /></div><form action={deletePitch} className="mt-2"><input type="hidden" name="id" value={p.id} /><button className="text-xs text-red-600">Delete</button></form></details>
                      </li>
                    );
                  })}
                </ul>
              )}
              <details className="mt-4"><summary className="cursor-pointer text-sm font-medium">+ Log a pitch</summary><div className="mt-3"><PitchForm /></div></details>
            </Card>
          </div>
      </div>
    </>
  );
}
