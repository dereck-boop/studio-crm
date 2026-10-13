import { appUrl } from "@/lib/stripe";
import { CopyLink } from "./CopyLink";

/** The public page where clients request sessions, with copy and open buttons. */
export function BookingPageLink({ slug, compact }: { slug: string; compact?: boolean }) {
  const url = `${appUrl()}/book/${slug}`;
  return (
    <div className={`flex flex-wrap items-center gap-2 text-sm ${compact ? "" : "rounded-md border border-gray-200 bg-white p-3"}`}>
      <span className="text-gray-600">Client booking page:</span>
      <a href={url} target="_blank" rel="noreferrer" className="link break-all">{url}</a>
      <CopyLink url={url} label="Copy link" />
    </div>
  );
}
