import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtDateTime, fullName, money } from "@/lib/format";
import { bookingTone, projectTone } from "@/lib/status";
import { ContactForm } from "@/components/ContactForm";
import { NotesPanel } from "@/components/NotesPanel";
import { TasksPanel } from "@/components/TasksPanel";
import { Badge, Card, PageHeader } from "@/components/ui";
import { deleteContact, updateContact } from "../actions";

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const contact = await db.contact.findFirst({
    where: { id, studioId: user.studioId },
    include: {
      company: true,
      artists: { include: { artist: true } },
      projects: { orderBy: { createdAt: "desc" } },
      bookings: { orderBy: { startsAt: "desc" }, take: 10, include: { room: true } },
      invoices: { orderBy: { issueDate: "desc" }, take: 10 },
    },
  });
  if (!contact) notFound();
  const path = `/contacts/${id}`;
  return (
    <>
      <PageHeader
        title={fullName(contact)}
        subtitle={[contact.role, contact.company?.name, contact.email, contact.phone].filter(Boolean).join(" · ")}
        actions={
          <>
            <Link href={`/projects/new?clientId=${id}`} className="btn-secondary">New project</Link>
            <Link href={`/bookings/new?contactId=${id}`} className="btn-primary">Book session</Link>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Project history">
            {contact.projects.length === 0 ? <p className="text-sm text-gray-500">No projects yet.</p> : (
              <ul className="divide-y divide-gray-100">
                {contact.projects.map((p) => (
                  <li key={p.id} className="flex items-center justify-between py-2 text-sm">
                    <Link href={`/projects/${p.id}`} className="link">{p.name}</Link>
                    <Badge tone={projectTone[p.status]}>{p.status.replace("_", " ")}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Recent bookings">
            {contact.bookings.length === 0 ? <p className="text-sm text-gray-500">No bookings yet.</p> : (
              <ul className="divide-y divide-gray-100">
                {contact.bookings.map((b) => (
                  <li key={b.id} className="flex items-center justify-between py-2 text-sm">
                    <Link href={`/bookings/${b.id}`} className="link">{fmtDateTime(b.startsAt)} · {b.room.name}</Link>
                    <Badge tone={bookingTone[b.status]}>{b.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {contact.invoices.length > 0 && (
            <Card title="Invoices">
              <ul className="divide-y divide-gray-100">
                {contact.invoices.map((i) => (
                  <li key={i.id} className="flex justify-between py-2 text-sm">
                    <Link href={`/invoices/${i.id}`} className="link">{i.number} · {fmtDate(i.issueDate)}</Link>
                    <span>{money(i.total)} · {i.status}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <NotesPanel parent={{ contactId: id }} path={path} />
        </div>
        <div className="space-y-6">
          <TasksPanel parent={{ contactId: id }} path={path} studioId={user.studioId} />
          {contact.artists.length > 0 && (
            <Card title="Artists / groups">
              {contact.artists.map((a) => (
                <Link key={a.artistId} href={`/artists/${a.artistId}`} className="block text-sm link">{a.artist.name}</Link>
              ))}
            </Card>
          )}
          <Card title="Details">
            <ContactForm studioId={user.studioId} contact={contact} action={updateContact} submit="Save" />
            <form action={deleteContact} className="mt-4 border-t border-gray-100 pt-4">
              <input type="hidden" name="id" value={id} />
              <button className="btn-danger btn-sm">Delete contact</button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
