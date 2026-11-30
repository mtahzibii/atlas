import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { applicability, assertAnswers, initialAnswers, itemSchema, sectionsSchema, type Facts } from "../src/modules/checklists/policy";
import { digest } from "../src/modules/checklists/core";
import { documentStatus } from "../src/modules/checklists/view";
const facts: Facts = { family: "SAB-HB", productModelId: randomUUID(), chassisBrand: "SuperMicro", controllerModels: ["MegaRAID 9560-16i"], partModelIds: [] };
const item = itemSchema.parse({ id: "check", text: "بررسی صحت نصب", kind: "CHECK" });
describe("M7 conditional checklists", () => {
  it("allows saving partial work but requires even optional applicable items for completion", () => {
    const optional = itemSchema.parse({...item,id:"optional",required:false});
    const sections = [{id:"s",title:"بخش",items:[item,optional]}];
    const answers = [{itemId:item.id,state:"DONE" as const,value:"",note:""}];
    expect(()=>assertAnswers(sections,facts,answers)).not.toThrow();
    expect(()=>assertAnswers(sections,facts,answers,true)).toThrow();
    expect(()=>assertAnswers(sections,facts,[...answers,{...answers[0],itemId:optional.id}],true)).not.toThrow();
  });
  it("allows saving a failed answer but prevents completing its checklist", () => {
    const sections = [{ id: "s", title: "بخش", items: [item] }];
    const answer = { itemId: item.id, state: "FAILED" as const, value: "", note: "نیازمند اصلاح" };
    expect(() => assertAnswers(sections, facts, [answer])).not.toThrow();
    expect(() => assertAnswers(sections, facts, [answer], true)).toThrow();
  });
  it("labels direct completion and independent approval from each immutable document", () => {
    expect(documentStatus({ documentVersion: 1, completionMode: "DIRECT", approver: null })).toBe("ثبت‌شده توسط انجام‌دهنده");
    expect(documentStatus({ documentVersion: 2, completionMode: "DIRECT", approver: null })).toBe("ثبت‌شده توسط انجام‌دهنده");
    expect(documentStatus({ documentVersion: 2, approver: { id: "reviewer" } })).toBe("تأییدشده");
    expect(documentStatus({ documentVersion: 1, approver: null })).toBe("فاقد تأیید نهایی");
    for (const invalid of [null, [], {}, { approver: {} }]) expect(documentStatus(invalid)).toBe("فاقد تأیید نهایی");
  });
  it("imports all five supplied company forms without fabricating ATP provenance", () => { const templates = JSON.parse(readFileSync("resources/checklists/templates.json", "utf8")); expect(templates.slice(0, 5).map((t: { sections: unknown }) => sectionsSchema.parse(t.sections).flatMap(s => s.items).length)).toEqual([27, 30, 12, 16, 41]); expect(templates[5].isSample).toBe(true); expect(templates[5].code).toBe("ATP_SAMPLE"); });
  it("automatically marks known incompatible chassis items NA", () => { const conditional = itemSchema.parse({ ...item, condition: { chassisBrands: ["Chenbro"] } }); expect(applicability(conditional, facts)).toBe("NA"); expect(initialAnswers([{ id: "s", title: "بخش", items: [conditional] }], facts)[0]).toMatchObject({ state: "NA", automatic: true }); });
  it("keeps unknown hardware conditions open for explicit human review", () => { const conditional = itemSchema.parse({ ...item, condition: { controllerModels: ["9560"] } }); expect(applicability(conditional, facts)).toBe("APPLIES"); expect(applicability(conditional, { ...facts, controllerModels: [] })).toBe("UNKNOWN"); expect(applicability(conditional, { ...facts, controllerModels: ["9361"] })).toBe("NA"); });
  it("requires every applicable item and accepts reviewed NA on completion", () => { const sections = [{ id: "s", title: "بخش", items: [item] }]; expect(() => assertAnswers(sections, facts, [], true)).toThrow(); expect(() => assertAnswers(sections, facts, [{ itemId: item.id, state: "NA", note: "", value: "" }], true)).not.toThrow(); expect(() => assertAnswers(sections, facts, [{ itemId: item.id, state: "NA", note: "در این شاسی وجود ندارد", value: "" }], true)).not.toThrow(); });
  it("rejects invalid typed values and duplicate/forged answers", () => { const value = itemSchema.parse({ ...item, kind: "VALUE", valueType: "IP" }), sections = [{ id: "s", title: "بخش", items: [value] }], answer = { itemId: value.id, state: "DONE" as const, value: "invalid", note: "" }; expect(() => assertAnswers(sections, facts, [answer], true)).toThrow(); expect(() => assertAnswers(sections, facts, [{ ...answer, value: "192.0.2.1" }], true)).not.toThrow(); expect(() => assertAnswers(sections, facts, [{ ...answer, itemId: "fake" }])).toThrow(); expect(() => assertAnswers(sections, facts, [{ ...answer, value: "192.0.2.1" }, { ...answer, value: "192.0.2.1" }])).toThrow(); });
  it("treats guidance as read-only and requires an actionable template", () => { const note = itemSchema.parse({ ...item, kind: "NOTE" }); expect(sectionsSchema.safeParse([{ id: "s", title: "بخش", items: [note] }]).success).toBe(false); expect(() => assertAnswers([{ id: "s", title: "بخش", items: [note, itemSchema.parse({ ...item, id: "other" })] }], facts, [{ itemId: note.id, state: "DONE", value: "", note: "" }])).toThrow(); });
  it("hashes document content canonically despite PostgreSQL JSONB key order", () => { expect(digest({ name: "HPDS", nested: { b: 2, a: 1 }, answers: [true, false] })).toBe(digest({ answers: [true, false], nested: { a: 1, b: 2 }, name: "HPDS" })); expect(digest({ a: [1, 2] })).not.toBe(digest({ a: [2, 1] })); });
});
