import { StartClient } from "@tanstack/react-start/client";
import { startTransition } from "react";
import { hydrateRoot } from "react-dom/client";

startTransition(() => {
  hydrateRoot(document, <StartClient />, {
    onRecoverableError(error) {
      console.error("[Tryumph] React hydration recovery:", error);
    },
    onUncaughtError(error) {
      console.error("[Tryumph] React hydration error:", error);
    },
  });
});
