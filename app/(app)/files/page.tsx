import { redirect } from "next/navigation";

// Mix review and delivery live in the studio's own review site (the sidebar links there too).
export default function Page() {
  redirect("https://review.quiet.house");
}
