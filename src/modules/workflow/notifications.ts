import { z } from "zod";
import {partsRun,partsAccess} from "@/modules/assembly/review-policy";
import { getDb } from "@/lib/db";
import { requireActor } from "@/modules/auth/service";
import { canReviewStep, type StepDefinition } from "./policy";
import { approvalInbox } from "./service";

export type Message = {
  id:string; unitId?:string; messageId:string; dismissed?:boolean; title:string; by:string; productionId:number; date:Date;
  status:string; reason:string; revision?:number; stepRevision?:number; stale?:boolean; reply?:boolean;
};

export async function notificationHistory(preview=false, includeDismissedPending=false) {
  const actor = await requireActor();
  const db = getDb();
  const dismissed=new Set((await db.inboxDismissal.findMany({
    where:{userId:actor.id},select:{messageId:true}
  })).map(item=>item.messageId));
  const exclude=preview && dismissed.size ? {id:{notIn:[...dismissed]}} : {};
  const reviews = actor.permissions.includes("workflow.approve");
  const parts = reviews || actor.permissions.includes("parts.approve");
  const [pending, events, changes] = await Promise.all([
    approvalInbox(),
    db.workflowEvent.findMany({
      where:{
        ...exclude, step:{run:{unit:{deletedAt:null}}},
        OR:[
          ...(!preview && reviews ? [{action:"SUBMIT",createdById:{not:actor.id}}] : []),
          {action:{in:["APPROVE","REJECT","RESET"]},before:{path:["performedById"],equals:actor.id},createdById:{not:actor.id}}
        ]
      },
      orderBy:{createdAt:"desc"},...(preview?{take:6}:{}),
      select:{
        id:true, createdAt:true, action:true, reason:true, after:true, createdById:true, createdBy:{select:{displayName:true}},
        step:{select:{id:true,definition:true,run:{select:{unit:{select:{identifierSequence:true}}}}}}
      }
    }),
    db.unitPartsChange.findMany({
      where:{...exclude,unit:{deletedAt:null},...(preview ? {requestedById:actor.id,decidedAt:{not:null},decidedById:{not:actor.id}} : parts ? {} : {requestedById:actor.id})},
      orderBy:{decidedAt:"desc"},...(preview?{take:5}:{}),
      select:{
        id:true,unitId:true,status:true,requestedById:true,decidedById:true,createdAt:true,decidedAt:true,
        reason:true,decisionNote:true,requestedBy:{select:{displayName:true}},decidedBy:{select:{displayName:true}},
        unit:{select:{identifierSequence:true,workflows:partsRun}}
      }
    })
  ]);
  const messages:Message[] = pending.map(item=>({...item,status:"در انتظار بررسی"}));
  const open = new Set(pending.map(item=>item.id));
  const latest = new Set<string>();
  for (const event of events.sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime())) {
    const {step} = event;
    const unit = step.run.unit;
    const definition = step.definition as unknown as StepDefinition;
    const request = event.action==="SUBMIT";
    if (request) {
      if (!canReviewStep(actor.id,actor.roleCodes,reviews,{performedById:event.createdById},definition)) continue;
      if (open.has(step.id) && !latest.has(step.id)) {
        latest.add(step.id);
        continue;
      }
    }
    // A parts decision can also advance or reset the stage in the same transaction.
    // The parts message owns that reply, even after the user dismisses it.
    const linkedRequest=(event.after as {requestId?:string}|null)?.requestId;
    if((linkedRequest && (event.action==="APPROVE" || event.action==="RESET")) ||
       (event.action==="APPROVE" && event.reason==="تأیید همراه با تغییر قطعات") ||
       (event.action==="RESET" && event.reason==="رد درخواست تغییر قطعات"))continue;
    messages.push({
      id:event.id,messageId:event.id,title:definition.title,by:event.createdBy.displayName,productionId:unit.identifierSequence,
      date:event.createdAt,reply:!request,
      status:request ? "درخواست پیشین" : event.action==="APPROVE" ? "تأیید شد" : "بازگشت برای اصلاح",
      reason:request || ["بررسی و تأیید مرحله","تأیید مرحله"].includes(event.reason) ? "" : event.reason
    });
  }
  for (const change of changes) {
    const own = change.requestedById===actor.id;
    if (!own && !partsAccess(actor,change.unit.workflows[0]?.steps[0]?.definition as unknown as StepDefinition|undefined).review)continue;
    if (open.has(change.id) || change.decidedById===change.requestedById || (own && !change.decidedAt)) continue;
    messages.push({
      id:change.id,messageId:change.id,title:"تغییر لیست قطعات",productionId:change.unit.identifierSequence,
      date:own ? change.decidedAt! : change.createdAt,
      by:own ? change.decidedBy?.displayName??"—" : change.requestedBy.displayName,
      reason:own ? change.decisionNote==="تأیید تغییر قطعات"?"":change.decisionNote??"" : change.reason,
      status:change.status==="APPROVED" ? "تأیید شد" : change.status==="REJECTED" ? "رد شد" : "درخواست پیشین",
      reply:own
    });
  }
  messages.sort((a,b)=>Number(b.revision!==undefined)-Number(a.revision!==undefined)||b.date.getTime()-a.date.getTime());
  const visible=messages.filter(m=>!dismissed.has(m.messageId) || (includeDismissedPending && m.revision!==undefined));
  if(includeDismissedPending)for(const m of visible)if(dismissed.has(m.messageId))m.dismissed=true;
  return preview ? visible.slice(0,visible.filter(m=>m.revision!==undefined).length+5) : visible;
}

export async function dismissMessages(input:unknown) {
  const {ids}=z.object({ids:z.array(z.string().uuid()).min(1).max(100)}).parse(input);
  const actor=await requireActor();
  const inbox=await notificationHistory();
  const wanted=new Set(ids);
  const data=inbox.filter(item=>wanted.has(item.messageId)).map(item=>({
    userId:actor.id,messageId:item.messageId
  }));
  if(!data.length)return {count:0};
  return getDb().inboxDismissal.createMany({data,skipDuplicates:true});
}
