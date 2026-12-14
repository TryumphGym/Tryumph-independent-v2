// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  enabled: true,
  sharing:false,
  role: "member",
  bucket: vi.fn(),
  download: vi.fn(),
  remove: vi.fn(),
  upload: vi.fn(),
  annotation:vi.fn(),
  rpc:vi.fn(),
  filters:[] as [string,string][],
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handle: unknown) => handle,
    };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));
vi.mock("./runtime-env.server", () => ({
  runtimeEnv: (name: string) =>
    (name === "MEMBER_PROGRESS_PHOTOS_ENABLED" && f.enabled)||(name==="MEMBER_PROGRESS_PHOTO_SHARING_ENABLED"&&f.sharing) ? "true" : undefined,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table:string) => {
      if(table==="member_progress_photo_annotations"){
        const b={select:()=>b,eq:(key:string,value:string)=>{f.filters.push([key,value]);return b;},maybeSingle:f.annotation};
        return b;
      }
      return {select:()=>({eq:()=>({maybeSingle:async()=>({data:{role:f.role}})})})};
    },
    rpc:f.rpc,
    storage: { from: f.bucket },
  },
}));
import {
  deleteProgressPhoto,
  readProgressPhoto,
  saveProgressPhoto,
  readProgressPhotoAnnotation,
  saveProgressPhotoAnnotation,
  readCoachProgressPhoto,
  reportCoachProgressPhoto,
  setProgressPhotoGrant,
} from "./member-progress-photos.functions";
import {
  cleanProgressPhoto,
  parseProgressPhotoKey,
} from "./member-progress-photos";

const photo = {
  owner: "member",
  id: "10000000-0000-4000-8000-000000000001",
  angle: "front",
  takenOn: "2026-12-05",
};
const request = { data: photo, context: { userId: "member" } };
type Handler = (input: typeof request) => Promise<unknown>;
const read = readProgressPhoto as unknown as Handler;
const remove = deleteProgressPhoto as unknown as Handler;
beforeEach(() => {
  f.enabled = true;
  f.sharing=false;
  f.role = "member";
  f.filters=[];
  f.annotation.mockReset().mockResolvedValue({data:null,error:null});
  f.rpc.mockReset().mockResolvedValue({error:null});
  f.bucket
    .mockClear()
    .mockReturnValue({
      download: f.download,
      remove: f.remove,
      upload: f.upload,
    });
  f.download
    .mockReset()
    .mockResolvedValue({ data: new Blob(["test"]), error: null });
  f.remove.mockReset().mockResolvedValue({ data: [], error: null });
});
it("denies another account, non-members and disabled reads before accessing private storage", async () => {
  await expect(
    read({ ...request, context: { userId: "other" } }),
  ).rejects.toThrow("access denied");
  await expect(
    remove({ ...request, context: { userId: "other" } }),
  ).rejects.toThrow("access denied");
  f.role = "trainer";
  await expect(read(request)).rejects.toThrow("access denied");
  f.role = "member";
  f.enabled = false;
  await expect(read(request)).rejects.toThrow("unavailable");
  expect(f.bucket).not.toHaveBeenCalled();
});
it("returns inline data only and attempts deletion in the verified owner's folder", async () => {
  const path =
    "member/2026-12-05_front_10000000-0000-4000-8000-000000000001.webp";
  expect(await read(request)).toBe("dGVzdA==");
  expect(f.download).toHaveBeenCalledWith(path);
  expect(await remove(request)).toBe(true);
  expect(f.remove).toHaveBeenCalledWith([path]);
});
it("accepts only well-formed photo keys and rejects unsupported input before storage", () => {
  expect(
    parseProgressPhotoKey(
      "2026-12-05_front_10000000-0000-4000-8000-000000000001.webp",
    ),
  ).toMatchObject({ takenOn: photo.takenOn, angle: photo.angle });
  expect(parseProgressPhotoKey("../photo.webp")).toBeNull();
  expect(() => cleanProgressPhoto(new Uint8Array([1, 2, 3]))).toThrow();
});

it("accepts a still synthetic WebP and writes it only under the verified owner", async () => {
  const save = saveProgressPhoto as unknown as (input: {
    data: typeof photo & { webp: string };
    context: typeof request.context;
  }) => Promise<unknown>;
  f.upload.mockReset().mockResolvedValue({ error: null });
  const webp =
    "UklGRjgAAABXRUJQVlA4ICwAAACQAQCdASoCAAIAAgA0JaACdLoAA5gA/vmTb/+QH/+QH/+QH/8gP+IXeyAwAA==";
  await expect(save({ ...request, data: { ...photo, webp } })).resolves.toBe(
    true,
  );
  expect(f.upload).toHaveBeenCalledWith(
    `member/${photo.takenOn}_front_${photo.id}.webp`,
    expect.any(Uint8Array),
    { contentType: "image/webp", upsert: false, cacheControl: "0" },
  );
});

