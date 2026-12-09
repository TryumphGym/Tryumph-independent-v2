import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function TrainerLiveSponsorshipPreference({
  trainerId,
}: {
  trainerId: string;
}) {
  const [optedOut, setOptedOut] = useState<boolean>();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    void supabase.rpc("get_my_live_sponsor_opt_out").then(({ data, error }) => {
      if (!current) return;
      if (error || data === null)
        setStatus("Could not load your sponsorship preference.");
      else setOptedOut(data);
    });
    return () => {
      current = false;
    };
  }, [attempt]);

  async function toggle(next: boolean) {
    setBusy(true);
    setStatus("");
    try {
      const { data, error } = await supabase.rpc(
        "set_my_live_sponsor_opt_out",
        { p_owner: trainerId, p_opted_out: next },
      );
      if (error || data === null) throw new Error();
      setOptedOut(data);
      setStatus("Preference saved.");
    } catch {
      setStatus("Could not save your preference. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="card mt-4 space-y-3 p-6"
      aria-label="Live class sponsorship"
    >
      <h2 className="text-lg font-semibold">Live class sponsorship</h2>
      <p className="text-sm text-muted-foreground">
        Eligible group classes may show sponsorships during water breaks you
        start. You can opt out at any time.
      </p>
      {optedOut !== undefined ? (
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            disabled={busy}
            checked={!optedOut}
            onChange={(event) => void toggle(!event.target.checked)}
          />{" "}
          Allow sponsorships during my group classes
        </label>
      ) : status ? (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => {
            setStatus("");
            setAttempt((value) => value + 1);
          }}
        >
          Retry
        </button>
      ) : (
        <p role="status">Loading your preference…</p>
      )}
      <p role="status">{status}</p>
    </section>
  );
}
