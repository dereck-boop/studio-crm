"use server";
import { safe } from "@/lib/safeAction";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { int, req, str } from "@/lib/form";
import { fullName } from "@/lib/format";
import { planPortfolioImport } from "@/lib/portfolioImport";
import { BANDCAMP_CREDITS_CSV } from "@/lib/portfolioBandcamp";

const url = (v: string | null) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v);

function fields(fd: FormData) {
  return {
    title: req(fd, "title", "Song or record"),
    artist: req(fd, "artist", "Artist"),
    role: str(fd, "role"),
    year: int(fd, "year"),
    coverUrl: url(str(fd, "coverUrl")),
    listenUrl: url(str(fd, "listenUrl")),
    quote: str(fd, "quote"),
    quoteBy: str(fd, "quoteBy"),
    sortOrder: int(fd, "sortOrder") ?? 0,
    published: fd.get("published") !== null,
  };
}

async function savePortfolioItem(fd: FormData) {
  const user = await requireUser();
  const id = str(fd, "id");
  if (id) await db.portfolioItem.updateMany({ where: { id, studioId: user.studioId }, data: fields(fd) });
  else await db.portfolioItem.create({ data: { studioId: user.studioId, ...fields(fd), projectId: str(fd, "projectId"), trackId: str(fd, "trackId") } });
  revalidatePath("/portfolio");
}

async function deletePortfolioItem(fd: FormData) {
  const user = await requireUser();
  await db.portfolioItem.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  revalidatePath("/portfolio");
}

/** One click from a finished song: title, artist, year and the studio's roles from its credits. */
async function addFromTrack(fd: FormData) {
  const user = await requireUser();
  const t = await db.track.findFirst({ where: { id: req(fd, "trackId"), project: { studioId: user.studioId } }, include: { credits: true, project: { include: { artist: true, client: true } } } });
  if (!t) return;
  const roles = [...new Set(t.credits.filter((c) => /engineer|mix|master|produc|record/i.test(c.role)).map((c) => c.role))];
  await db.portfolioItem.create({
    data: {
      studioId: user.studioId, title: t.title, artist: t.project.artist?.name ?? (t.project.client ? fullName(t.project.client) : "—"),
      role: roles.join(", ") || t.project.type, year: (t.project.deliveredAt ?? t.updatedAt).getFullYear(), projectId: t.projectId, trackId: t.id, published: false,
    },
  });
  revalidatePath("/portfolio");
}

async function setTestimonial(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  const what = req(fd, "what");
  if (what === "delete") await db.testimonial.deleteMany({ where: { id, studioId: user.studioId } });
  else await db.testimonial.updateMany({ where: { id, studioId: user.studioId }, data: { approved: what === "show" } });
  revalidatePath("/portfolio");
}

async function addTestimonial(fd: FormData) {
  const user = await requireUser();
  await db.testimonial.create({ data: { studioId: user.studioId, name: req(fd, "name", "Name"), body: req(fd, "body", "What they said"), approved: true, canShare: true } });
  revalidatePath("/portfolio");
}

/** Adds credits from a CSV upload, or Dereck's bundled Bandcamp list when no file is chosen. */
async function importPortfolioCsv(fd: FormData) {
  const user = await requireUser();
  const file = fd.get("file");
  const csv = file instanceof File && file.size > 0 ? await file.text() : fd.get("bundled") ? BANDCAMP_CREDITS_CSV : null;
  if (!csv) redirect("/portfolio?imported=none");
  const existing = await db.portfolioItem.findMany({ where: { studioId: user.studioId }, select: { artist: true, title: true, sortOrder: true } });
  const start = existing.reduce((m, e) => Math.max(m, e.sortOrder + 1), 0);
  const { create, skipped } = planPortfolioImport(csv, existing, start);
  if (create.length) await db.portfolioItem.createMany({ data: create.map((c) => ({ ...c, studioId: user.studioId })) });
  revalidatePath("/portfolio");
  revalidatePath(`/work/${user.studio.slug}`);
  redirect(`/portfolio?imported=${create.filter((c) => c.published).length}&hidden=${create.filter((c) => !c.published).length}&skipped=${skipped}`);
}

// Thrown errors show as a message on the page instead of a crash screen.
const savePortfolioItemAction = safe(savePortfolioItem);
const deletePortfolioItemAction = safe(deletePortfolioItem);
const addFromTrackAction = safe(addFromTrack);
const setTestimonialAction = safe(setTestimonial);
const addTestimonialAction = safe(addTestimonial);
const importPortfolioCsvAction = safe(importPortfolioCsv);
export { savePortfolioItemAction as savePortfolioItem, deletePortfolioItemAction as deletePortfolioItem, addFromTrackAction as addFromTrack, setTestimonialAction as setTestimonial, addTestimonialAction as addTestimonial, importPortfolioCsvAction as importPortfolioCsv };
