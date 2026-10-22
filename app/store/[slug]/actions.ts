"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { req, str } from "@/lib/form";
import { startPurchase } from "@/lib/beats";

export async function buyBeat(fd: FormData) {
  const slug = req(fd, "slug");
  if (str(fd, "website")) redirect(`/store/${slug}`); // spam trap
  const studio = await db.studio.findUnique({ where: { slug }, select: { id: true } });
  if (!studio) redirect("/");
  const email = str(fd, "email");
  const name = str(fd, "name");
  let token: string;
  try {
    if (!name || !email || !/^\S+@\S+\.\S+$/.test(email)) throw new Error("Please enter your name and a valid email.");
    const { invoice } = await startPurchase(studio.id, req(fd, "beatId"), req(fd, "tierId"), { name, email, artist: str(fd, "artist") });
    token = invoice.publicToken;
  } catch (e) {
    redirect(`/store/${slug}?error=${encodeURIComponent(e instanceof Error ? e.message : "Something went wrong.")}#buy-${str(fd, "beatId") ?? ""}`);
  }
  redirect(`/i/${token}`);
}
