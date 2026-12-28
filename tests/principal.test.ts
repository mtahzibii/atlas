import {describe,it,expect,vi,afterEach} from "vitest";
import {accountAccess} from "../src/modules/auth/access";
import {permissionKeys} from "../src/modules/auth/policy";
import {menuPaths} from "../src/modules/auth/workspace-menu";
import {canRole} from "../src/modules/workflow/policy";

afterEach(()=>vi.unstubAllEnvs());
describe("principal and delegated production access",()=>{
  const root={role:{code:"ADMIN",permissions:[],hiddenMenus:["/admin","/orders"]}};
  const manager={role:{code:"MANAGER",permissions:[...permissionKeys]}};
  it("requires the bootstrap username and the reserved role together",()=>{
    vi.stubEnv("SEED_ADMIN_USERNAME","admin");
    const access=accountAccess({username:"admin",roles:[root]});
    expect(access.permissions).toEqual(permissionKeys);
    expect(access.visibleMenus).toEqual(menuPaths);
    expect(canRole(access.roleCodes,["HARDWARE"])).toBe(true);
    expect(accountAccess({username:"admin",roles:[]}).permissions).toEqual([]);
    expect(accountAccess({username:"other",roles:[root]}).permissions).toEqual([]);
  });
  it("filters old grants, including a second ADMIN assignment",()=>{
    vi.stubEnv("SEED_ADMIN_USERNAME","admin");
    const access=accountAccess({username:"manager",roles:[manager,root]});
    expect(access.roleCodes).toEqual(["MANAGER"]);
    expect(access.visibleMenus).not.toContain("/admin");
    for(const key of ["users.manage","roles.manage","settings.manage","audit.read"])expect(access.permissions).not.toContain(key);
    expect(access.permissions).toContain("production.control");
    expect(canRole(access.roleCodes,["HARDWARE"])).toBe(false);
  });
  it("respects revocation of production permissions",()=>{
    expect(accountAccess({username:"manager",roles:[{role:{code:"MANAGER",permissions:[]}}]}).permissions).toEqual([]);
  });
});
