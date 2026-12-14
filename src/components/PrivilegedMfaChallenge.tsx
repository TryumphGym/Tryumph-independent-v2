import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

type Factor = { id: string; label: string };

export function PrivilegedMfaChallenge({ owner, onVerified }: { owner: string; onVerified: () => void }) {
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [selected, setSelected] = useState("");
  const [code, setCode] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(true);
  const locked = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setFactors(null);
    setError("");
    async function load() {
      try {
        const identity = await supabase.auth.getUser();
        if (identity.error || identity.data.user?.id !== owner) throw new Error();
        const result = await supabase.auth.mfa.listFactors();
        if (result.error) throw result.error;
        const verified = result.data.totp
          .filter((factor) => factor.status === "verified")
          .map((factor, index) => ({ id: factor.id, label: factor.friendly_name || `Authenticator ${index + 1}` }));
        if (active) {
          setFactors(verified);
          setSelected(verified[0]?.id ?? "");
        }
      } catch {
        if (active) setError("Could not check available authenticators. Try again.");
      }
    }
    void load();
    return () => { active = false; };
  }, [owner, attempt]);

  async function verify() {
    if (locked.current || !/^\d{6}$/.test(code) || !factors?.some(factor => factor.id === selected)) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const identity = await supabase.auth.getUser();
      if (identity.error || identity.data.user?.id !== owner || !mounted.current) throw new Error();
      const result = await supabase.auth.mfa.challengeAndVerify({ factorId: selected, code });
      if (result.error || result.data.user?.id !== owner) throw new Error();
      if (mounted.current) onVerified();
    } catch {
      if (mounted.current) {
        setError("The authenticator code could not be verified. Use the current code and try again.");
        setCode("");
      }
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <section className="card mx-auto max-w-lg space-y-3 p-5" aria-labelledby="admin-mfa-heading">
      <h1 id="admin-mfa-heading" className="text-xl font-bold">Verify your admin sign-in</h1>
      <p className="text-sm text-muted-foreground">Enter the current code from an authenticator registered to your account.</p>
      {error && <p role="alert">{error}</p>}
      {factors === null && (error ?
        <button type="button" className="btn btn-outline" onClick={() => setAttempt(value => value + 1)}>Retry authenticator check</button> :
        <p role="status">Checking authenticators…</p>
      )}
      {factors?.length === 0 && <p>No verified authenticator is enrolled. Contact the account administrator to set up access.</p>}
      {factors && factors.length > 0 && (
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void verify(); }}>
          <label className="block">
            Authenticator
            <select className="field" value={selected} disabled={busy} onChange={(event) => {
              setSelected(event.currentTarget.value);
              setCode("");
            }}>
              {factors.map((factor) => <option key={factor.id} value={factor.id}>{factor.label}</option>)}
            </select>
          </label>
          <label className="block">
            Six-digit code
            <input className="field" inputMode="numeric" autoComplete="one-time-code"
              maxLength={6} value={code} disabled={busy}
              onChange={(event) => setCode(event.currentTarget.value.replace(/\D/g,""))} />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy || code.length !== 6}>
            {busy ? "Verifying…" : "Verify code"}
          </button>
        </form>
      )}
    </section>
  );
}
