import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

/** Mount for a resolved public trainer profile and signed-in nonowner only. */
export function TrainerProfileVisit({ trainerId }: { trainerId: string }) {
  const recordedFor = useRef<string | null>(null);

  useEffect(() => {
    function recordVisibleProfile() {
      if (
        document.visibilityState !== "visible" ||
        recordedFor.current === trainerId
      ) {
        return;
      }
      recordedFor.current = trainerId;
      void supabase
        .rpc("record_trainer_profile_visit", { p_trainer: trainerId })
        .then(
          () => undefined,
          () => undefined,
        );
    }

    document.addEventListener("visibilitychange", recordVisibleProfile);
    recordVisibleProfile();
    return () => {
      document.removeEventListener("visibilitychange", recordVisibleProfile);
    };
  }, [trainerId]);

  return null;
}
