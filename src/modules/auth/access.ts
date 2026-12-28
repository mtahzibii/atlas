import { permissionKeys, isSystemPermission } from "./policy";
import { menuPaths, visibleMenusForRoles } from "./workspace-menu";

type Account = {
  username: string;
  roles: {role: {code: string; permissions: string[]; hiddenMenus?: string[] | null}}[];
};

// Only the bootstrapped account can exercise ADMIN. Never trust a role alone.
export function principalName() {
  return (process.env.SEED_ADMIN_USERNAME ?? "admin").trim().toLowerCase();
}

export function accountAccess(user: Account) {
  const principal = user.username === principalName() && user.roles.some(({role}) => role.code === "ADMIN");
  if (principal) return {roleCodes:["ADMIN"], permissions:[...permissionKeys] as string[], visibleMenus:[...menuPaths] as string[]};
  const roles = user.roles.filter(({role}) => role.code !== "ADMIN");
  const granted = new Set(roles.flatMap(({role}) => role.permissions));
  return {
    roleCodes: roles.map(({role}) => role.code),
    permissions: permissionKeys.filter(key => !isSystemPermission(key) && granted.has(key)) as string[],
    visibleMenus: visibleMenusForRoles(roles).filter(path => path !== "/admin") as string[],
  };
}
