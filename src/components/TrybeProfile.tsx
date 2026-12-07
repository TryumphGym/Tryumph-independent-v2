import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { parseTrybeContentLink, contentId } from "@/lib/trybe-content-reference";
import { TrybeContentLink } from "./TrybeContentLink";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import family from "@/assets/thumb-family.jpg";
import yoga from "@/assets/thumb-yoga.jpg";
import cardio from "@/assets/thumb-cardio.jpg";
import strength from "@/assets/thumb-strength.jpg";

const covers = [
  { id: "", label: "No cover", src: "" },
  { id: "family", label: "Family movement", src: family },
  { id: "yoga", label: "Yoga", src: yoga },
  { id: "cardio", label: "Cardio", src: cardio },
  { id: "strength", label: "Strength", src: strength },
];

export function TrybeMessageBody({ text }: { text: string }) {
  const id = /^\/trybes\?t=([A-Za-z0-9_-]{1,150})$/.exec(text)?.[1];
  if (id) return <Link className="underline" to="/trybes" search={{ t: id }}>Open shared Trybe</Link>;
  // Only exact internal reference messages are linkified. No private preview data.
  if (text.startsWith("/") && !text.startsWith("//")) {
    const reference = parseTrybeContentLink(text, "https://tryumph.invalid");
    if (reference) return <TrybeContentLink {...reference} />;
    const trainer = /^\\/trainers\\/([a-f0-9-]{36})$/i.exec(text)?.[1];
    if (trainer && contentId.safeParse(trainer).success) return <Link className="underline" to="/trainers/$id" params={{ id: trainer }}>View shared trainer</Link>;
  }
  return text;
}

function TrybeProfileEditor({ trybe, rules, cover, onSaved }: {
  trybe: string;
  rules: string;
  cover: string;
  onSaved: () => void;
}) {
  const [draftRules, setRules] = useState(rules);
  const [draftCover, setCover] = useState(cover);
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("save_trybe_profile", {
        p_trybe: trybe, p_rules: draftRules, p_cover: draftCover,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Trybe profile saved.");
      onSaved();
    },
  });
  return (
    <details>
      <summary className="cursor-pointer font-medium">Edit rules and cover</summary>
      <form className="mt-2 grid max-w-lg gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (!save.isPending) save.mutate();
      }}>
        <label>Community rules
          <textarea className="field" value={draftRules} maxLength={4000}
            onChange={(event) => setRules(event.currentTarget.value)} />
        </label>
        <label>Cover image
          <select className="field" value={draftCover}
            onChange={(event) => setCover(event.currentTarget.value)}>
            {covers.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
        {save.isError && <p role="alert">Could not save the Trybe profile. Try again.</p>}
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>Save rules and cover</button>
      </form>
    </details>
  );
}

export function TrybeProfile({ trybe, accountId, owner, friends, onShare, accessVersion }: {
  trybe: string;
  accountId: string | null;
  owner: boolean;
  friends: { friend_id: string; friend_name: string }[];
  onShare: () => void;
  accessVersion: number;
}) {
  const [recipient, setRecipient] = useState("");
  const profile = useQuery({
    queryKey: ["trybe-profile", accountId, trybe, accessVersion],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc("read_trybe_profile", {
        p_trybe: trybe,
      }).abortSignal(signal);
      if (error) throw error;
      return data[0] ?? null;
    },
  });
  const share = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("share_trybe_message", {
        p_trybe: trybe, p_recipient: recipient,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setRecipient("");
      toast.success("Trybe shared in messages.");
      onShare();
    },
  });
  if (profile.isError) return owner ? <p role="alert">Could not load the Trybe profile.</p> : null;
  if (!profile.data) return null;
  const { rules, cover, can_share } = profile.data;
  const image = covers.find((option) => option.id === cover)?.src;

  return (
    <div className="w-full space-y-3">
      {image && <img className="max-h-48 w-full rounded-lg object-cover" src={image} alt="" />}
      {rules && <div><h2 className="font-semibold">Community rules</h2><p className="whitespace-pre-wrap break-words text-sm">{rules}</p></div>}
      {owner && <TrybeProfileEditor key={JSON.stringify([rules, cover])} trybe={trybe} rules={rules} cover={cover}
        onSaved={() => void profile.refetch()} />}
      {can_share && friends.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium">Share Trybe in a message</summary>
          <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(event) => {
            event.preventDefault();
            if (recipient && !share.isPending) share.mutate();
          }}>
            <label>Friend
              <select className="field" value={recipient} onChange={(event) => setRecipient(event.currentTarget.value)}>
                <option value="">Choose a friend</option>
                {friends.map((friend) => <option key={friend.friend_id} value={friend.friend_id}>{friend.friend_name}</option>)}
              </select>
            </label>
            <button type="submit" className="btn btn-outline" disabled={!recipient || share.isPending}>Send Trybe link</button>
            {share.isError && <p role="alert">Could not send the Trybe link. Check your messaging permissions and try again.</p>}
          </form>
        </details>
      )}
    </div>
  );
}
