import type { Equipment } from "@prisma/client";
import { toDateInput } from "@/lib/format";
import { GEAR_CATEGORIES } from "@/lib/gear";
import { Field } from "./ui";

const dollars = (c: number | null | undefined) => (c != null ? String(c / 100) : "");

export function GearForm({ gear, locations, action, children }: {
  gear?: Equipment;
  locations: string[];
  action: (fd: FormData) => Promise<void>;
  children: React.ReactNode;
}) {
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      {gear && <input type="hidden" name="id" value={gear.id} />}
      <Field label="Item" className="sm:col-span-2"><input name="name" required defaultValue={gear?.name} placeholder="e.g. Neumann U 87 Ai" className="input" /></Field>
      <Field label="Make"><input name="make" defaultValue={gear?.make ?? ""} placeholder="Neumann" className="input" /></Field>
      <Field label="Model"><input name="model" defaultValue={gear?.model ?? ""} placeholder="U 87 Ai" className="input" /></Field>
      <Field label="Category">
        <input name="category" list="gear-categories" defaultValue={gear?.category ?? ""} className="input" />
        <datalist id="gear-categories">{GEAR_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
      <Field label="Serial number"><input name="serialNumber" defaultValue={gear?.serialNumber ?? ""} className="input" /></Field>
      <Field label="Purchase date"><input name="purchaseDate" type="date" defaultValue={toDateInput(gear?.purchaseDate)} className="input" /></Field>
      <Field label="Purchase price ($)"><input name="purchasePrice" inputMode="decimal" defaultValue={dollars(gear?.purchasePrice)} className="input" /></Field>
      <Field label="Current value ($)"><input name="currentValue" inputMode="decimal" defaultValue={dollars(gear?.currentValue)} className="input" /></Field>
      <Field label="Location">
        <input name="location" list="gear-locations" defaultValue={gear?.location ?? ""} placeholder="Studio A, storage…" className="input" />
        <datalist id="gear-locations">{locations.map((l) => <option key={l} value={l} />)}</datalist>
      </Field>
      <Field label="Asset tag"><input name="assetTag" defaultValue={gear?.assetTag ?? ""} className="input" /></Field>
      <Field label="Barcode (optional)"><input name="barcode" defaultValue={gear?.barcode ?? ""} placeholder="Scan an existing sticker, or leave blank" className="input font-mono" /></Field>
      <Field label="Rental rate ($ per day)"><input name="rentalRate" inputMode="decimal" defaultValue={dollars(gear?.rentalRate)} placeholder="If clients can rent it" className="input" /></Field>
      <Field label="Status">
        <select key={gear?.status} name="status" defaultValue={gear?.status ?? "AVAILABLE"} className="input">
          <option value="AVAILABLE">In service</option><option value="CHECKED_OUT">Out / on loan</option><option value="REPAIR">In repair</option><option value="RETIRED">Sold / retired</option>
        </select>
      </Field>
      <Field label="Photo link" className="sm:col-span-2"><input name="photoUrl" type="url" defaultValue={gear?.photoUrl ?? ""} placeholder="Link to a photo (Dropbox, Google Photos…), handy for claims" className="input" /></Field>
      <Field label="Notes" className="sm:col-span-2"><textarea name="notes" rows={3} defaultValue={gear?.notes ?? ""} placeholder="Mods, accessories, receipts location…" className="input" /></Field>
      {children}
    </form>
  );
}
