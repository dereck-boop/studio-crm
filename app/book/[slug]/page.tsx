import { bookingPageMetadata, PublicBookingPage } from "@/components/PublicBookingPage";

type Params = { params: Promise<{ slug: string }> };
type Search = { searchParams: Promise<{ embed?: string; ref?: string; r?: string }> };

export async function generateMetadata({ params }: Params) {
  return bookingPageMetadata((await params).slug, "studio");
}

export default async function Page({ params, searchParams }: Params & Search) {
  return <PublicBookingPage slug={(await params).slug} kind="studio" search={await searchParams} />;
}
