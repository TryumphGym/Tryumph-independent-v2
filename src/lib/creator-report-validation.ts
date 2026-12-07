import {z} from "zod";
const count=z.number().int().nonnegative().safe();
const cents=z.number().int().safe();
const percent=z.number().min(0).max(100);
const grouped=count.nullable().refine(v=>v===null||(v>=10&&v%10===0),"Suppressed or grouped count required");
export const businessMetricsSchema=z.object({
 followers:count,newFollowers:count,unfollows:count,videoViews:count,periodViews:count,
 uniqueSignedInViewers:grouped,sampledWatchPercent:percent.nullable(),
 reportedWatchSeconds:count.nullable().optional(),measurement:z.string().optional(),
 trybeMembers:count,newTrybeMembers:count,trybeParticipants:grouped.optional(),
 trybeComments:grouped.optional(),trybePollBallots:grouped.optional(),
 subscribers:count,paidMembershipRenewals:grouped.optional(),
 paidCoverageLossPercent:percent.nullable().optional(),
 earnings:z.record(z.string(),cents),totalEarned:cents,pendingTransfers:cents,completedTransfers:cents,
 unreadMessages:count,newPartnerships:count,
});
export const membershipGrowthSchema=z.object({startingMembers:grouped,endingMembers:grouped,firstRetainedPayers:grouped,coverageGained:grouped,coverageLost:grouped});
export const contentOutcomesSchema=z.object({reportedWatchMinutes:count.nullable(),nearEndPercent:percent.nullable(),paidProgramOrders:count,fullyRefundedOrders:count,partlyRefundedOrders:count,flaggedOrders:count,retainedPaidOrders:count}).refine(x=>x.fullyRefundedOrders<=x.paidProgramOrders&&x.partlyRefundedOrders<=x.paidProgramOrders&&x.flaggedOrders<=x.paidProgramOrders&&x.retainedPaidOrders<=x.paidProgramOrders,"Inconsistent order count");
const sessionSchema=z.object({liveRegistrations:count,liveAttendances:count,liveClassesCancelled:count,repeatLiveAttendees:grouped,repeatPrivateClients:grouped.optional(),privateBooked:count,privateDelivered:count,privateCancelled:count,privateRefunded:count});
export const sessionComparisonSchema=z.object({current:sessionSchema,previous:sessionSchema,previousStart:z.string().refine(v=>Number.isFinite(Date.parse(v))),previousEnd:z.string().refine(v=>Number.isFinite(Date.parse(v)))}).refine(x=>Date.parse(x.previousStart)<Date.parse(x.previousEnd),"Invalid report range");
export const demandReportSchema=z.object({sufficient:z.boolean(),rows:z.array(z.object({
 source:z.enum(["workouts","programs","live"]),topic:z.object({term:z.string(),tags:z.array(z.string()),category:z.string().optional(),categories:z.array(z.string()).optional(),equipment:z.array(z.string()),minutes:count,difficulty:z.string(),minMinutes:count.optional(),exact:z.boolean().optional()}),
 members:count.min(10),zeroResults:count.min(10).nullable(),lowResults:count.min(10).nullable(),averageSupply:count,repeatUnmetMembers:grouped.optional(),
}).refine(x=>(x.zeroResults??0)<=x.members&&(x.lowResults??0)<=x.members&&(x.repeatUnmetMembers??0)<=(x.zeroResults??0),"Inconsistent demand counts")).max(30)}).refine(x=>x.sufficient||x.rows.length===0,"Suppressed cohort must be empty");
