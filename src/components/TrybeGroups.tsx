import { ActiveDiscoveryFilters } from "./ActiveDiscoveryFilters";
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

export function TrybeDirectory({ accountId }: { accountId: string | null }) {
  return <TrybeDirectoryForViewer key={accountId ?? "signed-out"} accountId={accountId} />;
}

function TrybeDirectoryForViewer({ accountId }: { accountId: string | null }) {
  const [search,setSearch] = useState("");
  const [admission,setAdmission] = useState("all");
  const [sort,setSort] = useState("name");
  const [page,setPage] = useState(0);
  const normalized = search.trim().replace(/[%_]/g, "");
  const clear=()=>{setSearch("");setAdmission("all");setSort("name");setPage(0);};
  const groups = useQuery({
    queryKey: ["trybe-directory",accountId,normalized,admission,sort,page],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      let request = supabase
        .from("trybes")
        .select("id,name,admission_mode")
        .eq("kind", "member")
        .in("admission_mode", ["public", "approval"])
        .order("name",{ascending:sort === "name"})
        .order("id")
        .range(page*20,page*20+20);
      if (normalized) request = request.ilike("name",`%${normalized}%`);
      if (admission !== "all") request = request.eq("admission_mode",admission);
      const result = await request.abortSignal(signal);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  return (
    <section className="w-full space-y-3" aria-label="Discover member Trybes">
      <label className="block">Search member Trybes<input type="search" className="field" value={search} maxLength={120} onChange={e=>{setSearch(e.target.value);setPage(0);}} /></label>
      <div className="flex flex-wrap gap-2">{["all","public","approval"].map(mode=><button type="button" key={mode} aria-pressed={admission===mode} className={`chip ${admission===mode?"chip-active":""}`} onClick={()=>{setAdmission(mode);setPage(0);}}>{mode==="all"?"All":mode==="public"?"Open to join":"Approval required"}</button>)}</div>
      <details><summary className="cursor-pointer">More discovery options</summary><label>Sort by name<select className="field" value={sort} onChange={e=>{setSort(e.target.value);setPage(0);}}><option value="name">A–Z</option><option value="reverse">Z–A</option></select></label></details>
      <ActiveDiscoveryFilters label="Active Trybe filters" clearLabel="Clear Trybe filters" clear={clear} filters={[
       ...(search.trim()?[{id:"search",label:"Search: "+search,remove:()=>{setSearch("");setPage(0);}}]:[]),
       ...(admission!=="all"?[{id:"admission",label:admission==="public"?"Open to join":"Approval required",remove:()=>{setAdmission("all");setPage(0);}}]:[]),
       ...(sort!=="name"?[{id:"sort",label:"Name: Z–A",remove:()=>{setSort("name");setPage(0);}}]:[])
      ]}/>
      {groups.isPending && <p role="status">Loading member Trybes…</p>}
      {groups.isError && <p role="alert">Additional Trybes could not load. <button type="button" className="underline" onClick={()=>void groups.refetch()}>Retry Trybes</button></p>}
      {groups.isSuccess && groups.data.length===0 && <p>No discoverable member Trybes match these filters. <button type="button" className="underline" onClick={clear}>Reset filters</button></p>}
      <div className="flex flex-wrap gap-2">{(groups.data ?? []).slice(0,20).map((group) => (
        <Link
          className="btn btn-outline"
          key={group.id}
          to="/trybes"
          search={{ t: group.id }}
        >
          {group.name}
        </Link>
      ))}</div>
      <nav className="flex flex-wrap gap-2" aria-label="Trybe directory pages"><button type="button" className="btn btn-outline" disabled={page===0||groups.isPending} onClick={()=>setPage(n=>n-1)}>Previous</button><button type="button" className="btn btn-outline" disabled={groups.isPending||groups.isError||!groups.data||groups.data.length<=20} onClick={()=>setPage(n=>n+1)}>Next</button></nav>
    </section>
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
