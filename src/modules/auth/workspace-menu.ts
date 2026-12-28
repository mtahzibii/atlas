export const menuLabels = {
  "/": "داشبورد",
  "/customers": "مشتریان",
  "/orders": "سفارش‌های تولید",
  "/units": "دستگاه‌ها",
  "/tested-parts": "قطعات تست‌شده",
  "/serials": "ردیابی سریال",
  "/documents": "مستندات",
  "/search": "جستجوی پیشرفته",
  "/checklist-settings":"تنظیم چک‌لیست‌ها",
  "/checklists": "چک‌لیست‌های تولید",
  "/workflow-settings": "تنظیمات مراحل",
  "/reports": "گزارش‌ها",
  "/admin": "مدیریت",
  "/catalog": "کاتالوگ و LOM",
} as const;
export const menuPaths = Object.keys(menuLabels) as (keyof typeof menuLabels)[];

export const defaultHiddenMenus: readonly string[] = ["/checklists"];

export function visibleMenusForRoles(roles: readonly { role: { hiddenMenus?: readonly string[] | null } }[]) {
  return menuPaths.filter(path => roles.some(({ role }) => !(role.hiddenMenus ?? defaultHiddenMenus).includes(path)));
}