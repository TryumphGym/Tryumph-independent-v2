import { useQuery } from "@tanstack/react-query";
import type { PublicTrainer } from "@/lib/public-trainers";

export function TrainerDiscoveryFilter({ value, onChange }: {
  value: string;
  onChange: (id: string) => void;
}) {
  const directory = useQuery({
    queryKey: ["public-trainer-discovery-directory"],
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/public/trainers", { signal });
      if (!response.ok) throw new Error("Trainer directory unavailable");
      const result = await response.json() as { trainers: PublicTrainer[] };
      return [...result.trainers].sort((a,b) => a.name.localeCompare(b.name));
    },
  });
  return <div className="space-y-1">
    <label className="block text-sm">Trainer
      <select className="field" value={value} onChange={event => onChange(event.currentTarget.value)}>
        <option value="">All trainers</option>
        {value && !directory.data?.some(trainer => trainer.id === value) && <option value={value}>Selected trainer</option>}
        {directory.data?.map(trainer => <option key={trainer.id} value={trainer.id}>{trainer.name}</option>)}
      </select>
    </label>
    {directory.isPending && <p className="text-xs" role="status">Loading trainers…</p>}
    {directory.isError && <p className="text-xs" role="alert">Trainer filter unavailable. <button className="underline" type="button" onClick={() => void directory.refetch()}>Retry trainers</button></p>}
  </div>;
}
