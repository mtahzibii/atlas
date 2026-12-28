import { requireActor } from "@/modules/auth/service";
import { ChecklistEditor } from "@/modules/checklists/editor";
import { canAccessWorkspaceSection } from "@/modules/auth/workspace-access";
export default async function Page() { const actor = await requireActor(); if (!canAccessWorkspaceSection("/checklist-settings", actor.permissions)) return <section className="panel p-5"><h1 className="font-bold">مدیریت چک‌لیست‌ها</h1><p className="mt-3">تنظیم قالب‌ها و مراجع به دسترسی ادمین نیاز دارد؛ فرم دستگاه از تب مراحل قابل مشاهده است.</p></section>; return <ChecklistEditor/>; }
