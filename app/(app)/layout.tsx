import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { Sidebar } from "@/components/Sidebar";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const unread = await db.notification.count({ where: { userId: user.id, readAt: null } });
  // Light (the Workbook sheet) unless this device picked dark; read on the server so the page never flashes the other theme.
  const theme: Theme = (await cookies()).get(THEME_COOKIE)?.value === "dark" ? "dark" : "light";
  return (
    <div id="qh-app" className="qh-app min-h-screen" data-theme={theme}>
      <Sidebar studio={user.studio.name} user={{ name: user.name, role: user.role }} unread={unread} theme={theme} />
      <main className="lg:pl-[248px] print:pl-0">
        <div className="mx-auto max-w-[1220px] px-4 py-5 sm:px-8 sm:py-6">{children}</div>
      </main>
    </div>
  );
}
