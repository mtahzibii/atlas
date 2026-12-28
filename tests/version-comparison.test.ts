import {it,expect} from "vitest";
import {compareComponents,comparisonValues} from "@/modules/catalog/version-comparison";
import type {BomSnapshotRow} from "@/modules/catalog/schemas";

function part(id:string,quantity:number,categoryName="RAM"):BomSnapshotRow{
  return {categoryId:categoryName,categoryName,partName:id,partModelId:id,partNumber:id,quantity,notes:"",
    variable:false,optional:false,alternativeIds:[],alternatives:[],serialPolicy:"REQUIRED",requiresTest:false};
}
it("matches reordered duplicates before reporting quantity changes",()=>{
  const results=compareComponents([part("A",1),part("A",4),part("B",2)],[part("B",2),part("A",4),part("A",8)]);
  expect(results.map(r=>r.change)).toEqual(["quantity","same","same"]);
  expect(comparisonValues(results[0])[4]).toBe(8);
});
it("distinguishes model changes from quantity and keeps absent and zero distinct",()=>{
  const results=compareComponents([part("A",2),part("X",1,"CPU"),part("K",1,"GPU")],[part("B",2),part("Y",2,"CPU"),part("Z",0,"FC")]);
  expect(results.map(r=>r.change)).toEqual(["model","both","removed","added"]);
  expect(comparisonValues(results[3]).slice(2,5)).toEqual(["—","Z · Z",0]);
});
it("does not invent replacement pairs for unrelated groups",()=>{
  const results=compareComponents([part("A",1),part("B",2)],[part("C",1),part("D",2)]);
  expect(results.map(r=>r.change)).toEqual(["removed","removed","added","added"]);
});
