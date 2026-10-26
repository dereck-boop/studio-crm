import Link from "next/link";
import { addDays } from "date-fns";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { format, inTz } from "@/lib/format";
import { FORMATS, PLATFORMS, POST_STATUSES, pillarsOf, weekProgress, weekStart, type PostStatus } from "@/lib/content";
import { aiConfigured } from "@/lib/ai";
import { Card, Empty, Field, PageHeader } from "@/components/ui";
import { addIdea, addStarterIdeas, aiIdeas, schedulePost, setPostStatus } from "./actions";

type View = "calendar" | "board" | "ideas";
const VIEWS: [View, string][] = [["calendar", "Calendar"], ["board", "Board"], ["ideas", "Idea bank"]];

export const metadata = { title: "Content planner" };

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ view?: string; weeks?: string; msg?: string; error?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const view: View = VIEWS.some(([v]) => v === sp.view) ? (sp.view as View) : "calendar";
  const weeks = Math.min(Math.max(Number(sp.weeks) || 4, 1), 12);
  const start = weekStart(new Date());
  const end = addDays(start, weeks * 7);
  const pillars = pillarsOf(user.studio);
  const [posts, progress, ideaCount] = await Promise.all([
    view === "calendar"
      ? db.contentPost.findMany({ where: { studioId: user.studioId, OR: [{ scheduledAt: { gte: start, lt: end } }, { postedAt: { gte: start, lt: end } }] }, orderBy: { scheduledAt: "asc" } })
      : view === "board"
        ? db.contentPost.findMany({ where: { studioId: user.studioId, OR: [{ status: { not: "POSTED" } }, { postedAt: { gte: addDays(new Date(), -30) } }] }, orderBy: [{ scheduledAt: "asc" }, { createdAt: "desc" }] })
        : db.contentPost.findMany({ where: { studioId: user.studioId, status: "IDEA", scheduledAt: null }, orderBy: { createdAt: "desc" } }),
    weekProgress(user.studio),
    db.contentPost.count({ where: { studioId: user.studioId } }),
  ]);
  const today = format(new Date(), "yyyy-MM-dd");

  return (
    <>
      <PageHeader
        title="Content"
        subtitle="Plan posts that bring in clients: ideas, drafts, a calendar, and a tracked link on every post."
        actions={<>
          <Link href="/links" className="btn-secondary">Links &amp; bio</Link>
          <Link href="/content/stats" className="btn-secondary">Stats</Link>
          <Link href="/content/settings" className="btn-secondary">Growth settings</Link>
        </>}
      />
      {sp.msg && <p className="mb-4 rounded-md bg-emerald-50 px-4 py-2 text-sm text-emerald-800">{sp.msg}</p>}
      {sp.error && <p className="mb-4 rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-900">{sp.error}</p>}

      {progress.length > 0 && (
        <div className="mb-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {progress.map((p) => (
            <div key={p.platform} className="card p-4">
              <div className="text-xs uppercase tracking-[0.14em] text-gray-500">{p.platform} this week</div>
              <div className="mt-1 font-display text-2xl">{p.posted}<span className="text-base text-gray-400"> / {p.target}</span></div>
              <div className="mt-2 h-1.5 rounded-full bg-gray-100"><div className="h-1.5 rounded-full bg-black" style={{ width: `${Math.min(100, (p.posted / p.target) * 100)}%` }} /></div>
              {p.planned > 0 && <div className="mt-1 text-xs text-gray-500">{p.planned} more planned</div>}
            </div>
          ))}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {VIEWS.map(([v, label]) => <Link key={v} href={`/content?view=${v}`} className={v === view ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>{label}</Link>)}
        {view === "calendar" && <span className="ml-auto flex gap-2 text-sm">{[4, 8, 12].map((w) => <Link key={w} href={`/content?view=calendar&weeks=${w}`} className={w === weeks ? "font-bold" : "link"}>{w} weeks</Link>)}</span>}
      </div>

      <div className="grid gap-6 lg:grid-cols-4">
        <div className="lg:col-span-3">
          {view === "calendar" && (
            <div className="space-y-4">
              {Array.from({ length: weeks }, (_, w) => {
                const days = Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d));
                return (
                  <div key={w} className="card overflow-hidden">
                    <div className="grid grid-cols-1 divide-y divide-gray-100 sm:grid-cols-7 sm:divide-x sm:divide-y-0">
                      {days.map((d) => {
                        const key = format(d, "yyyy-MM-dd");
                        const mine = posts.filter((p) => format(p.status === "POSTED" && p.postedAt ? p.postedAt : p.scheduledAt ?? d, "yyyy-MM-dd") === key && (p.scheduledAt || p.postedAt));
                        return (
                          <div key={key} className={`min-h-28 p-2 ${key === today ? "bg-brand-50" : ""}`}>
                            <div className="mb-1 text-xs text-gray-500">{format(d, "EEE d MMM")}</div>
                            <ul className="space-y-1">
                              {mine.map((p) => (
                                <li key={p.id}>
                                  <Link href={`/content/${p.id}`} className={`block rounded border px-1.5 py-1 text-xs leading-snug hover:border-black ${p.status === "POSTED" ? "border-emerald-200 bg-emerald-50" : "border-gray-200 bg-white"}`}>
                                    <span className="font-medium">{p.title}</span>
                                    <span className="block text-[10px] text-gray-500">{(p.platforms ?? []).join(" · ")}</span>
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {posts.length === 0 && <p className="text-sm text-gray-500">Nothing on the calendar yet. Give ideas a day from the Idea bank or Board.</p>}
            </div>
          )}

          {view === "board" && (
            <div className="grid gap-4 md:grid-cols-5">
              {(Object.keys(POST_STATUSES) as PostStatus[]).map((s) => {
                const list = posts.filter((p) => p.status === s);
                return (
                  <div key={s} className="rounded-md bg-gray-100 p-2">
                    <div className="mb-2 flex items-center justify-between px-1 text-xs uppercase tracking-[0.14em] text-gray-500">{POST_STATUSES[s].label}<span>{list.length}</span></div>
                    <ul className="space-y-2">
                      {list.map((p) => (
                        <li key={p.id} className="card p-2.5 text-sm">
                          <Link href={`/content/${p.id}`} className="font-medium hover:underline">{p.title}</Link>
                          <div className="mt-1 text-xs text-gray-500">{[p.pillar, p.format].filter(Boolean).join(" · ")}</div>
                          <div className="text-xs text-gray-500">{p.scheduledAt ? format(inTz(p.scheduledAt), "EEE MMM d") : "No date"}</div>
                          <form action={setPostStatus} className="mt-2 flex gap-1">
                            <input type="hidden" name="id" value={p.id} />
                            <select aria-label="Status" key={p.status} name="status" defaultValue={p.status} className="input py-1 text-xs">{(Object.keys(POST_STATUSES) as PostStatus[]).map((k) => <option key={k} value={k}>{POST_STATUSES[k].label}</option>)}</select>
                            <button className="btn-secondary btn-sm">Move</button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}

          {view === "ideas" && (
            <div className="card">
              {posts.length === 0 ? (
                <Empty action={ideaCount === 0 ? <form action={addStarterIdeas}><button className="btn-secondary">Add 8 starter ideas</button></form> : undefined}>No undated ideas. Add one on the right{aiConfigured() ? " or let AI suggest some from your recent work" : ""}.</Empty>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {posts.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center gap-3 p-4">
                      <div className="min-w-0 flex-1">
                        <Link href={`/content/${p.id}`} className="font-medium hover:underline">{p.title}</Link>
                        <div className="text-xs text-gray-500">{[p.pillar, p.format, (p.platforms ?? []).join(", ")].filter(Boolean).join(" · ")}</div>
                        {p.notes && <div className="mt-1 text-xs text-gray-500">{p.notes}</div>}
                      </div>
                      <form action={schedulePost} className="flex items-center gap-1">
                        <input type="hidden" name="id" value={p.id} />
                        <input aria-label="Day" type="date" name="day" min={today} required className="input w-auto py-1 text-xs" />
                        <button className="btn-secondary btn-sm">Schedule</button>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="space-y-6">
          <Card title="Add an idea">
            <form action={addIdea} className="space-y-3">
              <Field label="Idea"><input name="title" required className="input" placeholder="Raw vocal vs. finished mix" /></Field>
              <Field label="Theme"><select name="pillar" className="input"><option value="">—</option>{pillars.map((p) => <option key={p}>{p}</option>)}</select></Field>
              <Field label="Format"><select name="format" className="input"><option value="">—</option>{FORMATS.map((f) => <option key={f}>{f}</option>)}</select></Field>
              <div>
                <span className="label">Platforms</span>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">{PLATFORMS.map((p) => <label key={p} className="flex items-center gap-1"><input type="checkbox" name="platforms" value={p} defaultChecked={p === "Instagram"} />{p}</label>)}</div>
              </div>
              <Field label="Day (optional)"><input type="datetime-local" name="scheduledAt" className="input" /></Field>
              <Field label="Notes"><textarea name="notes" rows={2} className="input" /></Field>
              <button className="btn-primary w-full">Add</button>
            </form>
          </Card>
          <Card title="Need ideas?">
            {aiConfigured() ? (
              <form action={aiIdeas} className="space-y-2">
                <p className="text-sm text-gray-600">AI looks at your recent projects and what&apos;s been bringing in requests, then adds 8 ideas to the bank.</p>
                <button className="btn-secondary w-full">Suggest 8 ideas</button>
              </form>
            ) : (
              <p className="text-sm text-gray-600">Add an Anthropic API key to get AI-written ideas, hooks and captions (<Link href="/content/settings" className="link">Growth settings</Link>).</p>
            )}
            <p className="mt-3 text-xs text-gray-500">From any project, &ldquo;Make a post&rdquo; starts one that already knows the artist and songs.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
