export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { AuthForm, AuthShell } from "@/components/AuthForm";
import { setup } from "./actions";

export default async function SetupPage() {
  if ((await db.user.count()) > 0) redirect("/login");
  return (
    <AuthShell title="Set up your studio">
      <AuthForm action={setup} submit="Create studio">
        <input aria-label="Studio name" name="studio" placeholder="Studio name" required className="input" autoFocus />
        <input aria-label="Your name" name="name" placeholder="Your name" required className="input" />
        <input aria-label="Email" name="email" type="email" placeholder="Email" required className="input" />
        <input aria-label="Password (10+ characters)" name="password" type="password" placeholder="Password (10+ characters)" required minLength={10} className="input" />
      </AuthForm>
    </AuthShell>
  );
}
