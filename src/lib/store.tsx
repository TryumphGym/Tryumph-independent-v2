import { reportRuntimeError } from "./runtime-reporting";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { supabase } from "@/integrations/supabase/client";
import { changedFields, mergeSavedState } from "./profile-sync";
import { seedPosts, TOKEN_PRICE } from "./data";
import { saveLiveClassReservation } from "./live-booking.functions";

export type Post = {
  id: string;
  author: string;
  trybe: string;
  text: string;
  kind: string;
  likes: number;
  comments: string[];
  liked?: boolean;
};
export type LedgerEntry = {
  id: string;
  label: string;
  tokens: number;
  date: string;
};
export type Booking = {
  id: string;
  trainerId: string;
  date: string;
  time: string;
  price: number;
};
export type Review = {
  id: string;
  trainerId: string;
  author: string;
  text: string;
  stars: number;
  reply?: string | undefined;
};
export type PlanMeal = {
  id: string;
  title: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  ingredients?: string[] | undefined;
  note?: string | undefined;
  by?: string | undefined;
};
export type MealPlan = Record<string, Record<string, PlanMeal[]>>;
export type Cert = {
  id: string;
  name: string;
  credentialId: string;
  expires: string;
  status: "Pending review" | "Verified";
};
export type TrainerVideo = {
  accessScope?: string;
  reviewStatus?: string;
  reviewNote?: string;
  id: string;
  title: string;
  category: string;
  level: string;
  minutes: number;
  path?: string;
  equipment?: string;
  pregnancySafe?: boolean;
  playlist?: string;
  goals?: string[];
};
export type StoreItem = {
  id: string;
  name: string;
  price: number;
  url?: string;
  image?: string;
  description?: string;
};
export type CalBlock = {
  id: string;
  date: string;
  label: string;
  kind: "personal" | "live" | "oneonone";
  time?: string | undefined;
};
export type Alert = { id: string; text: string; date: string };
export type Extra = {
  onboarded: boolean;
  conditions: string[];
  goals: string[];
  why: string;
  gear?: string[];
  styles?: string[];
  quiet?: boolean;
  mealPlan: MealPlan;
  macroTarget: { kcal: number; protein: number };
  friends: string[];
  chats: Record<string, { from: string; text: string }[]>;
  joinedTrybes: string[];
  alerts: Alert[];
  pregnant?: boolean;
  dueDate?: string;
  followed?: string[];
  trainer: {
    kind: "Trainer" | "Nutritionist" | "Both";
    certs: Cert[];
    specialties: string[];
    services?: string[];
    rate: number;
    bio: string;
    experienceYears?: number | null;
    website?: string;
    instagram?: string;
    videos: TrainerVideo[];
    store: StoreItem[];
    blocks: CalBlock[];
    agreed: boolean;
    pinned: string[];
    removed: string[];
  };
};
export const emptyExtra: Extra = {
  onboarded: false,
  conditions: [],
  goals: [],
  why: "",
  mealPlan: {},
  macroTarget: { kcal: 2000, protein: 110 },
  friends: [],
  chats: {},
  joinedTrybes: [],
  alerts: [],
  trainer: {
    kind: "Trainer",
    certs: [],
    specialties: [],
    rate: 60,
    bio: "",
    videos: [],
    store: [],
    blocks: [],
    agreed: false,
    pinned: [],
    removed: [],
  },
};

export type State = {
  accountId: string | null;
  signedIn: boolean;
  name: string;
  role: "member" | "trainer";
  tokens: number;
  reservations: string[];
  joined: string[];
  watchLater: string[];
  history: string[];
  activeDays: string[];
  posts: Post[];
  partners: string[];
  ledger: LedgerEntry[];
  bookings: Booking[];
  reviews: Review[];
  weighIns: { date: string; weight: number }[];
  profile: {
    height: number;
    weight: number;
    goal: string;
    level: string;
    prefs: string;
    postpartum: boolean;
    drGap: string;
    weeksPostpartum: string;
    avatar: string;
  };
  scheduled: {
    id: string;
    title: string;
    category: string;
    level: string;
    when: string;
    description: string;
  }[];
  extra: Extra;
};

const initial: State = {
  accountId: null,
  signedIn: false,
  name: "Guest",
  role: "member",
  tokens: 0,
  reservations: [],
  joined: [],
  watchLater: [],
  history: [],
  activeDays: [],
  posts: [],
  partners: [],
  ledger: [],
  bookings: [],
  reviews: [],
  weighIns: [],
  profile: {
    height: 165,
    weight: 70,
    goal: "Build strength",
    level: "Beginner",
    prefs: "",
    postpartum: false,
    drGap: "",
    weeksPostpartum: "",
    avatar: "",
  },
  scheduled: [],
  extra: emptyExtra,
};

