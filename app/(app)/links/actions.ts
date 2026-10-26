"use server";
import { safe } from "@/lib/safeAction";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { int, req, str } from "@/lib/form";
import { newSlug } from "@/lib/links";

function destination(fd: FormData, studioSlug: string) {
  const preset = str(fd, "preset");
  if (preset === "book") return `/book/${studioSlug}`;
  if (preset === "work") return `/work/${studioSlug}`;
  const url = req(fd, "destination", "Where it goes");
  if (url.startsWith("/")) return url;
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

async function createLink(fd: FormData) {
  const user = await requireUser();
  const label = req(fd, "label", "Name");
  const wanted = str(fd, "slug")?.toLowerCase().replace(/[^a-z0-9-]/g, "");
  if (wanted && (await db.trackedLink.findUnique({ where: { slug: wanted } }))) throw new Error(`The short name "${wanted}" is taken.`);
  const inBio = fd.get("inBio") !== null;
  const last = inBio ? await db.trackedLink.findFirst({ where: { studioId: user.studioId, inBio: true }, orderBy: { bioOrder: "desc" } }) : null;
  await db.trackedLink.create({
    data: { studioId: user.studioId, label, slug: wanted || (await newSlug(label)), destination: destination(fd, user.studio.slug), platform: str(fd, "platform"), inBio, bioOrder: (last?.bioOrder ?? 0) + 1 },
  });
  revalidatePath("/links");
}

async function updateLink(fd: FormData) {
  const user = await requireUser();
  await db.trackedLink.updateMany({
    where: { id: req(fd, "id"), studioId: user.studioId },
    data: { label: req(fd, "label", "Name"), destination: destination(fd, user.studio.slug), platform: str(fd, "platform"), inBio: fd.get("inBio") !== null, bioOrder: int(fd, "bioOrder") ?? 0, archived: fd.get("archived") !== null },
  });
  revalidatePath("/links");
}

/** Adds the usual link-in-bio buttons that aren't there yet. */
async function addBioDefaults() {
  const user = await requireUser();
  const s = user.studio;
  const want = [
    { label: "Book a session", destination: `/book/${s.slug}`, platform: "Instagram" },
    { label: "Hear my work", destination: `/work/${s.slug}`, platform: "Instagram" },
  ];
  const have = await db.trackedLink.findMany({ where: { studioId: s.id, inBio: true }, select: { destination: true } });
  let order = have.length;
  for (const w of want) {
    if (have.some((h) => h.destination === w.destination)) continue;
    await db.trackedLink.create({ data: { ...w, studioId: s.id, slug: await newSlug(`bio ${w.label}`), inBio: true, bioOrder: ++order } });
  }
  revalidatePath("/links");
}

// Thrown errors show as a message on the page instead of a crash screen.
const createLinkAction = safe(createLink);
const updateLinkAction = safe(updateLink);
const addBioDefaultsAction = safe(addBioDefaults);
export { createLinkAction as createLink, updateLinkAction as updateLink, addBioDefaultsAction as addBioDefaults };
