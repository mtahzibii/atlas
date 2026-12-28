import type { StepDefinition } from "../workflow/policy";
import { canRole, selectedReviewer } from "../workflow/policy";

export type PartsActor = { id?:string; roleCodes:string[]; permissions:readonly string[] };
export const partsRun = {
  orderBy:{cycle:"desc"},take:1,
  select:{steps:{where:{key:"PARTS"},select:{id:true,position:true,definition:true,status:true,completionMode:true,performedById:true}}}
} as const;

export function partsAccess(actor:PartsActor, definition?:StepDefinition) {
  const has=(p:string)=>actor.permissions.includes(p);
  const review=definition?.approverRoles.length
    ? selectedReviewer(actor.id??"",actor.roleCodes,definition) && canRole(actor.roleCodes,definition.approverRoles) && (has("workflow.approve") || has("parts.approve"))
    : has("parts.approve");
  return {review, direct:review && actor.roleCodes.includes("MANAGER")};
}
