import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { actionSchema, createOrderSchema, identifierConfigSchema, identifierDefaults, jalaliYear, orderSchema, orderStatus, purposeNeedsCustomer, transition, unitEditSchema, daeIdentifier, unitIdentifier } from "../src/modules/production/policy";
describe("UNIT-02: shared annual unit identifiers", () => {
  it("preserves the independent DAE sequence and the full DPE identifier at issuance", () => {
    const parent = unitIdentifier({family:"SAB-HB",partNumber:"PBH-B050"},1405,13);
    const children = [14,15].map(sequence => daeIdentifier(unitIdentifier({family:"Enclosure",partNumber:"EN-4U"},1405,sequence),parent));
    expect(children).toEqual(["EN-4U-05-00014_DPE_HB-PBH-B050-05-00013","EN-4U-05-00015_DPE_HB-PBH-B050-05-00013"]);
  });
  it("keeps old numbering settings valid and requires an explicit WipeClone code", () => {
    const { WipeClone: _, ...oldCodes } = identifierDefaults.familyCodes;
    const config = identifierConfigSchema.parse({ ...identifierDefaults, familyCodes: oldCodes });
    expect(config.familyCodes.WipeClone).toBe("");
    expect(() => unitIdentifier({ family: "WipeClone", partNumber: "QA-MODEL" }, 1405, 1, config)).toThrow(/کد شناسه/);
    expect(identifierConfigSchema.safeParse({ ...config, familyCodes: { ...config.familyCodes, WipeClone: "HB" } }).success).toBe(false);
    expect(unitIdentifier({ family: "WipeClone", partNumber: "QA-MODEL" }, 1405, 1, { ...config, familyCodes: { ...config.familyCodes, WipeClone: "QA" } })).toBe("QA-MODEL-05-00001");
  });
  it("uses family, full product code, Jalali year and zero-padded sequence", () => {
    expect(unitIdentifier({ family: "SAB-HB", partNumber: "PBH-050" }, 1405, 598)).toBe("HB-PBH-050-05-00598");
    expect(unitIdentifier({ family: "SAB-HB", partNumber: "PBH-A150" }, 1405, 123)).toBe("HB-PBH-A150-05-00123");
    expect(unitIdentifier({ family: "Enclosure", partNumber: "PE-4U3536A" }, 1405, 124)).toBe("EN-PE-4U3536A-05-00124");
    expect(unitIdentifier({ family: "SAB-AF", partNumber: "PBA-A080" }, 1406, 1)).toBe("AF-PBA-A080-06-00001");
  });
  it("uses the Tehran new year boundary", () => {
    const date = new Date("2026-03-20T21:00:00Z");
    const displayed = Number(new Intl.DateTimeFormat("en-US-u-ca-persian", { timeZone: "Asia/Tehran", year: "numeric" }).formatToParts(date).find(p => p.type === "year")!.value);
    expect(jalaliYear(date)).toBe(displayed);
    expect(jalaliYear(new Date("2026-11-26T00:00:00Z"))).toBe(1405);
  });
  it("rejects invalid family/model, exhausted counters and duplicate family codes", () => {
    expect(() => unitIdentifier({ family: "Unknown", partNumber: "PN-A1" }, 1405, 1)).toThrow();
    expect(() => unitIdentifier({ family: "SAB-HB", partNumber: "نام فارسی" }, 1405, 1)).toThrow();
    expect(() => unitIdentifier({ family: "SAB-HB", partNumber: "PBH-A150" }, 1405, 100000)).toThrow();
    expect(identifierConfigSchema.safeParse({ ...identifierDefaults, familyCodes: { ...identifierDefaults.familyCodes, "SAB-AF": "HB" } }).success).toBe(false);
    expect(identifierConfigSchema.safeParse({ ...identifierDefaults, template: "{family}-{model}-{sequence}" }).success).toBe(false);
    expect(identifierConfigSchema.safeParse({ ...identifierDefaults, template: "{family}-{model}-{year}-{sequence}-{sequence}" }).success).toBe(false);
    expect(unitIdentifier({ family: "SAB-HB", partNumber: "PBH-A150" }, 1405, 100000, { ...identifierDefaults, sequenceWidth: 6 })).toBe("HB-PBH-A150-05-100000");
  });
});
describe("ORD-01/03: orders and confirmation", () => {
  it("shows customers for customer orders, temporary orders and customer tests only among default purposes", () => {
    for (const code of ["CUSTOMER_ORDER", "TEMPORARY_ORDER", "CUSTOMER_TEST"]) expect(purposeNeedsCustomer({ code, requiresCustomer: false })).toBe(true);
    for (const code of ["PREPRODUCTION", "EXHIBITION"]) expect(purposeNeedsCustomer({ code, requiresCustomer: true })).toBe(false);
    expect(purposeNeedsCustomer(undefined)).toBe(false);
  });
  const draft = () => ({ number: "  order-001  ", customerId: randomUUID(), purposeId: randomUUID(), dueAt: "۱۴۰۵/۰۹/۰۵", lines: [{ productModelId: randomUUID(), bomVersionId: randomUUID(), quantity: 2 }] });
  it("normalizes the number, validates Jalali due dates and keeps line references", () => {
    const data = orderSchema.parse(draft()); expect(data.number).toBe("ORDER-001");
    expect(data.dueAt).toEqual(new Date("2026-11-26T00:00:00Z")); expect(data.lines[0].parentLineIndex).toBeNull();
    expect(orderSchema.safeParse({ ...draft(), dueAt: "۱۴۰۵/۱۳/۰۱" }).success).toBe(false);
  });
  it("bounds quantities and requires explicit identifier confirmation", () => {
    expect(orderSchema.safeParse({ ...draft(), lines: [{ ...draft().lines[0], quantity: 0 }] }).success).toBe(false);
    expect(orderSchema.safeParse({ ...draft(), lines: [{ ...draft().lines[0], quantity: 100 }, { ...draft().lines[0], quantity: 1 }] }).success).toBe(false);
    expect(createOrderSchema.safeParse({ order: draft(), expectedIdentifiers: ["HB-PBH-A150-05-00001"], confirmIdentifiers: false }).success).toBe(false);
    expect(orderSchema.safeParse({ ...draft(), lines: [{ ...draft().lines[0], parentUnitId: randomUUID(), parentLineIndex: 0 }] }).success).toBe(false);
  });
});
describe("ORD-05/06 and UNIT states", () => {
  it("keeps an order with no currently allocated devices in waiting state", () => {
    expect(orderStatus([])).toBe("WAITING");
  });
  it("accepts transfer and non-customer allocation actions", () => {
    const common = {expectedRevision:0,reason:"تخصیص جدید"};
    expect(actionSchema.parse({...common,action:"TRANSFER",customerId:randomUUID(),targetOrderId:randomUUID()}).action).toBe("TRANSFER");
    expect(actionSchema.parse({...common,action:"ALLOCATE",purposeId:randomUUID()}).action).toBe("ALLOCATE");
  });
  it.each([
    [["WAITING", "WAITING"], "WAITING"], [["WAITING", "IN_PRODUCTION"], "IN_PRODUCTION"], [["PAUSED", "WAITING"], "PAUSED"], [["PAUSED", "IN_PRODUCTION"], "IN_PRODUCTION"], [["CANCELLED", "CANCELLED"], "CANCELLED"], [["CANCELLED", "WAREHOUSE", "DELIVERED"], "COMPLETED"], [["DELIVERED", "RETURNED"], "IN_PRODUCTION"],
  ])("derives order state for %j", (states, expected) => { expect(orderStatus(states)).toBe(expected); });
  it("preserves paused state and restricts delivery and return", () => {
    expect(transition("WAITING", "START", null)).toBe("IN_PRODUCTION");
    expect(transition("PAUSED", "RESUME", "WAITING")).toBe("WAITING");
    expect(transition("PAUSED", "RESUME", "IN_PRODUCTION")).toBe("IN_PRODUCTION");
    expect(transition("WAREHOUSE", "DELIVER", null)).toBe("DELIVERED");
    expect(transition("DELIVERED", "RETURN", null)).toBe("RETURNED"); expect(transition("DELIVERED","CANCEL",null)).toBe("CANCELLED");expect(transition("WAREHOUSE","CANCEL",null)).toBe("CANCELLED");
    for (const [state, action] of [["WAITING", "DELIVER"], ["WAITING", "RETURN"], ["CANCELLED", "RESUME"], ["WAREHOUSE", "START"]]) expect(() => transition(state, action, null)).toThrow();
  });
  it("requires cancellation confirmation and validates network addresses", () => {
    const action = { action: "CANCEL", expectedRevision: 0, reason: "لغو به درخواست مشتری" };
    expect(actionSchema.safeParse(action).success).toBe(false); expect(actionSchema.safeParse({ ...action, confirmCancellation: true }).success).toBe(true);
    const edit = { expectedRevision: 1, ipmiIp: "192.168.1.10", internalIp: "::1", notes: "", reason: "ثبت شبکه" };
    expect(unitEditSchema.safeParse(edit).success).toBe(true); expect(unitEditSchema.safeParse({ ...edit, internalIp: "999.1.1.1" }).success).toBe(false);
  });
});
