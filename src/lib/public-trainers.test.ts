import { describe, expect, it } from "vitest";
import { isPublicTrainerDirectory } from "./public-trainers";
const row={id:"trainer-a",name:"Trainer A",bio:"",specialties:["Strength"],qualifications:["CPR"],rate:50,services:["coaching"],focus_tags:[],avatarUrl:null,website:null,instagram:null};
describe("public trainer directory validation",()=>{
 it("accepts empty and well-formed directory results",()=>{
  expect(isPublicTrainerDirectory({trainers:[]})).toBe(true);
  expect(isPublicTrainerDirectory({trainers:[row]})).toBe(true);
  expect(isPublicTrainerDirectory({trainers:[{...row,rate:0,services:["community"],focus_tags:null}]})).toBe(true);
 });
 it.each([null,{}, {trainers:null},{trainers:[null]},{trainers:[row,{...row,specialties:null}]},{trainers:[{...row,qualifications:[3]}]},{trainers:[{...row,services:"coaching"}]},{trainers:[{...row,rate:-1}]},{trainers:[{...row,rate:Infinity}]},{trainers:[{...row,avatarUrl:5}]}])("fails closed for invalid rows or responses %#",value=>{
  expect(isPublicTrainerDirectory(value)).toBe(false);
 });
});
