import { requireUser } from "@/lib/auth";
import { AuthForm } from "@/components/AuthForm";
import { Card, PageHeader } from "@/components/ui";
import { changePassword } from "./actions";

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <>
      <PageHeader title="Your account" subtitle={`${user.name} · ${user.email}`} />
      <Card title="Change password" className="max-w-md">
        <AuthForm action={changePassword} submit="Update password">
          <input name="current" type="password" required placeholder="Current password" autoComplete="current-password" className="input" />
          <input name="next" type="password" required minLength={10} placeholder="New password (10+ characters)" autoComplete="new-password" className="input" />
          <input name="confirm" type="password" required minLength={10} placeholder="Confirm new password" autoComplete="new-password" className="input" />
        </AuthForm>
      </Card>
    </>
  );
}
