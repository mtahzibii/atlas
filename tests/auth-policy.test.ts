import { menuPaths, visibleMenusForRoles } from "../src/modules/auth/workspace-menu";
import { describe,expect,it } from "vitest";
import { hasPermission, loginSchema, passwordSchema, securitySchema, sessionIsValid } from "../src/modules/auth/policy";
import { redactAudit } from "../src/modules/audit/service";
describe("AUTH-01/05: credentials and inactivity",()=>{
  it("normalizes usernames consistently and rejects malformed credentials",()=>{
    expect(loginSchema.parse({username:"  ADMIN  ",password:"x"}).username).toBe("admin");
    expect(loginSchema.safeParse({username:"a' OR 1=1",password:"x"}).success).toBe(false);
  });
  it("rejects weak and bcrypt-truncated passwords including UTF-8",()=>{
    expect(passwordSchema.safeParse("short").success).toBe(false);
    expect(passwordSchema.safeParse("a".repeat(73)).success).toBe(false);
    expect(passwordSchema.safeParse("ب".repeat(37)).success).toBe(false);
    expect(passwordSchema.safeParse("ExampleStrong123!").success).toBe(true);
  });
  const now = new Date("2026-11-26T12:00:00Z");
  const session = {revokedAt:null,expiresAt:new Date("2026-11-27T00:00:00Z"),lastSeenAt:new Date("2026-11-26T11:45:00Z"),user:{active:true}};
  it("rejects idle, absolute-expired, revoked and disabled sessions",()=>{
    expect(sessionIsValid(session,30,now)).toBe(true);
    expect(sessionIsValid(session,15,now)).toBe(false);
    expect(sessionIsValid({...session,expiresAt:now},30,now)).toBe(false);
    expect(sessionIsValid({...session,revokedAt:now},30,now)).toBe(false);
    expect(sessionIsValid({...session,user:{active:false}},30,now)).toBe(false);
  });
  it("validates configurable security bounds",()=>{
    expect(securitySchema.safeParse({idleMinutes:0,maxFailures:100,lockMinutes:0}).success).toBe(false);
    expect(securitySchema.safeParse({idleMinutes:30,maxFailures:5,lockMinutes:15}).success).toBe(true);
  });
});
describe("AUTH-04 / AUD-01",()=>{
  it("does not grant administration to a user without the exact permission",()=>{
    expect(hasPermission({permissions:[]},"users.manage")).toBe(false);
    expect(hasPermission({permissions:["audit.read"]},"users.manage")).toBe(false);
    expect(hasPermission({permissions:["users.manage"]},"users.manage")).toBe(true);
  });
  it("redacts nested credentials while preserving before/after and date",()=>{
    expect(redactAudit({username:"user",passwordHash:"secret",sessions:[{token:"secret",id:"session1"}],updatedAt:nowDate()})).toEqual({username:"user",sessions:[{id:"session1"}],updatedAt:"2026-11-26T00:00:00.000Z"});
  });
});
function nowDate(){return new Date("2026-11-26T00:00:00Z");}

it("handles missing menu preferences and combines explicitly configured roles", () => {
  const legacy = { role: {} };
  expect(visibleMenusForRoles([legacy])).toEqual(menuPaths.filter(path => path !== "/checklists"));
  expect(visibleMenusForRoles([{ role: { hiddenMenus: [] } }])).toEqual(menuPaths);
  expect(visibleMenusForRoles([{ role: { hiddenMenus: ["/orders"] } }])).not.toContain("/orders");
  expect(visibleMenusForRoles([legacy, { role: { hiddenMenus: ["/orders"] } }])).toEqual(menuPaths);
});