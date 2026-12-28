import {it,expect,vi} from "vitest";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ImportedLom} from "@/modules/production/imported-lom";
import {suggestedNode,isSanGold,partNumberText} from "@/modules/assembly/nodes";
import {entrySchema} from "@/modules/assembly/policy";

it("suggests paired slots only for new equipment and retains the chosen node",()=>{
  expect(isSanGold({partNumber:"SGA-A351"})).toBe(true);
  expect(isSanGold({family:"SANGold"})).toBe(true);
  expect(isSanGold({family:"SAB-HB"})).toBe(false);
  expect([0,1,2,3].map(i=>suggestedNode(4,i))).toEqual(["A","B","A","B"]);
  expect(suggestedNode(1,0)).toBe("shared");
  expect(entrySchema.shape.node.parse("B")).toBe("B");
  for(const pn of ["","  ","ندارد","*",null])expect(partNumberText(pn)).toBe("—");
});
vi.mock("@/modules/auth/service",()=>({requireActor:async()=>({roleCodes:[],permissions:[]})}));
it.runIf(process.env.ATLAS_HISTORY_TEST==="1")("renders historical node labels using the actual spreadsheet positions",async()=>{
  const {getDb}=await import("@/lib/db");
  const {unitDetail}=await import("@/modules/production/service");
  const unit=await getDb().productionUnit.findFirstOrThrow({where:{identifierSequence:589}});
  const detail=await unitDetail(unit.id);
  expect(detail.notes).not.toContain("ردیف · نام کالا");
  const props={rows:detail.bomVersion.rows,locations:detail.legacyLocations,dual:true} as unknown as Parameters<typeof ImportedLom>[0];
  const html=renderToStaticMarkup(createElement(ImportedLom,props));
  expect(html).toContain("Node A");
  expect(html).toContain("Node B");
  expect(html).toContain("مشترک");
  expect(props.locations?.["11"]).toEqual(["A","B"]);
  expect(props.locations?.["7"]).toEqual(["shared","shared"]);
},30000);

import {splitNodePlan,remapDrafts} from "@/modules/assembly/node-plan";
import {planSchema,type PlanRow} from "@/modules/assembly/policy";

it("keeps a separate approved quantity and matching drafts for each node",()=>{
  const base={key:"bom-4",categoryId:"e623406d-8258-493f-89b7-b5076921f575",partModelId:null,variable:true,quantity:8,optional:false} as PlanRow;
  const {rows,origins}=splitNodePlan([base],new Set());
  expect(rows.map(r=>[r.node,r.quantity])).toEqual([["A",4],["B",4]]);
  rows[0].quantity=6;
  const approved=planSchema.parse({rows,expectedRevision:2,reason:"edit A",approve:true});
  expect(approved.rows.map(r=>[r.node,r.quantity])).toEqual([["A",6],["B",4]]);
  const drafts=remapDrafts({"bom-4:7":"B4","bom-4:6":"A4","bom-4:5":"B3"},approved.rows,origins);
  expect(drafts).toEqual({[rows[1].key+":3"]:"B4","bom-4:3":"A4",[rows[1].key+":2"]:"B3"});
  expect(splitNodePlan(rows,new Set()).rows).toEqual(rows);
  expect(splitNodePlan([base],new Set(["bom-4"])).rows).toEqual([base]);
});
