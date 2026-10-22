import Link from "next/link";
import { db } from "@/lib/db";
import { fmtDate, fmtDateTime, fullName, toDateInput } from "@/lib/format";
import { INACTIVE_BOOKING } from "@/lib/status";
import { checkInGear, checkOutGear } from "@/app/(app)/equipment/actions";
import { ClientSelect } from "./ClientSelect";
import { Badge, Field } from "./ui";

const STATUS = { AVAILABLE: ["green", "In the studio"], CHECKED_OUT: ["amber", "Checked out"], REPAIR: ["red", "In repair"], RETIRED: ["gray", "Retired"] } as const;

/** Where an item is right now, and the form to check it out or back in. Used on the gear page and the scan page. */
export async function GearCheck({ studioId, gear, back }: { studioId: string; gear: { id: string; name: string; status: keyof typeof STATUS }; back: string }) {
  const [open, contacts, sessions] = await Promise.all([
    db.equipmentCheckout.findFirst({ where: { equipmentId: gear.id, checkedInAt: null }, include: { contact: true, user: true, booking: true } }),
    db.contact.findMany({ where: { studioId }, orderBy: { firstName: "asc" }, select: { id: true, firstName: true, lastName: true } }),
    db.booking.findMany({ where: { studioId, status: { notIn: INACTIVE_BOOKING }, endsAt: { gt: new Date() }, startsAt: { lt: new Date(Date.now() + 14 * 864e5) } }, orderBy: { startsAt: "asc" }, take: 30, select: { id: true, title: true, startsAt: true } }),
  ]);
  const [tone, label] = STATUS[gear.status];
  const late = open?.dueBackAt && open.dueBackAt < new Date();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={tone}>{label}</Badge>
        {open && (
          <span>
            with <strong>{open.contact ? <Link href={`/contacts/${open.contact.id}`} className="link">{fullName(open.contact)}</Link> : open.outTo}</strong> since {fmtDateTime(open.checkedOutAt)}
            {open.dueBackAt && <> · due back {fmtDate(open.dueBackAt)} {late && <Badge tone="red">late</Badge>}</>}
            {open.booking && <> · for <Link href={`/bookings/${open.booking.id}`} className="link">{open.booking.title}</Link></>}
            {open.conditionOut && <span className="block text-xs text-gray-500">Condition when it left: {open.conditionOut}</span>}
          </span>
        )}
      </div>
      {open ? (
        <form action={checkInGear} className="space-y-3 rounded-md border border-gray-200 p-3">
          <input type="hidden" name="id" value={gear.id} /><input type="hidden" name="back" value={back} />
          <Field label="Condition coming back"><input name="conditionIn" placeholder="e.g. Fine, all cables back" className="input" /></Field>
          <details className="text-sm">
            <summary className="cursor-pointer text-red-700">Something&apos;s damaged or missing</summary>
            <div className="mt-2 space-y-2">
              <textarea name="damage" rows={2} placeholder="What's wrong" className="input" />
              <label className="flex items-center gap-2"><input type="checkbox" name="sendToRepair" defaultChecked /> Take it out of service for repair</label>
              {open.contactId && <label className="flex items-center gap-2"><input type="checkbox" name="chargeClient" /> They should pay for it (you&apos;ll set the amount when it&apos;s fixed)</label>}
            </div>
          </details>
          <button className="btn-primary">Check in</button>
        </form>
      ) : gear.status !== "RETIRED" && (
        <form action={checkOutGear} className="grid gap-3 rounded-md border border-gray-200 p-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={gear.id} /><input type="hidden" name="back" value={back} />
          <div className="sm:col-span-2"><ClientSelect name="contactId" label="To a client" placeholder="— not a client —" options={contacts.map((c) => ({ value: c.id, label: fullName(c) }))} /></div>
          <Field label="Or to (name)"><input name="outTo" placeholder="e.g. Sam (engineer), repair shop" className="input" /></Field>
          <Field label="Due back"><input name="dueBackAt" type="date" defaultValue={toDateInput(new Date(Date.now() + 864e5))} className="input" /></Field>
          <Field label="For a session (optional)">
            <select name="bookingId" className="input"><option value="">—</option>{sessions.map((s) => <option key={s.id} value={s.id}>{fmtDate(s.startsAt)} · {s.title}</option>)}</select>
          </Field>
          <Field label="Condition now"><input name="conditionOut" placeholder="e.g. Small scratch on the grille" className="input" /></Field>
          <div className="sm:col-span-2"><button className="btn-primary">Check out</button>{gear.status === "REPAIR" && <span className="ml-2 text-xs text-amber-700">It&apos;s marked as in repair.</span>}</div>
        </form>
      )}
    </div>
  );
}
