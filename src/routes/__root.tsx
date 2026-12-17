import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportRuntimeError } from "../lib/runtime-reporting";
import { Toaster } from "sonner";
import { StoreProvider } from "@/lib/store";
import { AppShell } from "@/components/AppShell";

function RouteRecovery({ title, children, insideShell = false }: {
  title: string; children: ReactNode; insideShell?: boolean;
}) {
  const Container = insideShell ? "div" : "main";
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <Container className="flex min-h-[60vh] items-center justify-center bg-background px-4">
      <section aria-labelledby="route-recovery-title" className="max-w-md space-y-4 text-center">
        <h1 id="route-recovery-title" ref={heading} tabIndex={-1} className="text-2xl font-bold text-foreground">
          {title}
        </h1>
        {children}
      </section>
    </Container>
  );
}

function NotFoundComponent() {
  return (
    <RouteRecovery title="Page not found" insideShell>
      <p className="text-muted-foreground">This page may have moved. Return home to find workouts, programs or trainers.</p>
      <Link to="/" className="btn btn-primary">Go home</Link>
    </RouteRecovery>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const [retrying, setRetrying] = useState(false);
  const [retryFailed, setRetryFailed] = useState(false);
  const retryLock = useRef(false);
  useEffect(() => {
    reportRuntimeError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  async function retry() {
    if (retryLock.current) return;
    retryLock.current = true;
    setRetrying(true);
    setRetryFailed(false);
    try {
      await router.invalidate();
      reset();
    } catch {
      setRetryFailed(true);
    } finally {
      retryLock.current = false;
      setRetrying(false);
    }
  }

  return (
    <RouteRecovery title="This page didn't load">
      <p className="text-muted-foreground">Try loading the page again or return home.</p>
      {retrying && <p role="status">Trying again…</p>}
      {retryFailed && <p role="alert">Still unable to load this page. Try again or go home.</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => void retry()} disabled={retrying} className="btn btn-primary">
          Try again
        </button>
        <Link to="/" className="btn btn-outline">Go home</Link>
      </div>
    </RouteRecovery>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
  {
    head: () => ({
      meta: [
        { charSet: "utf-8" },
        { name: "google-adsense-account", content: "ca-pub-9411563336964465" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title: "Tryumph Gym — Bring the gym home" },
        {
          name: "description",
          content:
            "Free on-demand workouts, live classes and trainer communities from home.",
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "theme-color", content: "#0b1220" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "mobile-web-app-capable", content: "yes" },
        {
          name: "apple-mobile-web-app-status-bar-style",
          content: "black-translucent",
        },
        { name: "apple-mobile-web-app-title", content: "Tryumph" },
      ],
      links: [
        { rel: "stylesheet", href: appCss },
        { rel: "icon", href: "/favicon.png", type: "image/png" },
        { rel: "manifest", href: "/manifest.webmanifest" },
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      ],
    }),
    shellComponent: RootShell,
    component: RootComponent,
    notFoundComponent: NotFoundComponent,
    errorComponent: ErrorComponent,
  },
);

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  useEffect(() => {
    document.documentElement.dataset["hydrated"] = "true";
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <StoreProvider>
        <AppShell>
          <Outlet />
        </AppShell>
        <Toaster theme="dark" position="bottom-right" />
      </StoreProvider>
    </QueryClientProvider>
  );
}
