import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export function useMyTrybeGroups(accountId: string | null) {
  return useQuery({
    queryKey: ["member-trybes", accountId],
    enabled: Boolean(accountId),
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase.rpc("my_trybe_groups").abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
}

export function useMyModeratedTrybes(accountId: string | null) {
  const groups = useQuery({
    queryKey: ["member-moderated-trybes", accountId],
    enabled: Boolean(accountId),
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase.rpc("my_moderated_trybes").abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  return groups.isSuccess ? groups.data : [];
}

export function TrybeDirectory() {
  const groups = useQuery({
    queryKey: ["trybe-directory"],
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await supabase
        .from("trybes")
        .select("id,name")
        .eq("kind", "member")
        .in("admission_mode", ["public", "approval"])
        .order("name")
        .limit(40)
        .abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  return (
    <>
      {groups.isError && <p role="alert">Additional Trybes could not load.</p>}
      {(groups.data ?? []).map((group) => (
        <Link
          className="btn btn-outline"
          key={group.id}
          to="/trybes"
          search={{ t: group.id }}
        >
          {group.name}
        </Link>
      ))}
    </>
  );
}

export function CreateTrybe({
  onCreated,
}: {
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [mode, setMode] = useState("approval");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const create = useMutation({
    mutationFn: async () => {
      const result = await supabase.rpc("create_member_trybe", {
        p_name: name.trim(),
        p_description: description.trim(),
        p_admission_mode: mode,
        p_request: requestId,
      });
      if (result.error) throw result.error;
      return result.data;
    },
    onSuccess: (id) => {
      setName("");
      setDescription("");
      setRequestId(crypto.randomUUID());
      onCreated(id);
    },
  });
  return (
    <details className="card mb-4 p-4">
      <summary className="cursor-pointer font-semibold">Create a Trybe</summary>
      <form
        className="mt-3 grid max-w-lg gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() && !create.isPending) create.mutate();
        }}
      >
        <label>
          Trybe name
          <input
            required
            maxLength={120}
            className="field"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </label>
        <label>
          Description (optional)
          <textarea
            maxLength={1000}
            className="field"
            value={description}
            onChange={(event) => setDescription(event.currentTarget.value)}
          />
        </label>
        <label>
          Who can join
          <select
            className="field"
            value={mode}
            onChange={(event) => setMode(event.currentTarget.value)}
          >
            <option value="public">Public · Anyone can join</option>
            <option value="approval">Private · Approve requests</option>
            <option value="invitation">Invitation only · Invite friends</option>
          </select>
        </label>
        {create.isError && (
          <p role="alert">
            {create.error &&
            typeof create.error === "object" &&
            "message" in create.error
              ? String(create.error.message)
              : "Trybe could not be created."}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!name.trim() || create.isPending}
        >
          Create Trybe
        </button>
      </form>
    </details>
  );
}
