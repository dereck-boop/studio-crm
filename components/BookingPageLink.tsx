import { appUrl } from "@/lib/stripe";
import type { BookingPageKind } from "@/lib/requestServices";
import { CopyLink } from "./CopyLink";

/** HTML for pasting into the studio's own website (e.g. a Squarespace Code Block). embed.js resizes the frame to fit. */
const embedCode = (url: string, title: string) =>
  `<iframe src="${url}?embed=1" data-studio-form style="width:100%;height:1150px;border:0" title="${title}"></iframe>\n<script src="${appUrl()}/embed.js" async></script>`;

/** A public page where clients request days (the studio one, or Quiethouse Mastering), with copy and open buttons. */
export function BookingPageLink({ slug, compact, kind = "studio" }: { slug: string; compact?: boolean; kind?: BookingPageKind }) {
  const mastering = kind === "mastering";
  const url = `${appUrl()}/book/${slug}${mastering ? "/mastering" : ""}`;
  return (
    <div className={`flex flex-wrap items-center gap-2 text-sm ${compact ? "" : "rounded-md border border-gray-200 bg-white p-3"}`}>
      <span className="text-gray-600">{mastering ? "Mastering booking page:" : "Client booking page:"}</span>
      <a href={url} target="_blank" rel="noreferrer" className="link break-all">{url}</a>
      <CopyLink url={url} label="Copy link" />
      {!compact && <CopyLink url={embedCode(url, mastering ? "Book mastering" : "Book a session")} label="Copy embed code" />}
    </div>
  );
}
