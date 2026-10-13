import type { Artist, Lead } from "@prisma/client";
import { db } from "@/lib/db";
import { fullName, toDateInput } from "@/lib/format";
import { PROJECT_TYPES } from "@/lib/status";
import { Field, Select } from "./ui";

export async function LeadForm({ studioId, lead, action, submit }: {
  studioId: string;
  lead?: Lead & { artist?: Artist | null };
  action: (fd: FormData) => Promise<void>;
  submit: string;
}) {
  const [contacts, artists, team] = await Promise.all([
    db.contact.findMany({ where: { studioId }, orderBy: { firstName: "asc" } }),
    db.artist.findMany({ where: { studioId }, orderBy: { name: "asc" } }),
    db.user.findMany({ where: { studioId, active: true } }),
  ]);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      {lead && <input type="hidden" name="id" value={lead.id} />}
      <Field label="Lead title" className="sm:col-span-2"><input name="title" required defaultValue={lead?.title} placeholder="e.g. 5-song EP for The Wildflowers" className="input" /></Field>
      <Field label="Band / artist name" className="sm:col-span-2">
        <input name="artistName" list="lead-artists" defaultValue={lead?.artist?.name ?? lead?.artistName ?? ""} placeholder="e.g. Wyn Doran & The White Light" className="input" />
        <datalist id="lead-artists">{artists.map((a) => <option key={a.id} value={a.name} />)}</datalist>
        <span className="mt-1 block text-xs text-gray-500">The act the work is for. Pick an existing one or type a new name and it&apos;s added to Artists / Groups.</span>
      </Field>
      <Field label="Contact person"><Select name="contactId" defaultValue={lead?.contactId} placeholder="New person (fill in below)" options={contacts.map((c) => ({ value: c.id, label: fullName(c) }))} /></Field>
      <Field label="New person's name"><input name="name" defaultValue={lead?.name ?? ""} className="input" /></Field>
      <Field label="Email"><input name="email" type="email" defaultValue={lead?.email ?? ""} className="input" /></Field>
      <Field label="Phone"><input name="phone" defaultValue={lead?.phone ?? ""} className="input" /></Field>
      <Field label="Source"><input name="source" list="sources" defaultValue={lead?.source ?? ""} className="input" /></Field>
      <datalist id="sources"><option>Website form</option><option>Referral</option><option>Instagram</option><option>Google</option><option>Repeat client</option><option>Walk-in</option></datalist>
      <Field label="Project type"><Select name="projectType" defaultValue={lead?.projectType} placeholder="—" options={PROJECT_TYPES.map((t) => ({ value: t, label: t }))} /></Field>
      <Field label="Service"><input name="serviceType" placeholder="Recording, mixing, mastering…" defaultValue={lead?.serviceType ?? ""} className="input" /></Field>
      <Field label="Budget ($)"><input name="budget" inputMode="decimal" defaultValue={lead?.budget ? (lead.budget / 100).toString() : ""} className="input" /></Field>
      <Field label="Desired start"><input name="desiredDate" type="date" defaultValue={toDateInput(lead?.desiredDate)} className="input" /></Field>
      <Field label="Owner"><Select name="ownerId" defaultValue={lead?.ownerId} options={team.map((u) => ({ value: u.id, label: u.name }))} /></Field>
      <Field label="Details" className="sm:col-span-2"><textarea name="message" rows={4} defaultValue={lead?.message ?? ""} className="input" /></Field>
      <div className="sm:col-span-2"><button className="btn-primary">{submit}</button></div>
    </form>
  );
}
