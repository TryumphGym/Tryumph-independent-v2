import { useEffect, useId, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

type Biography = { biography: string; shareWithFriends: boolean | null };

export function MemberBiographyEditor({ memberId }: { memberId: string }) {
  const field = useId();
  const [text, setText] = useState("");
  const [shared, setShared] = useState(false);
  const [status, setStatus] = useState<
    "loading" | "loadError" | "ready" | "saving" | "saved" | "saveError"
  >("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void supabase
      .rpc("read_member_biography", { p_member: memberId })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setStatus("loadError");
          return;
        }
        const saved = data as Biography | null;
        setText(saved?.biography ?? "");
        setShared(saved?.shareWithFriends === true);
        setStatus("ready");
      });
    return () => {
      active = false;
    };
  }, [memberId, attempt]);

  return (
    <section className="card mb-6 p-6" aria-labelledby={field + "-heading"}>
      <h2 id={field + "-heading"} className="font-bold">
        Member biography
      </h2>
      {status === "loading" ? (
        <p role="status">Loading biography…</p>
      ) : status === "loadError" ? (
        <>
          <p role="alert">Your biography could not be loaded.</p>
          <button
            type="button"
            className="chip"
            onClick={() => {
              setStatus("loading");
              setAttempt((count) => count + 1);
            }}
          >
            Try again
          </button>
        </>
      ) : (
        <form
          className="mt-2 grid gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (status === "saving") return;
            setStatus("saving");
            const biography = text.trim();
            const { error } = await supabase.rpc("save_member_biography", {
              p_biography: biography,
              p_share_with_friends: shared,
            });
            if (!error && !biography) setShared(false);
            setStatus(error ? "saveError" : "saved");
          }}
        >
          <label htmlFor={field}>About me (optional)</label>
          <textarea
            id={field}
            className="input w-full"
            rows={3}
            maxLength={300}
            placeholder="Share a little about your fitness interests."
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setStatus("ready");
            }}
            disabled={status === "saving"}
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={shared}
              disabled={status === "saving"}
              onChange={(event) => {
                setShared(event.target.checked);
                setStatus("ready");
              }}
            />
            Share this biography with accepted friends
          </label>
          <p className="text-sm text-muted-foreground">
            Leave the biography blank and save to remove it.
          </p>
          <div>
            <button className="btn btn-outline" disabled={status === "saving"}>
              {status === "saving" ? "Saving…" : "Save biography"}
            </button>
          </div>
          {status === "saved" && <p role="status">Biography saved.</p>}
          {status === "saveError" && (
            <p role="alert">Biography could not be saved. Try again.</p>
          )}
        </form>
      )}
    </section>
  );
}

export function FriendBiography({ memberId }: { memberId: string }) {
  const [state, setState] = useState<
    { text: string } | "closed" | "loading" | "failed"
  >("closed");

  const open = async () => {
    setState("loading");
    const { data, error } = await supabase.rpc("read_member_biography", {
      p_member: memberId,
    });
    setState(
      error ? "failed" : { text: (data as Biography | null)?.biography ?? "" },
    );
  };

  return state === "closed" ? (
    <button type="button" className="chip" onClick={() => void open()}>
      About
    </button>
  ) : (
    <div className="basis-full break-words">
      {state === "loading" ? (
        <p role="status">Loading biography…</p>
      ) : state === "failed" ? (
        <>
          <p role="alert">Biography unavailable.</p>
          <button type="button" className="chip" onClick={() => void open()}>
            Try again
          </button>
        </>
      ) : (
        <p className="whitespace-pre-wrap">
          {state.text || "No shared biography."}
        </p>
      )}
      {state !== "loading" && (
        <button
          type="button"
          className="chip"
          onClick={() => setState("closed")}
        >
          Close biography
        </button>
      )}
    </div>
  );
}
