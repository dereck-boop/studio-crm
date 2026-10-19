"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BarChart3, Bell, Boxes, Briefcase, Building2, CalendarDays, CheckSquare, ChevronDown, ChevronRight,
  Clock, FileText, FolderUp, LayoutGrid, LogOut, Megaphone, Menu, Mic2, Receipt, Settings, UserPlus, Users,
  ClipboardList, DoorOpen, Mail, Tag, X,
} from "lucide-react";
import { logout } from "@/app/login/actions";
import { initials } from "@/lib/format";

type Item = { href: string; label: string; icon: React.ComponentType<{ className?: string }> };
const GROUPS: { title: string; items: Item[]; collapsible?: boolean }[] = [
  {
    title: "Overview",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutGrid },
      { href: "/reports", label: "Reports", icon: BarChart3 },
    ],
  },
  {
    title: "CRM",
    collapsible: true,
    items: [
      { href: "/leads", label: "Leads", icon: UserPlus },
      { href: "/contacts", label: "Contacts", icon: Users },
      { href: "/artists", label: "Artists / Groups", icon: Mic2 },
      { href: "/companies", label: "Companies", icon: Building2 },
      { href: "/events", label: "Events", icon: Megaphone },
    ],
  },
  {
    title: "Studio",
    collapsible: true,
    items: [
      { href: "/bookings", label: "Bookings", icon: CalendarDays },
      { href: "/projects", label: "Projects", icon: Briefcase },
      { href: "/tasks", label: "To-Dos", icon: CheckSquare },
      { href: "/time", label: "Time", icon: Clock },
      // Mix review and delivery live in the studio's own review site.
      { href: "https://review.quiet.house", label: "Files & Review", icon: FolderUp },
      { href: "/equipment", label: "Equipment", icon: Boxes },
    ],
  },
  {
    title: "Financials",
    collapsible: true,
    items: [
      { href: "/quotes", label: "Quotes", icon: FileText },
      { href: "/invoices", label: "Invoices", icon: Receipt },
    ],
  },
  {
    title: "Administration",
    collapsible: true,
    items: [
      { href: "/admin/rooms", label: "Studios", icon: DoorOpen },
      { href: "/admin/services", label: "Price List", icon: Tag },
      { href: "/admin/forms", label: "Web Forms", icon: ClipboardList },
      { href: "/admin/emails", label: "Emails", icon: Mail },
      { href: "/admin/team", label: "Team", icon: Users },
    ],
  },
  { title: "Settings", collapsible: true, items: [{ href: "/settings", label: "Studio Settings", icon: Settings }] },
];

export function Sidebar({ studio, user, unread }: { studio: string; user: { name: string; role: string }; unread: number }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState<Record<string, boolean>>({});

  const nav = (
    <nav className="flex-1 overflow-y-auto px-3 pb-4">
      {GROUPS.map((g) => {
        const isClosed = closed[g.title];
        return (
          <div key={g.title} className="mt-5">
            <button
              type="button"
              disabled={!g.collapsible}
              onClick={() => setClosed((c) => ({ ...c, [g.title]: !c[g.title] }))}
              className="flex w-full items-center justify-between px-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400"
            >
              {g.title}
              {g.collapsible && (isClosed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />)}
            </button>
            {!isClosed && (
              <ul className="mt-2 space-y-0.5">
                {g.items.map(({ href, label, icon: Icon }) => {
                  const active = path === href || path.startsWith(href + "/");
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        {...(href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}
                        onClick={() => setOpen(false)}
                        className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm ${
                          active ? "bg-side-active text-white" : "text-gray-300 hover:bg-side-hover hover:text-white"
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );

  const panel = (
    <div className="flex h-full w-64 flex-col bg-side">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div>
          <div className="text-base font-bold tracking-wide text-brand-500">{studio.toUpperCase()}</div>
          <div className="text-[10px] uppercase tracking-widest text-gray-500">studio crm</div>
        </div>
        <BellLink unread={unread} onClick={() => setOpen(false)} />
      </div>
      {nav}
      <div className="flex items-center gap-3 border-t border-white/10 px-4 py-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">
          {initials(user.name)}
        </div>
        <div className="min-w-0 flex-1">
          <Link href="/account" className="block truncate text-sm text-white hover:underline">{user.name}</Link>
          <div className="text-xs capitalize text-gray-400">{user.role.toLowerCase()}</div>
        </div>
        <form action={logout}>
          <button title="Sign out" className="text-gray-400 hover:text-white">
            <LogOut className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      <div className="sticky top-0 z-30 flex items-center justify-between bg-side px-4 py-3 lg:hidden">
        <span className="font-bold tracking-wide text-brand-500">{studio.toUpperCase()}</span>
        <span className="ml-auto mr-4"><BellLink unread={unread} /></span>
        <button onClick={() => setOpen(true)} className="text-gray-300" aria-label="Open menu">
          <Menu className="h-5 w-5" />
        </button>
      </div>
      <aside className="fixed inset-y-0 left-0 z-20 hidden lg:block">{panel}</aside>
      {open && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          {panel}
          <button className="flex-1 bg-black/40" onClick={() => setOpen(false)} aria-label="Close menu">
            <X className="ml-auto mr-4 mt-4 h-5 w-5 text-white" />
          </button>
        </div>
      )}
    </>
  );
}

function BellLink({ unread, onClick }: { unread: number; onClick?: () => void }) {
  return (
    <Link href="/notifications" onClick={onClick} className="relative text-gray-400 hover:text-white" aria-label={unread ? `${unread} new notification${unread === 1 ? "" : "s"}` : "Notifications"}>
      <Bell className="h-4 w-4" />
      {unread > 0 && (
        <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">{unread > 99 ? "99+" : unread}</span>
      )}
    </Link>
  );
}
