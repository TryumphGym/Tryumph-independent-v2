import { Link } from "@tanstack/react-router";
import { trybeContentReference } from "@/lib/trybe-content-reference";

export function TrybeContentLink({ kind, id }: { kind: unknown; id: unknown }) {
  const link = trybeContentReference(kind, id);
  if (!link) return null;

  switch (link.kind) {
    case "workout":
      return <Link className="text-primary underline" to="/on-demand" search={{ v: link.id }}>Open shared workout</Link>;
    case "program":
      return <Link className="text-primary underline" to="/programs/$id" params={{ id: link.id }}>View shared program</Link>;
    case "trainer":
      return <Link className="text-primary underline" to="/trainers/$id" params={{id:link.id}}>View shared trainer profile</Link>;
    case "live":
      return <Link className="text-primary underline" to="/live" search={{ classId: link.id }}>View shared live class</Link>;
  }
}
