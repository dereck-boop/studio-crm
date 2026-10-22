import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { appUrl } from "@/lib/stripe";
import { fmtDate } from "@/lib/format";
import { PLATFORMS, pillarsOf, targetsOf } from "@/lib/content";
import { aiConfigured } from "@/lib/ai";
import { instagramConfigured, instagramRedirect, schedulerConfigured, youtubeConfigured, youtubeRedirect } from "@/lib/social";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { disconnectInstagram, disconnectYouTube, saveGrowthSettings } from "./actions";

const FLASH: Record<string, string> = {
  connected: "Connected.",
  denied: "You didn't allow access, so nothing was connected.",
  expired: "That took too long. Please try again.",
  failed: "Connecting didn't work. Check the app keys in Vercel and try again.",
  not_configured: "Add the app keys in Vercel first (see the steps below).",
};

function Status({ on, label }: { on: boolean; label?: string }) {
  return <Badge tone={on ? "green" : "gray"}>{label ?? (on ? "On" : "Not set up")}</Badge>;
}

export default async function GrowthSettingsPage({ searchParams }: { searchParams: Promise<{ instagram?: string; youtube?: string }> }) {
  const { studio } = await requireUser();
  const flash = await searchParams;
  const targets = targetsOf(studio);
  return (
    <>
      <PageHeader title="Growth settings" subtitle="How the content tools write for you, your weekly posting targets, and your social connections." actions={<Link href="/content" className="btn-secondary">Back to content</Link>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <form action={saveGrowthSettings} className="grid gap-4 sm:grid-cols-2">
              <Field label="Your voice and who you're for (the AI reads this before writing anything)" className="sm:col-span-2">
                <textarea name="brandVoice" rows={5} defaultValue={studio.brandVoice ?? ""} className="input" placeholder={"e.g. Quiethouse Recording is a small, relaxed studio for indie, folk and alt artists. I'm Dereck: I engineer, mix and master everything myself. Down to earth, no hype, a little dry humor. Artists come for warm, honest-sounding records and a calm room."} />
              </Field>
              <Field label="Content themes (one per line, 3 to 5 works best)">
                <textarea name="contentPillars" rows={6} defaultValue={pillarsOf(studio).join("\n")} className="input" />
              </Field>
              <div>
                <span className="label">Posts per week you&apos;re aiming for</span>
                <div className="grid grid-cols-2 gap-2">
                  {PLATFORMS.map((p) => (
                    <label key={p} className="flex items-center justify-between gap-2 text-sm">{p}<input name={`target_${p}`} type="number" min={0} max={50} defaultValue={targets[p] ?? ""} className="input w-20" /></label>
                  ))}
                </div>
              </div>
              <h2 className="border-t border-gray-100 pt-4 text-lg text-black sm:col-span-2">Referrals</h2>
              <Field label="Thank-you credit when someone a client referred pays ($, 0 = off)"><input name="referralReward" inputMode="decimal" defaultValue={studio.referralReward / 100 || ""} className="input" placeholder="50" /></Field>
              <p className="self-end text-sm text-gray-500">The referrer gets a gift card for this amount, emailed automatically, once per new client. Each client&apos;s referral link is on their contact page.</p>
              <h2 className="border-t border-gray-100 pt-4 text-lg text-black sm:col-span-2">Public pages</h2>
              <Field label="Link-in-bio intro line"><input name="bioIntro" defaultValue={studio.bioIntro ?? ""} className="input" placeholder="Recording, mixing and mastering" /></Field>
              <Field label="Work page intro"><input name="portfolioIntro" defaultValue={studio.portfolioIntro ?? ""} className="input" placeholder="Records made at Quiethouse" /></Field>
              <Field label="Beat store intro"><input name="beatStoreIntro" defaultValue={studio.beatStoreIntro ?? ""} className="input" placeholder="Instrumentals by Dereck. Lease or buy exclusive." /></Field>
              <label className="flex items-start gap-2 self-end text-sm"><input type="checkbox" name="weeklySummary" defaultChecked={studio.weeklySummary} className="mt-1" /><span>Email me a summary every Monday: money in, sessions, posts, inquiries and goals.</span></label>
              <div className="sm:col-span-2"><button className="btn-primary">Save</button></div>
            </form>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="AI writing" actions={<Status on={aiConfigured()} />}>
            <p className="text-sm text-gray-600">Writes hooks, captions, hashtags, video scripts, post ideas and newsletter drafts. {aiConfigured() ? "Each one costs a few cents." : <>Add <code>ANTHROPIC_API_KEY</code> in Vercel (from console.anthropic.com). At a few posts a week it&apos;s a few dollars a month.</>}</p>
          </Card>

          <Card title="Instagram" actions={<Status on={!!studio.instagramUserId} label={studio.instagramUsername ? `@${studio.instagramUsername}` : undefined} />}>
            {flash.instagram && <p className="mb-3 rounded bg-gray-50 px-3 py-2 text-sm">{FLASH[flash.instagram] ?? flash.instagram}</p>}
            <p className="text-sm text-gray-600">Pulls in followers and each post&apos;s reach, saves and shares every morning, and lets you post photos and Reels from the planner.</p>
            {studio.instagramUserId ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-gray-500">Connected {studio.instagramTokenAt && `· renewed ${fmtDate(studio.instagramTokenAt)}`}</span>
                <form action={disconnectInstagram}><button className="btn-secondary btn-sm">Disconnect</button></form>
              </div>
            ) : instagramConfigured() ? (
              <a href="/api/instagram/connect" className="btn-primary mt-3">Connect Instagram</a>
            ) : (
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs text-gray-600">
                <li>In the Instagram app: Settings → Account type → switch to a Creator or Business account (free).</li>
                <li>At developers.facebook.com create an app, add the &ldquo;Instagram&rdquo; product, and choose &ldquo;API setup with Instagram login&rdquo;.</li>
                <li>Add this redirect URL: <code className="break-all">{instagramRedirect()}</code></li>
                <li>Add yourself as an Instagram tester (App roles), then copy the Instagram app ID and secret into Vercel as <code>INSTAGRAM_APP_ID</code> and <code>INSTAGRAM_APP_SECRET</code>, and redeploy.</li>
              </ol>
            )}
          </Card>

          <Card title="YouTube" actions={<Status on={!!studio.youtubeChannelId} label={studio.youtubeChannelTitle ?? undefined} />}>
            {flash.youtube && <p className="mb-3 rounded bg-gray-50 px-3 py-2 text-sm">{FLASH[flash.youtube] ?? flash.youtube}</p>}
            <p className="text-sm text-gray-600">Subscribers and each video&apos;s views, read only. Uses the same Google app as Calendar sync.</p>
            {studio.youtubeChannelId ? (
              <form action={disconnectYouTube} className="mt-3"><button className="btn-secondary btn-sm">Disconnect</button></form>
            ) : youtubeConfigured() ? (
              <>
                <a href="/api/youtube/connect" className="btn-primary mt-3">Connect YouTube</a>
                <p className="mt-2 text-xs text-gray-500">First, in Google Cloud: enable &ldquo;YouTube Data API v3&rdquo; and add <code className="break-all">{youtubeRedirect()}</code> as a redirect URI on the same OAuth client.</p>
              </>
            ) : <p className="mt-3 text-xs text-gray-500">Set up Google Calendar sync first (README); YouTube uses the same keys.</p>}
          </Card>

          <Card title="Auto-posting to TikTok, YouTube, Facebook" actions={<Status on={schedulerConfigured()} />}>
            <p className="text-sm text-gray-600">TikTok only lets approved apps post publicly, so posting there (and uploading to YouTube) goes through Ayrshare, a paid service (roughly $50 to $150 a month). Add <code>AYRSHARE_API_KEY</code> in Vercel to turn on &ldquo;Post via Ayrshare&rdquo;. Without it, the morning email gives you the caption and media to paste.</p>
          </Card>

          <Card title="Your public pages">
            <ul className="space-y-1 text-sm">
              <li><a href={`${appUrl()}/bio/${studio.slug}`} className="link" target="_blank" rel="noreferrer">Link in bio</a></li>
              <li><a href={`${appUrl()}/work/${studio.slug}`} className="link" target="_blank" rel="noreferrer">Work / portfolio</a></li>
              <li><a href={`${appUrl()}/store/${studio.slug}`} className="link" target="_blank" rel="noreferrer">Beat store</a></li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
