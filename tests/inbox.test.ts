import {expect,it,vi} from "vitest";
import {getDb} from "@/lib/db";
import {accountAccess} from "@/modules/auth/access";
import {dismissMessages,notificationHistory} from "@/modules/workflow/notifications";

let actor={id:"sender",permissions:[] as string[],roleCodes:[] as string[]};
vi.mock("@/modules/auth/service",()=>({requireActor:async()=>actor}));

it("delivers replies to senders without approval privileges",async()=>{
  const db=getDb(),date=new Date();
  vi.spyOn(db.inboxDismissal,"findMany").mockResolvedValue([]);
  const events=vi.spyOn(db.workflowEvent,"findMany").mockResolvedValue([{
    id:"event",createdAt:date,action:"APPROVE",reason:"مرحله درست است",createdBy:{displayName:"مدیر"},
    step:{id:"stage",definition:{title:"کنترل"},run:{unit:{identifierSequence:600}}}
  },{
    id:"linked-reset",createdAt:date,action:"RESET",reason:"اصلاح سریال",after:{requestId:"change"},createdBy:{displayName:"مدیر"},
    step:{id:"parts",definition:{title:"قطعات"},run:{unit:{identifierSequence:600}}}
  },{
    id:"linked-approval",createdAt:date,action:"APPROVE",reason:"توضیح مدیر",after:{requestId:"already-dismissed"},createdBy:{displayName:"مدیر"},
    step:{id:"parts",definition:{title:"قطعات"},run:{unit:{identifierSequence:600}}}
  }] as never);
  const changes=vi.spyOn(db.unitPartsChange,"findMany").mockResolvedValue([{
    id:"change",status:"REJECTED",requestedById:"sender",decidedById:"manager",decidedAt:date,decisionNote:"اصلاح سریال",
    decidedBy:{displayName:"مدیر"},unit:{identifierSequence:600,workflows:[]}
  }] as never);
  try {
    const list=await notificationHistory(true);
    expect(list.map(m=>m.reason)).toEqual(["مرحله درست است","اصلاح سریال"]);
    expect(list.every(m=>m.reply && m.revision===undefined && !("href" in m))).toBe(true);
    expect(changes).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({requestedById:"sender"})}));
    expect(events).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({OR:[expect.objectContaining({before:{path:["performedById"],equals:"sender"}})]})}));
  } finally {vi.restoreAllMocks();}
});

it.skipIf(process.env.ATLAS_READ_INBOX!=="1")("loads previews and inbox pages for active accounts",async()=>{
  const db=getDb();
  const users=await db.user.findMany({where:{active:true},include:{roles:{include:{role:true}}},take:15});
  expect(users.length).toBeGreaterThan(0);
  for(const user of users){
    actor={id:user.id,...accountAccess(user)};
    const preview=await notificationHistory(true);
    const messages=await notificationHistory();
    expect(preview.every(m=>messages.some(item=>item.id===m.id))).toBe(true);
    expect(messages.every(m=>!m.reply || m.revision===undefined)).toBe(true);
  }
},30000);

it("dismisses only the current user's messages and keeps pending work accessible",async()=>{
  const db=getDb(),requested=crypto.randomUUID(),reply=crypto.randomUUID(),other=crypto.randomUUID();
  actor={id:"sender",permissions:["parts.approve"],roleCodes:["MANAGER"]};
  const removed=vi.spyOn(db.inboxDismissal,"findMany").mockResolvedValue([]);
  const save=vi.spyOn(db.inboxDismissal,"createMany").mockResolvedValue({count:2});
  vi.spyOn(db.workflowEvent,"findMany").mockResolvedValue([]);
  vi.spyOn(db.unitPartsChange,"groupBy").mockResolvedValue([] as never);
  const unit={identifierSequence:600,revision:1,workflows:[]};
  const pending={id:requested,unit,requestedById:"another",requestedBy:{displayName:"sender"},reason:"test",createdAt:new Date(),status:"PENDING",baseVersion:0};
  vi.spyOn(db.unitPartsChange,"findMany").mockImplementation(args=>(
    args?.where?.status==="PENDING"?[pending]:[pending,{...pending,id:reply,status:"APPROVED",requestedById:"sender",decidedById:"manager",decidedAt:new Date()}]
  ) as never);
  try{
    await dismissMessages({ids:[requested,reply,other],userId:"another"});
    expect(save).toHaveBeenCalledWith({data:[{messageId:requested,userId:"sender"},{messageId:reply,userId:"sender"}],skipDuplicates:true});
    removed.mockResolvedValue([{messageId:requested},{messageId:reply}] as never);
    expect(await notificationHistory()).toEqual([]);
    expect(await notificationHistory(true)).toEqual([]);
    expect(await notificationHistory(false,true)).toMatchObject([{messageId:requested,dismissed:true,revision:1}]);
    expect(removed).toHaveBeenCalledWith(expect.objectContaining({where:{userId:"sender"}}));
  }finally{vi.restoreAllMocks();}
});
