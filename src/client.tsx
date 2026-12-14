import { reportRuntimeError } from "./lib/runtime-reporting";
import { StartClient } from "@tanstack/react-start/client";
import { startTransition } from "react";
import { hydrateRoot } from "react-dom/client";

startTransition(() => {
  hydrateRoot(document, <StartClient />, {
    onRecoverableError(error) {
      reportRuntimeError(error, { boundary: "hydration_recovery" });
    },
    onUncaughtError(error) {
      reportRuntimeError(error, { boundary: "hydration_failure" });
    },
  });
});
