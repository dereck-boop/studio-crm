import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fullName } from "@/lib/format";
import { leaveKindWords } from "./actions";

export default async function KindWordsPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ thanks?: string }> }) {
  const { token } = await params;
  const thanks = Boolean((await searchParams).thanks);
  const p = await db.project.findUnique({ where: { feedbackToken: token }, include: { client: true, studio: true } });
  if (!p) notFound();
  return (
    <main className="min-h-screen bg-black px-4 py-12">
      <div className="mx-auto max-w-lg rounded-md bg-white px-7 py-9">
        <img src="/quiethouse-logo.png" alt={p.studio.name} className="mb-6 h-auto w-[160px]" />
        {thanks ? (
          <>
            <h1 className="text-3xl">Thank you</h1>
            <p className="mt-3 text-gray-700">That means a lot. Good luck with the release!</p>
          </>
        ) : (
          <>
            <h1 className="text-3xl">How was it working on {p.name}?</h1>
            <p className="mt-2 text-sm text-gray-600">A sentence or two is perfect. It helps other artists decide whether {p.studio.name} is right for them.</p>
            <form action={leaveKindWords} className="mt-6 space-y-4">
              <input type="hidden" name="token" value={token} />
              <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
              <textarea aria-label="What was it like? What did you like about how the record turned out?" name="body" required rows={5} className="input" placeholder="What was it like? What did you like about how the record turned out?" />
              <label className="block"><span className="label">Your name as it should appear</span><input name="name" defaultValue={p.client ? fullName(p.client) : ""} className="input" /></label>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="canShare" defaultChecked className="mt-1" /><span>{p.studio.name} can share this on its website and social media.</span></label>
              <button className="btn-primary">Send</button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
