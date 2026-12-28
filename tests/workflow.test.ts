import { describe, expect, it } from "vitest";
import { assertMutableUnit, assertReview, assertTransition, canRole, canFinishRun, canReviewStep, isOrderReceipt, chooseTemplate, completed, defaultSteps, definitionsSchema, dependenciesReady, templateSchema } from "../src/modules/workflow/policy";
const copy = () => structuredClone(defaultSteps);
describe("M6 template graph", () => {
  it("prioritizes model scope over a newer family/default template", () => { const templates = [{ id: "default", scopeKey: "DEFAULT", version: 10 }, { id: "family", scopeKey: "FAMILY:SAB-HB", version: 5 }, { id: "model", scopeKey: "MODEL:one", version: 1 }]; expect(chooseTemplate(templates, ["MODEL:one", "FAMILY:SAB-HB", "DEFAULT"])?.id).toBe("model"); expect(chooseTemplate(templates, ["MODEL:two", "FAMILY:SAB-HB", "DEFAULT"])?.id).toBe("family"); });
  it("selects the newest scoped version and rejects explicit unrelated templates", () => { const templates = [{ id: "old", scopeKey: "DEFAULT", version: 1 }, { id: "new", scopeKey: "DEFAULT", version: 2 }, { id: "other", scopeKey: "MODEL:other", version: 3 }]; expect(chooseTemplate(templates, ["DEFAULT"])?.id).toBe("new"); expect(chooseTemplate(templates, ["DEFAULT"], "old")?.id).toBe("old"); expect(chooseTemplate(templates, ["DEFAULT"], "other")).toBeUndefined(); });
  it("validates the nine default stages and parallel documentation branch", () => { expect(definitionsSchema.parse(copy())).toHaveLength(9); expect(defaultSteps.find(s => s.key === "DOCUMENTS")!.dependencies).toEqual(["PARTS"]); });
  it("requires unique keys and backwards-only dependencies", () => { const steps = copy(); steps[2].dependencies = ["FINAL"]; expect(definitionsSchema.safeParse(steps).success).toBe(false); steps[2].dependencies = ["HW_INSTALL"]; expect(definitionsSchema.safeParse(steps).success).toBe(false); steps[2].key = "PARTS"; expect(definitionsSchema.safeParse(steps).success).toBe(false); });
  it("allows custom workflows and editable base stages", () => {
    expect(definitionsSchema.safeParse([]).success).toBe(false);
    expect(definitionsSchema.parse([{...copy()[0],key:"CUSTOM_A",fileRequired:false}])).toHaveLength(1);
    expect(definitionsSchema.parse(copy().reverse().map(s=>({...s,required:false,dependencies:[],fileRequired:false})))).toHaveLength(9);
  });
  it("closes on required work without a designated final step and keeps pending work open", () => {
    const done = {required:true,status:"APPROVED"}, optional = {required:false,status:"NOT_STARTED"};
    expect(canFinishRun([done])).toBe(true);
    expect(canFinishRun([done,optional])).toBe(true);
    expect(canFinishRun([done,{...optional,status:"IN_PROGRESS"}])).toBe(false);
    expect(canFinishRun([done,{...optional,required:true}])).toBe(false);
    expect(canFinishRun([optional])).toBe(false);
    expect(canFinishRun([{...optional,status:"APPROVED"}])).toBe(true);
  });
  it("requires actors and reviewers in every stage", () => { const steps = copy(); steps[3].approverRoles = []; expect(definitionsSchema.safeParse(steps).success).toBe(false); });
  it("accepts model/family scopes and rejects unknown families or undocumented publications", () => { const body = { scopeKey: "FAMILY:SAB-HB", expectedLatestVersion: 0, reason: "new template", steps: copy() }; expect(templateSchema.safeParse(body).success).toBe(true); expect(templateSchema.safeParse({ ...body, scopeKey: "FAMILY:UNKNOWN" }).success).toBe(false); expect(templateSchema.safeParse({ ...body, reason: "" }).success).toBe(false); });
});
describe("M6 execution and approval rules", () => {
  it("blocks dependent stages while permitting the parallel documents stage after parts", () => { const steps = defaultSteps.map(s => ({ key: s.key, status: ["ORDER", "PARTS"].includes(s.key) ? "APPROVED" : "NOT_STARTED" })); expect(dependenciesReady(defaultSteps[2], steps)).toBe(true); expect(dependenciesReady(defaultSteps[7], steps)).toBe(true); expect(dependenciesReady(defaultSteps[8], steps)).toBe(false); });
  it("counts only approved or explicitly skipped dependencies as complete", () => { expect(completed("FAILED")).toBe(false); expect(completed("PENDING_APPROVAL")).toBe(false); expect(completed("SKIPPED")).toBe(true); expect(completed("APPROVED")).toBe(true); });
  it("never allows self review or an approval with no performer", () => { expect(() => assertReview("admin", "admin")).toThrow(); expect(() => assertReview(null, "manager")).toThrow(); expect(() => assertReview("hardware", "manager")).not.toThrow(); });
  it("limits automatic receipt to first order steps without additional inputs",()=>{
    const order=defaultSteps[0];
    expect(isOrderReceipt(order,0)).toBe(true);
    expect(isOrderReceipt(order,1)).toBe(false);
    expect(isOrderReceipt({...order,notesRequired:true},0)).toBe(false);
    expect(isOrderReceipt({...order,checklistCode:"HW_CHECK"},0)).toBe(false);
    expect(isOrderReceipt(defaultSteps[2],0)).toBe(false);
  });
  it("requires a different approver with both role and permission",()=>{
    const step={performedById:"operator"},def={...defaultSteps[0],approverRoles:["MANAGER"]};
    expect(canReviewStep("manager",["MANAGER"],true,step,def)).toBe(true);
    expect(canReviewStep("operator",["MANAGER"],true,step,def)).toBe(false);
    expect(canReviewStep("manager",["MANAGER"],false,step,def)).toBe(false);
    expect(canReviewStep("other",["PRODUCTION"],true,step,def)).toBe(false);
  });
  it("permits only the configured role list", () => { expect(canRole(["SOFTWARE"], defaultSteps[0].executorRoles)).toBe(false); expect(canRole(["PRODUCTION", "HARDWARE"], defaultSteps[0].executorRoles)).toBe(true); });
  it("allows a failed attempt to restart while freezing terminal steps", () => { expect(() => assertTransition("FAILED", "START")).not.toThrow(); for (const state of ["APPROVED", "SKIPPED"]) for (const action of ["START", "SAVE", "APPROVE", "SUBMIT", "SKIP"]) expect(() => assertTransition(state, action)).toThrow(); });
  it("requires submission before approval and execution before submission", () => { expect(() => assertTransition("IN_PROGRESS", "APPROVE")).toThrow(); expect(() => assertTransition("NOT_STARTED", "SUBMIT")).toThrow(); expect(() => assertTransition("PENDING_APPROVAL", "APPROVE")).not.toThrow(); });
  it("allows a manager to recover an unfinished stage without editing approved history", () => { expect(() => assertTransition("IN_PROGRESS", "RESET")).not.toThrow(); expect(() => assertTransition("PENDING_APPROVAL", "RESET")).not.toThrow(); expect(() => assertTransition("APPROVED", "RESET")).not.toThrow(); });
  it("freezes workflows on stopped and delivered units, permitting returned-device rework", () => { for (const status of ["PAUSED", "CANCELLED", "WAREHOUSE", "DELIVERED"]) expect(() => assertMutableUnit(status)).toThrow(); expect(() => assertMutableUnit("RETURNED")).not.toThrow(); });
});
