import { describe, expect, it } from "vitest";
import { canonicalMessageContentLink } from "./trybe-content-reference";

const origin = "https://tryumph.invalid";
const id = "a1330000-0000-4000-8000-000000000001";

describe("canonical content messages", () => {
  it("normalizes the four supported destinations", () => {
    for (const path of ["/on-demand?v="+id,"/programs/"+id,"/live?classId="+id,"/trainers/"+id]) {
      expect(canonicalMessageContentLink(origin+path,origin)).toBe(path);
      expect(canonicalMessageContentLink(path,origin)).toBe(path);
    }
  });
  it("does not turn external links, credentials, fragments or extra arguments into shared content", () => {
    for (const value of ["https://elsewhere.invalid/programs/"+id,"//elsewhere.invalid/trainers/"+id,"https://user@tryumph.invalid/trainers/"+id,"/programs/"+id+"#private","/on-demand?v="+id+"&extra=secret","/trainers/"+id+"?token=secret","/account","javascript:alert(1)","/trainers/not-a-uuid"]) {
      expect(canonicalMessageContentLink(value,origin)).toBeNull();
    }
  });
});