const KEY = "tryumph-state-v1";
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const uid = () => Math.random().toString(36).slice(2, 9);

type Ctx = {
  s: State;
  profileStatus: "idle" | "loading" | "ready" | "error";
  retryProfile: () => void;
  set: (fn: (s: State) => State) => void;
  saveProfile: (fn: (s: State) => State) => Promise<void>;
  signIn: (name: string, role: State["role"]) => void;
  signOut: () => void;
  reserve: (id: string, owner: string) => Promise<void>;
  markActive: () => void;
  watch: (videoId: string) => void;
  toggleWatchLater: (videoId: string) => void;
  uid: () => string;
  setExtra: (fn: (e: Extra) => Extra) => void;
};
// Keep one context instance across hot reloads so the provider and consumers always match.
const g = globalThis as unknown as {
  __tryumphStoreCtx?: React.Context<Ctx | null>;
};
const StoreCtx =
  g.__tryumphStoreCtx ??
  (g.__tryumphStoreCtx = createContext<Ctx | null>(null));

type ProfileRow = {
  id: string;
  name: string;
  role: string;
  tokens: number;
  height: number | null;
  weight: number | null;
  goal: string | null;
  level: string | null;
  prefs: string | null;
  postpartum: boolean;
  dr_gap: string | null;
  weeks_postpartum: string | null;
  avatar_url: string | null;
  active_days: unknown;
  reservations: unknown;
  joined: unknown;
  watch_later: unknown;
  history: unknown;
  partners: unknown;
  ledger: unknown;
  bookings: unknown;
  weigh_ins: unknown;
  scheduled: unknown;
  extra?: unknown;
};

const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export function mergeExtra(v: unknown): Extra {
  const e = (v && typeof v === "object" ? v : {}) as Partial<Extra>;
  return {
    ...emptyExtra,
    ...e,
    trainer: { ...emptyExtra.trainer, ...(e.trainer ?? {}) },
  };
}

function rowToState(row: ProfileRow): State {
  return {
    ...initial,
    accountId: row.id,
    signedIn: true,
    name: row.name || "Member",
    role: row.role === "trainer" ? "trainer" : "member",
    tokens: row.tokens ?? 0,
    reservations: arr(row.reservations),
    joined: arr(row.joined),
    watchLater: arr(row.watch_later),
    history: arr(row.history),
    activeDays: arr(row.active_days),
    partners: arr(row.partners),
    ledger: arr(row.ledger),
    bookings: arr(row.bookings),
    weighIns: arr(row.weigh_ins),
    scheduled: arr(row.scheduled),
    extra: mergeExtra(row.extra),
    profile: {
      height: row.height ?? 0,
      weight: row.weight ?? 0,
      goal: row.goal ?? "Build strength",
      level: row.level ?? "Beginner",
      prefs: row.prefs ?? "",
      postpartum: row.postpartum ?? false,
      drGap: row.dr_gap ?? "",
      weeksPostpartum: row.weeks_postpartum ?? "",
      avatar: row.avatar_url ?? "",
    },
  };
}

