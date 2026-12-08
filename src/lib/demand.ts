import { CATEGORIES, EQUIPMENT } from "./data";
import { supabase } from "@/integrations/supabase/client";
export type DemandSelection = {
  source: "workouts" | "programs" | "live";
  query?: string;
  tags?: string[];
  category?: string;
  equipment?: string[];
  minutes?: number;
  minMinutes?: number;
  exact?: boolean;
  categories?: string[];
  difficulty?: string;
  // Only set for a successful, explicit, non-personalized first-page search.
  observed?: { owner:string; resultCount:number };
};
/** Run after results render. No raw telemetry tables are client-readable. Failure never affects search. */
const terms = new Set([
  "strength",
  "cardio",
  "hiit",
  "core",
  "yoga",
  "pilates",
  "mobility",
  "running",
  "flexibility",
  "endurance",
  "functional fitness",
  "general wellness",
  "weight loss",
]);
export function isPublicWorkoutAttributionTerm(query: string) {
  const term = query.trim().toLowerCase().replace(/\s+/g, " ");
  return term !== "weight loss" && terms.has(term);
}

const nonSensitiveGoals = new Set([
  "weight_loss",
  "strength",
  "core",
  "flexibility",
  "endurance",
  "functional",
  "running",
  "wellness",
]);
const categorySet:ReadonlySet<string>=new Set(CATEGORIES);
const equipmentSet:ReadonlySet<string>=new Set(EQUIPMENT);
const difficultySet=new Set(["","Beginner","Intermediate","Advanced","All levels"]);
const durationSet=new Set([0,5,10,14,15,20,30,45,60,999]);
const minimumSet=new Set([0,15,31,46]);
export function trackDiscoveryDemand(v: DemandSelection) {
  const term = (v.query ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  // Do not transmit arbitrary/sensitive text to the optional telemetry endpoint.
  // The database independently repeats its own allowlist checks.
  if (
    (term && !terms.has(term)) ||
    (v.tags ?? []).some((t) => !nonSensitiveGoals.has(t)) ||
    (v.category!==undefined&&v.category!==""&&!categorySet.has(v.category)) ||
    (v.categories??[]).some(c=>!categorySet.has(c)) ||
    (v.equipment??[]).some(e=>!equipmentSet.has(e)) ||
    !difficultySet.has(v.difficulty??"") ||
    !durationSet.has(v.minutes??0)||!minimumSet.has(v.minMinutes??0)||(v.minMinutes??0)>(v.minutes??0) ||
    (v.tags??[]).length>4||(v.equipment??[]).length>4||(v.categories??[]).length>7 ||
    !["workouts","programs","live"].includes(v.source) || (v.source==="programs"&&(v.minutes??0)!==0) || (v.source==="live"&&(v.equipment??[]).length!==0)
  )
    return;
  const explicit=!!(term||(v.tags??[]).length||v.category||(v.categories??[]).length||(v.equipment??[]).length||v.minutes||v.difficulty);
  const observed=v.observed;
  if(explicit&&observed?.owner&&Number.isSafeInteger(observed.resultCount)&&observed.resultCount>=0
    &&term!=="weight loss"&&!(v.tags??[]).includes("weight_loss")){
    void supabase.rpc("record_public_search_outcome",{
      p_owner:observed.owner,p_source:v.source,
      p_outcome:observed.resultCount===0?"zero":observed.resultCount<=3?"sparse":"many",
    }).then(()=>{},()=>{});
  }
  void supabase
    .rpc("record_discovery_demand", {
      p_source: v.source,
      p_query: term,
      p_tags: v.tags ?? [],
      p_category: v.category ?? "",
      p_equipment: v.equipment ?? [],
      p_length: v.minutes ?? 0,
      p_min_length: v.minMinutes ?? 0,
      p_exact: v.exact ?? false,
      p_categories: v.categories ?? [],
      p_difficulty: v.difficulty ?? "",
    })
    .then(
      () => {},
      () => {},
    );
}