it("protects private annotation reads and writes with owner, role and feature gates",async()=>{
 const readNote=readProgressPhotoAnnotation as unknown as Handler;
 const saveNote=saveProgressPhotoAnnotation as unknown as (request:{data:typeof photo&{annotation:{note:string;measurement:null}};context:{userId:string}})=>Promise<unknown>;
 const payload={...request,data:{...photo,annotation:{note:"Private fixture",measurement:null}}};
 await expect(readNote({...request,context:{userId:"other"}})).rejects.toThrow("access denied");
 await expect(saveNote({...payload,context:{userId:"other"}})).rejects.toThrow("access denied");
 f.role="trainer";
 await expect(readNote(request)).rejects.toThrow("access denied");
 f.role="member";f.enabled=false;
 await expect(saveNote(payload)).rejects.toThrow("unavailable");
 expect(f.annotation).not.toHaveBeenCalled();expect(f.rpc).not.toHaveBeenCalled();
 f.enabled=true;f.annotation.mockResolvedValue({data:{note:"Private fixture",measurement_kind:"waist_cm",measurement_value:81.25},error:null});
 expect(await readNote(request)).toEqual({note:"Private fixture",measurement:{kind:"waist_cm",value:81.25}});
 const key="2026-12-05_front_10000000-0000-4000-8000-000000000001.webp";
 expect(f.filters).toEqual([["owner_id","member"],["photo_key",key]]);
 await expect(saveNote(payload)).resolves.toBe(true);
 expect(f.rpc).toHaveBeenCalledExactlyOnceWith("save_private_progress_photo_annotation",{p_owner:"member",p_photo_key:key,p_note:"Private fixture",p_kind:null,p_value:null});
});

it("denies coach reads with the sharing gate closed or a mismatched identity and checks authorization again after storage",async()=>{
 const readShared=readCoachProgressPhoto as unknown as (input:{data:{trainer:string;member:string;id:string;angle:string;takenOn:string};context:{userId:string}})=>Promise<unknown>;
 const input={data:{trainer:"coach",member:"member",id:photo.id,angle:photo.angle,takenOn:photo.takenOn},context:{userId:"coach"}};
 await expect(readShared(input)).rejects.toThrow("access denied");
 f.sharing=true;
 await expect(readShared({...input,context:{userId:"other"}})).rejects.toThrow("access denied");
 expect(f.rpc).not.toHaveBeenCalled();
 f.rpc.mockResolvedValueOnce({data:"v1",error:null}).mockResolvedValueOnce({data:null,error:{message:"Revoked"}});
 await expect(readShared(input)).rejects.toThrow("access denied");
 expect(f.download).toHaveBeenCalledTimes(1);
 expect(f.rpc).toHaveBeenLastCalledWith("authorize_coach_private_photo",expect.objectContaining({p_trainer:"coach",p_member:"member",p_audit:true}));
 f.rpc.mockReset().mockResolvedValue({data:"v1",error:null});
 expect(await readShared(input)).toBe("dGVzdA==");
});
it("allows owner revocation even when new sharing is disabled",async()=>{
 const change=setProgressPhotoGrant as unknown as (input:{data:typeof photo&{trainer:string;share:boolean};context:{userId:string}})=>Promise<unknown>;
 const payload={...request,data:{...photo,trainer:"coach",share:false}};
 await expect(change({...payload,data:{...payload.data,share:true}})).rejects.toThrow("unavailable");
 await expect(change(payload)).resolves.toBe(true);
 expect(f.rpc).toHaveBeenCalledExactlyOnceWith("set_private_photo_grant",expect.objectContaining({p_member:"member",p_trainer:"coach",p_enabled:false}));
});

it("binds a metadata-only photo report to the active coach and both photo gates", async () => {
  const report = reportCoachProgressPhoto as unknown as (request: {
    data: { trainer: string; member: string; id: string; angle: string; takenOn: string; reason: string };
    context: { userId: string };
  }) => Promise<void>;
  const input = { data: { trainer:"coach", member:"member", id:photo.id,
    takenOn:photo.takenOn, angle:photo.angle, reason:"other" }, context: {userId:"coach"} };
  await expect(report(input)).rejects.toThrow("report unavailable");
  f.sharing = true;
  await expect(report({...input,context:{userId:"other"}})).rejects.toThrow("report unavailable");
  expect(f.rpc).not.toHaveBeenCalled();
  f.rpc.mockResolvedValue({data:null,error:null});
  await expect(report(input)).resolves.toBeUndefined();
  expect(f.rpc).toHaveBeenCalledExactlyOnceWith("report_shared_progress_photo", {
    p_trainer:"coach",p_member:"member",p_key:"2026-12-05_front_10000000-0000-4000-8000-000000000001.webp",p_reason:"other",
  });
  expect(f.download).not.toHaveBeenCalled();
});