function stateToRow(userId: string, s: State) {
  return {
    id: userId,
    name: s.name,
    role: s.role,
    height: s.profile.height || null,
    weight: s.profile.weight || null,
    goal: s.profile.goal,
    level: s.profile.level,
    prefs: s.profile.prefs,
    postpartum: s.profile.postpartum,
    dr_gap: s.profile.drGap,
    weeks_postpartum: s.profile.weeksPostpartum,
    avatar_url: s.profile.avatar || null,
    watch_later: s.watchLater,
    history: s.history,
    partners: s.partners,
    weigh_ins: s.weighIns,
    scheduled: s.scheduled,
    extra: s.extra as unknown as never,
    updated_at: new Date().toISOString(),
  };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<State>(initial);
  const [loaded, setLoaded] = useState(false);
  const userIdRef = useRef<string | null>(null);
  const sessionOwner = useRef<string | null>(null);
  const [profileStatus, setProfileStatus] = useState<Ctx["profileStatus"]>("idle");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipSave = useRef(false);
  const stateRef = useRef(s);
  stateRef.current = s;
  const profileLoadVersion = useRef(0);
  const persistedRowRef = useRef<ReturnType<typeof stateToRow> | null>(null);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const writeProfile = useCallback(
    (userId: string, patch: Partial<ReturnType<typeof stateToRow>>) => {
      const write = writeQueueRef.current
        .catch(() => {})
        .then(async () => {
          if (userIdRef.current !== userId)
            throw new Error("Your session changed while saving.");
          const result = await supabase
            .from("profiles")
            .update({ ...patch, updated_at: new Date().toISOString() })
            .eq("id", userId)
            .select("id");
          if (result.error) throw new Error(result.error.message);
          if (!result.data?.length)
            throw new Error("Supabase did not update your profile.");
          if (userIdRef.current !== userId)
            throw new Error("Your session changed while saving.");
          if (persistedRowRef.current)
            persistedRowRef.current = { ...persistedRowRef.current, ...patch };
        });
      writeQueueRef.current = write;
      return write;
    },
    [],
  );

  const loadProfile = useCallback(async (userId: string) => {
    const version = ++profileLoadVersion.current;
    const isCurrent = () => version === profileLoadVersion.current && sessionOwner.current === userId;
    setProfileStatus("loading");
    try {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
      if (!isCurrent()) return;
      if (error || !data || data.id !== userId) throw error || new Error("Account profile unavailable");
      if (saveTimer.current) clearTimeout(saveTimer.current);
      skipSave.current = true;
      userIdRef.current = userId;
      const profile = rowToState(data as ProfileRow);
      persistedRowRef.current = stateToRow(userId, profile);
      setS(profile);
      setProfileStatus("ready");
    } catch (error) {
      if (isCurrent()) {
        setProfileStatus("error");
        reportRuntimeError(error, { boundary: "profile_read" });
      }
    }
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const cached = JSON.parse(raw);
        if (cached.signedIn || cached.accountId) localStorage.removeItem(KEY);
        else setS({ ...initial, extra: mergeExtra(cached.extra) });
      }
    } catch {
      // Ignore invalid or inaccessible guest preference storage.
    }
    setLoaded(true);

    let active = true;
    let sawAuthEvent = false;
    function attach(owner: string | null) {
      if (!active || owner === sessionOwner.current) return;
      sessionOwner.current = owner;
      profileLoadVersion.current++;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      userIdRef.current = null;
      persistedRowRef.current = null;
      skipSave.current = true;
      setS(initial);
      if (owner) void loadProfile(owner);
      else setProfileStatus("idle");
    }
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      sawAuthEvent = true;
      attach(session?.user.is_anonymous ? null : session?.user.id ?? null);
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (!sawAuthEvent) attach(data.session?.user.is_anonymous ? null : data.session?.user.id ?? null);
    }).catch((error) => {
      if (active && !sawAuthEvent) reportRuntimeError(error, { boundary: "profile_read" });
    });
    return () => {
      active = false;
      profileLoadVersion.current++;
      sessionOwner.current = null;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  // A server timestamp plus the device's IANA zone records only actual signed-in
  // local days. Atomic union in SQL prevents two devices overwriting each other.
  useEffect(() => {
    if (!loaded || !s.signedIn) return;
    let active = true,
      lastDay = "";
    const record = async () => {
      const id = userIdRef.current,
        day = today();
      if (!id || day === lastDay) return;
      const result = await supabase.rpc("record_account_activity", {
        p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (!result.error && active && userIdRef.current === id) {
        lastDay = day;
        setS((prev) => ({ ...prev, activeDays: arr(result.data) }));
      }
    };
    void record();
    const timer = setInterval(() => void record(), 60000);
    window.addEventListener("focus", record);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", record);
    };
  }, [loaded, s.accountId, s.signedIn]);

  // Persist: localStorage for guests, cloud profile for signed-in users (debounced).
  useEffect(() => {
    if (!loaded) return;
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    if (userIdRef.current && s.signedIn) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const userId = userIdRef.current;
      const row = stateToRow(userId, s);
      const patch = changedFields(persistedRowRef.current ?? row, row);
      if (!Object.keys(patch).length) return;
      saveTimer.current = setTimeout(() => {
        void writeProfile(userId, patch).catch((error) =>
          reportRuntimeError(error, { boundary: "profile_write" }),
        );
      }, 600);
    } else if (!sessionOwner.current && !s.signedIn && !s.accountId) {
      try {
        localStorage.setItem(KEY, JSON.stringify({ extra: s.extra }));
      } catch {
        // The app still works without guest preference storage.
      }
    }
  }, [s, loaded, writeProfile]);

  useEffect(() => {
    const refresh = async () => {
      const id = userIdRef.current;
      if (!id) return;
      const result = await supabase
        .from("profiles")
        .select("tokens,ledger,bookings,joined")
        .eq("id", id)
        .single();
      if (result.error || id !== userIdRef.current) return;
      const row = result.data;
      setS((previous) =>
        JSON.stringify([
          previous.tokens,
          previous.ledger,
          previous.bookings,
          previous.joined,
        ]) ===
        JSON.stringify([row.tokens, row.ledger, row.bookings, row.joined])
          ? previous
          : {
              ...previous,
              tokens: row.tokens,
              ledger: arr(row.ledger),
              bookings: arr(row.bookings),
              joined: arr(row.joined),
            },
      );
    };
    const interval = setInterval(() => void refresh(), 15000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const set = (fn: (s: State) => State) => setS(fn);
  const markActive = () => {
    if (!userIdRef.current) return;
    const id = userIdRef.current;
    void supabase
      .rpc("record_account_activity", {
        p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
      .then((r) => {
        if (!r.error && userIdRef.current === id)
          setS((prev) => ({ ...prev, activeDays: arr(r.data) }));
      });
  };

  const saveProfile = async (fn: (current: State) => State): Promise<void> => {
    const userId = userIdRef.current;
    if (!userId)
      throw new Error(
        "Your profile is still loading. Please try again in a moment.",
      );
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const before = stateRef.current;
    const next = fn(before);
    const patch = changedFields(
      stateToRow(userId, before),
      stateToRow(userId, next),
    );
    if (Object.keys(patch).length) await writeProfile(userId, patch);
    if (userIdRef.current !== userId)
      throw new Error("Your session changed while saving.");
    setS((current) => mergeSavedState(before, next, current));
  };

  const ctx: Ctx = {
    s,
    profileStatus,
    retryProfile: () => {
      if (profileStatus === "error" && sessionOwner.current) void loadProfile(sessionOwner.current);
    },
    set,
    saveProfile,
    uid,
    markActive,
    signIn: (name, role) => set((x) => ({ ...x, signedIn: true, name, role })),
    signOut: () => {
      void supabase.auth.signOut();
    },
    reserve: async (id, owner) => {
      const reserved = !stateRef.current.reservations.includes(id),
        user = userIdRef.current;
      if (user !== owner || stateRef.current.accountId !== owner)
        throw new Error("Your account changed. Try again.");
      await saveLiveClassReservation({
        data: { sessionId: id, owner, reserved },
      });
      if (userIdRef.current === user)
        setS((x) => ({
          ...x,
          reservations: reserved
            ? [...new Set([...x.reservations, id])]
            : x.reservations.filter((r) => r !== id),
        }));
    },
    setExtra: (fn) => set((x) => ({ ...x, extra: fn(x.extra) })),
    watch: (videoId) =>
      set((x) => ({
        ...x,
        history: [videoId, ...x.history.filter((h) => h !== videoId)].slice(
          0,
          20,
        ),
      })),
    toggleWatchLater: (v) =>
      set((x) => ({
        ...x,
        watchLater: x.watchLater.includes(v)
          ? x.watchLater.filter((w) => w !== v)
          : [...x.watchLater, v],
      })),
  };
  return <StoreCtx.Provider value={ctx}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore outside provider");
  return c;
}

export function streak(days: string[], now = new Date()) {
  // A daily streak stays visible until the end of the next local day.
  const recorded = new Set(days);
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const localDay = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (!recorded.has(localDay(day))) day.setDate(day.getDate() - 1);
  let n = 0;
  while (recorded.has(localDay(day))) {
    n++;
    day.setDate(day.getDate() - 1);
  }
  return n;
}

export function longestStreak(days: string[]) {
  let longest = 0;
  let run = 0;
  let previous: number | undefined;

  for (const day of [...new Set(days)].sort()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const timestamp = Date.parse(`${day}T00:00:00Z`);
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== day)
      continue;
    // Calendar dates become day numbers, independent of local DST changes.
    const dayNumber = timestamp / 86_400_000;
    run = previous !== undefined && dayNumber === previous + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = dayNumber;
  }
  return longest;
}

const HARSH = [
  "stupid",
  "idiot",
  "hate",
  "terrible",
  "worst",
  "ugly",
  "fat",
  "lazy",
  "scam",
  "trash",
  "sucks",
  "useless",
];
export function reviewCheck(text: string): { ok: boolean; note: string } {
  const t = text.toLowerCase();
  if (t.trim().length < 15)
    return {
      ok: false,
      note: "Add a bit more detail so others can learn from your experience.",
    };
  const hit = HARSH.find((w) => t.includes(w));
  if (hit)
    return {
      ok: false,
      note: `Try rephrasing "${hit}" constructively — what could be improved?`,
    };
  if (/(.)\1{4,}/.test(t) || /[A-Z]{8,}/.test(text))
    return { ok: false, note: "Please avoid shouting or spam-like text." };
  return { ok: true, note: "Looks kind and constructive. Thanks!" };
}
