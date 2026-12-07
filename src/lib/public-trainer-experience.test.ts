import {expect,it} from "vitest";
import {publicTrainerExperience,trainerExperienceLabel} from "./public-trainers";
it("allows optional bounded self-reported experience without coercing claims",()=>{
 for(const value of [undefined,null,"10","",false,-1,81,3.5,Infinity,NaN,{},[]])expect(publicTrainerExperience(value)).toBeNull();
 for(const value of [0,1,20,80])expect(publicTrainerExperience(value)).toBe(value);
 expect(trainerExperienceLabel(null)).toBe("Not provided");
 expect(trainerExperienceLabel(0)).toBe("Less than one year");
 expect(trainerExperienceLabel(1)).toBe("1 year");
 expect(trainerExperienceLabel(20)).toBe("20 years");
});
