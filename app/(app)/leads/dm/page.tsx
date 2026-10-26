import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { REQUEST_SERVICES } from "@/lib/requestServices";
import { Card, Field, PageHeader } from "@/components/ui";
import { addDmLead } from "./actions";

export const metadata = { title: "Log a DM" };

/** Phone-friendly: someone DMs or comments asking about a session, log them as a lead and credit the post. */
export default async function DmLeadPage({ searchParams }: { searchParams: Promise<{ saved?: string; post?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const posts = await db.contentPost.findMany({ where: { studioId: user.studioId, status: "POSTED" }, orderBy: { postedAt: "desc" }, take: 20, select: { id: true, title: true } });
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Log a DM lead" subtitle="Someone messaged or commented about working together? Add them here so they don't get lost in the inbox." />
      {sp.saved && <p className="mb-4 rounded-md bg-emerald-50 px-4 py-2 text-sm text-emerald-800">Saved. Add the next one.</p>}
      <Card>
        <form action={addDmLead} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Where"><select name="platform" className="input">{["Instagram", "TikTok", "YouTube", "Facebook", "Email", "Text"].map((p) => <option key={p}>{p}</option>)}</select></Field>
            <Field label="Handle"><input name="handle" required autoCapitalize="none" placeholder="@artistname" className="input" /></Field>
          </div>
          <Field label="Name (if you know it)"><input name="name" className="input" /></Field>
          <Field label="Email (if they gave one)"><input name="email" type="email" className="input" /></Field>
          <Field label="Interested in"><select name="serviceType" className="input"><option value="">—</option>{REQUEST_SERVICES.map((s) => <option key={s}>{s}</option>)}</select></Field>
          <Field label="Which post brought them in"><select name="postId" defaultValue={sp.post ?? ""} className="input"><option value="">Not sure / profile</option>{posts.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></Field>
          <Field label="What they said"><textarea name="message" rows={3} className="input" /></Field>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary">Save lead</button>
            <button name="another" value="1" className="btn-secondary">Save and add another</button>
          </div>
        </form>
      </Card>
      <p className="mt-4 text-xs text-gray-500">Tip: add this page to your phone&apos;s home screen. Reply to them with your link-in-bio or booking link so the request gets tracked too.</p>
    </div>
  );
}
