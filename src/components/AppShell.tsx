import { Link, useLocation } from "@tanstack/react-router";
import { Coins, Menu, X } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import { ReminderWatcher } from "@/components/ReminderWatcher";
import { Avatar } from "@/components/Avatar";
import { GetAppButton } from "@/components/GetAppButton";
import { useUserId } from "@/lib/community";
import { supabase } from "@/integrations/supabase/client";

const primaryNav = [
  { to: "/", label: "Home" },
  { to: "/on-demand", label: "Workouts" },
  { to: "/live", label: "Live Classes" },
  { to: "/trainers", label: "Trainers" },
  { to: "/programs", label: "Programs" },
  { to: "/trybes", label: "Trybes" },
] as const;
const secondaryNav = [
  { to: "/wallet", label: "Wallet" },
  { to: "/account", label: "Account & Settings" },
  { to: "/school", label: "Tryumph School" },
  { to: "/about", label: "About Tryumph" },
] as const;

function SkipToMain() {
  return (
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:p-3">
      Skip to main content
    </a>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { s } = useStore();
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);
  const menuDestination = useRef<string | null>(null);
  const userId = useUserId();
  const [adminOwner, setAdminOwner] = useState<string | null>(null);
  const sessionOwner = s.signedIn && s.accountId === userId ? userId : null;
  const isAdmin = sessionOwner !== null && adminOwner === sessionOwner;
  useEffect(() => {
    let active = true;
    setAdminOwner(null);
    if (sessionOwner) {
      void supabase.auth.getUser().then(async ({ data, error }) => {
        if (!active || error || data.user?.id !== sessionOwner || data.user.is_anonymous) return;
        const result = await supabase.rpc("has_role", {
          _user_id: sessionOwner,
          _role: "admin",
        });
        if (active && !result.error && result.data === true) setAdminOwner(sessionOwner);
      }).catch(() => {
        if (active) setAdminOwner(null);
      });
    }
    return () => {
      active = false;
    };
  }, [sessionOwner]);
  const loc = useLocation();
  useEffect(() => {
    if (menuDestination.current === loc.pathname) {
      menuDestination.current = null;
      main.current?.focus({ preventScroll: true });
    }
  }, [loc.pathname]);

  const focusNavigationDestination = (event: MouseEvent<HTMLAnchorElement>, compact = false) => {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (compact) setOpen(false);
    if (event.currentTarget.pathname === loc.pathname) {
      main.current?.focus({ preventScroll: true });
    } else {
      menuDestination.current = event.currentTarget.pathname;
      if (compact) menuButton.current?.focus({ preventScroll: true });
    }
  };
  const navigateFromMenu = (event: MouseEvent<HTMLAnchorElement>) => focusNavigationDestination(event, true);
  const [hideNudge, setHideNudge] = useState(false);
  useEffect(() => {
    if (localStorage.getItem("tryumph-nudge-later")) setHideNudge(true);
  }, []);
  const profileDone =
    s.extra.onboarded ||
    (s.role === "member"
      ? Boolean(
          s.profile.height &&
          s.profile.weight &&
          (s.extra.goals.length || s.profile.goal),
        ) && s.extra.goals.length > 0
      : s.extra.trainer.certs.length > 0 &&
        s.extra.trainer.specialties.length > 0);
  const showNudge =
    s.signedIn && !profileDone && !hideNudge && loc.pathname !== "/welcome";
  if (loc.pathname === "/studio")
    return (
      <div className="min-h-screen">
        <SkipToMain />
        <ReminderWatcher />
        <header className="border-b p-4 flex flex-wrap items-center justify-between gap-3">
          <Link to="/studio" className="font-display text-xl font-bold">
            Tryumph Creator Studio
          </Link>
          <div className="flex gap-2">
            {isAdmin && (
              <Link to="/admin" className="btn btn-outline">
                Admin
              </Link>
            )}
            <Link
              to="/"
              className="btn btn-outline"
              onClick={() => {
                if (userId)
                  sessionStorage.setItem(
                    `tryumph-experience:${userId}`,
                    "member",
                  );
              }}
            >
              Switch to member experience
            </Link>
            <Link to="/account" className="btn btn-ghost">
              Account
            </Link>
          </div>
        </header>
        <main ref={main} id="main-content" tabIndex={-1} className="mx-auto max-w-7xl scroll-mt-20 px-4 py-6">{children}</main>
      </div>
    );
  return (
    <div className="min-h-screen">
      <SkipToMain />
      <ReminderWatcher />
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur"
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !open) return;
          event.preventDefault();
          setOpen(false);
          menuButton.current?.focus();
        }}>
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4">
          <Link
            to="/"
            className="font-display text-xl font-extrabold tracking-tight"
          >
            TRY<span className="text-gradient">UMPH</span>
          </Link>
          <nav aria-label="Main navigation" className="hidden flex-1 items-center gap-1 xl:flex">
            {primaryNav.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                activeOptions={{ exact: n.to === "/" }}
                onClick={focusNavigationDestination}
                className="rounded-full px-3 py-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
                activeProps={{ className: "bg-secondary text-foreground" }}
              >
                {n.label}
              </Link>
            ))}
            {!(s.signedIn && s.role === "trainer") && (
              <Link
                to="/for-trainers"
                onClick={focusNavigationDestination}
                className="ml-1 rounded-full border border-primary/40 px-3 py-1.5 text-sm font-semibold text-primary transition hover:bg-primary/10"
                activeProps={{ className: "bg-primary/10" }}
              >
                Become a Trainer
              </Link>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <GetAppButton className="btn btn-ghost hidden md:inline-flex" />
            {!s.signedIn && <Link to="/account" className="btn btn-outline hidden sm:inline-flex">Sign in</Link>}
            {isAdmin && (
              <Link
                to="/admin"
                className="btn btn-outline hidden sm:inline-flex"
              >
                Admin
              </Link>
            )}
            {s.role === "trainer" && s.signedIn && userId && (
              <Link
                to="/trybes"
                search={{ t: `coach-${userId}` }}
                className="btn btn-ghost hidden sm:inline-flex"
              >
                My Trybe
              </Link>
            )}
            {s.role === "trainer" && s.signedIn && (
              <Link
                to="/studio"
                className="btn btn-outline hidden sm:inline-flex"
              >
                Trainer Studio
              </Link>
            )}
            {s.signedIn && (
              <Link to="/wallet" className="btn btn-ghost" aria-label={`Wallet, ${s.tokens} tokens`}>
                <Coins className="h-4 w-4 text-primary" aria-hidden="true" />
                {s.tokens}
              </Link>
            )}
            {s.signedIn && (
              <Link
                to="/account"
                aria-label="Your profile"
                className="hidden sm:block"
              >
                <Avatar
                  size="sm"
                  initials={s.name.slice(0, 2).toUpperCase()}
                  src={s.profile.avatar || undefined}
                />
              </Link>
            )}
            <button
              ref={menuButton}
              type="button"
              aria-expanded={open}
              aria-controls="mobile-navigation"
              className="btn btn-ghost xl:hidden"
              onClick={() => setOpen((current) => !current)}
              aria-label="Menu"
            >
              {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <nav id="mobile-navigation" aria-label="Main navigation" className={open ? "grid gap-1 border-t px-4 py-3 xl:hidden" : "hidden"}>
            {!(s.signedIn && s.role === "trainer") && (
              <Link
                to="/for-trainers"
                onClick={navigateFromMenu}
                className="rounded-lg bg-primary/10 px-3 py-2 text-sm font-semibold text-primary"
              >
                Become a Trainer →
              </Link>
            )}
            {s.role === "trainer" && s.signedIn && userId && (
              <Link
                to="/trybes"
                search={{ t: `coach-${userId}` }}
                onClick={navigateFromMenu}
                className="rounded-lg px-3 py-2 text-sm"
              >
                My Trybe
              </Link>
            )}
            {[...primaryNav, ...secondaryNav, ...(s.role === "trainer" && s.signedIn ? [{ to: "/studio" as const, label: "Trainer Studio" }] : [])].map((n) => (
              <Link
                key={n.to}
                to={n.to}
                onClick={navigateFromMenu}
                className="rounded-lg px-3 py-2 text-sm"
                activeOptions={{ exact: n.to === "/" }}
                activeProps={{ className: "bg-secondary" }}
              >
                {n.to === "/account" && !s.signedIn ? "Sign in" : n.label}
              </Link>
            ))}
            {isAdmin && (
              <Link
                to="/admin"
                onClick={navigateFromMenu}
                className="rounded-lg px-3 py-2 text-sm"
              >
                Admin dashboard
              </Link>
            )}
            <GetAppButton className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm" />
          </nav>
      </header>
      {showNudge && (
        <div className="border-b bg-secondary">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-2 text-sm">
            <span className="flex-1">
              {s.role === "trainer"
                ? "Finish your coaching profile to get verified."
                : "Finish your profile for workouts that fit you."}
            </span>
            <Link to="/welcome" className="btn btn-primary">
              Finish profile
            </Link>
            <button
              className="text-muted-foreground"
              onClick={() => {
                localStorage.setItem("tryumph-nudge-later", "1");
                setHideNudge(true);
              }}
            >
              Later
            </button>
          </div>
        </div>
      )}
      <main ref={main} id="main-content" tabIndex={-1} className="mx-auto max-w-7xl scroll-mt-20 px-4 py-8">{children}</main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-4 px-4 py-8 text-sm text-muted-foreground">
          <p>© 2026 Tryumph Gym — bring the gym home.</p>
          <div className="flex flex-wrap gap-4">
            <Link to="/terms">Terms & waiver</Link>
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/contact">Contact Us</Link>
            <Link to="/about">About Tryumph</Link>
            <Link to="/school">Tryumph School</Link>
            <Link to="/policies/$page" params={{ page: "accessibility" }}>
              Policies & accessibility
            </Link>
            <Link to="/for-trainers">For trainers</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
