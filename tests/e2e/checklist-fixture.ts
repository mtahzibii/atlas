import { expect, type APIRequestContext } from "@playwright/test";
import { sectionsSchema, initialAnswers } from "../../src/modules/checklists/policy";
export async function fillChecklist(request: APIRequestContext, unitId: string, key: string) {
  const workflow = await (await request.get(`/api/workflow/units/${unitId}`)).json(), step = workflow.runs[0].steps.find((s: { key: string }) => s.key === key);
  if (!step.checklistBinding) return false;
  const data = await (await request.get(`/api/checklists/steps/${step.id}`)).json(), instance = data.binding.instances.find((i: { attempt: number }) => i.attempt === step.attempt), sections = sectionsSchema.parse(data.binding.template.sections);
  const answers = initialAnswers(sections, instance.context.facts).map(a => { const item = sections.flatMap(s => s.items).find(i => i.id === a.itemId)!; return a.automatic ? a : { ...a, state: "DONE", value: item.kind === "VALUE" ? item.valueType === "IP" ? "192.0.2.10" : item.valueType === "NUMBER" ? "1" : "QA-value" : "" }; });
  const r = await request.post(`/api/checklists/instances/${instance.id}`, { data: { expectedRevision: instance.revision, expectedStepRevision: data.stepRevision, expectedUnitRevision: data.unitRevision, answers, reason: "تکمیل چک‌لیست در دیتابیس جداگانه تست" } }); expect(r.status(), await r.text()).toBe(200); return true;
}
