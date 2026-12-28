import type { Permission } from "./policy";

const sectionPermissions: Partial<Record<string, readonly Permission[]>> = {
  "/admin": ["users.manage", "roles.manage", "settings.manage"],
  "/workflow-settings": ["workflow.configure"],
  "/checklist-settings": ["checklists.configure","checklists.reorder"],
};

export function canAccessWorkspaceSection(href: string, permissions: readonly string[]) {
  const required = sectionPermissions[href];
  return !required || required.some(permission => permissions.includes(permission));
}
