"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { req, str } from "@/lib/form";
import { logActivity } from "@/lib/activity";

/** A lead from a DM or comment, logged from the phone in a few seconds. */
async function addDmLead(fd: FormData) {
  const user = await requireUser();
  const platform = str(fd, "platform") ?? "Instagram";
  const handle = req(fd, "handle", "Handle").replace(/^@/, "");
  const postId = str(fd, "postId");
  const post = postId ? await db.contentPost.findFirst({ where: { id: postId, studioId: user.studioId } }) : null;
  const want = str(fd, "serviceType");
  const lead = await db.lead.create({
    data: {
      studioId: user.studioId,
      title: `${want ?? "DM"}: @${handle}`,
      source: `${platform} DM`,
      name: str(fd, "name") ?? `@${handle}`,
      email: str(fd, "email")?.toLowerCase() ?? null,
      handle: `@${handle}`,
      serviceType: want,
      message: str(fd, "message"),
      postId: post?.id,
      linkId: post?.linkId,
      ownerId: user.id,
    },
  });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "lead", entityId: lead.id, action: "created", summary: `Logged a ${platform} DM from @${handle}` });
  redirect(fd.get("another") !== null ? "/leads/dm?saved=1" : `/leads/${lead.id}`);
}

// Thrown errors show as a message on the page instead of a crash screen.
const addDmLeadAction = safe(addDmLead);
export { addDmLeadAction as addDmLead };
