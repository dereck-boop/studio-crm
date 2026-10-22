import { db } from "@/lib/db";
import { readUnsubscribe } from "@/lib/newsletter";
import { resubscribe, unsubscribe } from "./actions";

/** Newsletter opt-out. Invoices, booking and session emails still go out. */
export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = readUnsubscribe(token);
  const c = id ? await db.contact.findUnique({ where: { id }, include: { studio: { select: { name: true } } } }) : null;
  return (
    <main className="min-h-screen bg-black px-4 py-12">
      <div className="mx-auto max-w-md rounded-md bg-white px-7 py-9 text-center">
        {!c ? <p>This link isn&apos;t valid.</p> : c.unsubscribedAt ? (
          <>
            <h1 className="text-3xl">You&apos;re unsubscribed</h1>
            <p className="mt-3 text-sm text-gray-600">You won&apos;t get newsletters from {c.studio.name}. Emails about your own sessions and invoices still come through.</p>
            <form action={resubscribe} className="mt-6"><input type="hidden" name="token" value={token} /><button className="btn-secondary">Subscribe again</button></form>
          </>
        ) : (
          <>
            <h1 className="text-3xl">Unsubscribe?</h1>
            <p className="mt-3 text-sm text-gray-600">Stop newsletters from {c.studio.name} to {c.email}.</p>
            <form action={unsubscribe} className="mt-6"><input type="hidden" name="token" value={token} /><button className="btn-primary">Unsubscribe</button></form>
          </>
        )}
      </div>
    </main>
  );
}
