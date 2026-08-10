"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  CalendarDays,
  ChartNoAxesColumn,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { ConnectionBanner } from "@/components/layout/ConnectionBanner";
import { ThemeControl } from "@/components/layout/ThemeControl";
import { useAuth } from "@/components/providers/AuthProvider";
import { cn } from "@/lib/utils";

/**
 * Labels are what the staff call these things, not what the routes are called.
 * "Appointments" rather than "Calendar"; "Today" rather than "Dashboard".
 */
const NAV = [
  { href: "/", label: "Today", icon: LayoutDashboard },
  { href: "/patients", label: "Patients", icon: Users },
  { href: "/calendar", label: "Appointments", icon: CalendarDays },
  { href: "/reports", label: "Reports", icon: ChartNoAxesColumn },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav className="flex flex-col gap-1 p-3">
      {NAV.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          onClick={onNavigate}
          aria-current={isActive(pathname, href) ? "page" : undefined}
          // h-12 rather than the default h-9: this is tapped with a thumb on a
          // tablet, not clicked with a mouse.
          className={cn(
            "flex h-12 items-center gap-3 rounded-lg px-4 text-base font-medium transition-colors",
            isActive(pathname, href)
              ? "bg-sidebar-primary text-sidebar-primary-foreground"
              : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
          )}
        >
          <Icon className="size-5 shrink-0" aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}

function Brand() {
  return (
    <div className="flex h-16 items-center gap-2 border-b px-5">
      <span className="text-lg font-semibold tracking-tight">Dentsys</span>
      <span className="rounded bg-muted px-1.5 py-0.5 text-sm font-medium text-muted-foreground">
        clinic
      </span>
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const router = useRouter();

  async function handleSignOut() {
    await signOut();
    router.replace("/login");
  }

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      {/* Pinned to the viewport. Without this the sidebar stretches to the
          height of the page content, which pushes the theme control and Sign
          out hundreds of pixels below the fold on a long patient record. */}
      <aside className="hidden w-64 shrink-0 border-r bg-sidebar lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto">
        <Brand />
        <NavLinks />

        <div className="px-3">
          <Button
            variant="outline"
            className="h-12 w-full justify-start gap-3 px-4 text-base"
            onClick={() => setPaletteOpen(true)}
          >
            <Search className="size-5" aria-hidden />
            Find a patient
          </Button>
        </div>

        <div className="mt-auto border-t pt-2">
          <ThemeControl />
          <div className="border-t p-3">
            <p className="px-4 pb-2 text-base text-muted-foreground">
              Signed in as {user?.name ?? user?.username}
            </p>
            <Button
              variant="ghost"
              className="h-12 w-full justify-start gap-3 px-4 text-base"
              onClick={handleSignOut}
            >
              <LogOut className="size-5" aria-hidden />
              Sign out
            </Button>
          </div>
        </div>
      </aside>

      {/* Every control here carries its word as well as its icon. An icon with
          only an aria-label is announced to a screen reader and invisible to a
          nervous user, which is the wrong way round for this audience. */}
      <header className="flex h-16 items-center justify-between gap-2 border-b px-3 lg:hidden">
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" className="h-12 gap-2 px-3 text-base">
              <Menu className="size-5" aria-hidden />
              Menu
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 overflow-y-auto p-0">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <Brand />
            <NavLinks onNavigate={() => setMenuOpen(false)} />
            <div className="px-3">
              <Button
                variant="outline"
                className="h-12 w-full justify-start gap-3 px-4 text-base"
                onClick={() => {
                  setMenuOpen(false);
                  setPaletteOpen(true);
                }}
              >
                <Search className="size-5" aria-hidden />
                Find a patient
              </Button>
            </div>
            <div className="mt-4 border-t pt-2">
              <ThemeControl />
            </div>
          </SheetContent>
        </Sheet>

        <span className="text-lg font-semibold tracking-tight">Dentsys</span>

        <Button
          variant="ghost"
          className="h-12 gap-2 px-3 text-base"
          onClick={handleSignOut}
        >
          <LogOut className="size-5" aria-hidden />
          Sign out
        </Button>
      </header>

      <main className="flex min-w-0 flex-1 flex-col">
        <ConnectionBanner />
        {children}
      </main>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
