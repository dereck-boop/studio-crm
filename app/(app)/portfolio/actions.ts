"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { int, req, str } from "@/lib/form";
import { fullName } from "@/lib/format";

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

export async function savePortfolioItem(fd: FormData) {
  const user = await requireUser();
  const id = str(fd, "id");
  if (id) await db.portfolioItem.updateMany({ where: { id, studioId: user.studioId }, data: fields(fd) });
  else await db.portfolioItem.create({ data: { studioId: user.studioId, ...fields(fd), projectId: str(fd, "projectId"), trackId: str(fd, "trackId") } });
  revalidatePath("/portfolio");
}

export async function deletePortfolioItem(fd: FormData) {
  const user = await requireUser();
  await db.portfolioItem.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  revalidatePath("/portfolio");
}

/** One click from a finished song: title, artist, year and the studio's roles from its credits. */
export async function addFromTrack(fd: FormData) {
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

export async function setTestimonial(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  const what = req(fd, "what");
  if (what === "delete") await db.testimonial.deleteMany({ where: { id, studioId: user.studioId } });
  else await db.testimonial.updateMany({ where: { id, studioId: user.studioId }, data: { approved: what === "show" } });
  revalidatePath("/portfolio");
}

export async function addTestimonial(fd: FormData) {
  const user = await requireUser();
  await db.testimonial.create({ data: { studioId: user.studioId, name: req(fd, "name", "Name"), body: req(fd, "body", "What they said"), approved: true, canShare: true } });
  revalidatePath("/portfolio");
}
